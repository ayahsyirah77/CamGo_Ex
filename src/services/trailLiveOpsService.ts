/**
 * Live Trail SAR Operations Service
 * - Offline-first IndexedDB outbox for Acknowledgments, SAR Dispatch Notes, and Trail Alert Intents
 * - Cloud persistence to `trailSessions/{sessionId}/motionEvents/{eventId}` and `dispatchNotes/{noteId}`
 * - `notifyTrailAlert()` client dispatcher with offline queuing to `/api/notify-trail-alert`
 * - Live SAR Snapshot PDF & CSV export including Dispatch Notes & Acknowledgment Timestamps
 */

import { openDB, IDBPDatabase } from 'idb';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { triggerBlobDownload } from '../utils/sarExport';
import { fetchWithTimeout } from '../utils/trailLocationService';
import type {
  AcknowledgmentInfo,
  DispatchNote,
  DispatchPriority,
  MotionEvent,
  TrailPing,
  TrailSession,
} from '../types/trailSafety';

const OPS_IDB_NAME = 'camgo_trail_live_ops_v1';
const OPS_IDB_VERSION = 1;
const STORE_ACK_OUTBOX = 'ack_outbox';
const STORE_NOTES_OUTBOX = 'dispatch_notes_outbox';
const STORE_NOTES_CACHE = 'dispatch_notes_cache';
const STORE_ALERT_OUTBOX = 'trail_alert_outbox';

export interface QueuedAckEntry {
  id: string; // `${sessionId}__${eventId}` or `${sessionId}__checkin`
  sessionId: string;
  eventId?: string | null;
  ack: AcknowledgmentInfo;
  createdAtMs: number;
}

export interface QueuedTrailAlertIntent {
  id: string;
  sessionId: string;
  eventType: 'hard_drop' | 'extreme_slip' | 'pre_alert' | 'overdue';
  severity: 'warning' | 'high' | 'critical';
  title: string;
  body: string;
  lastKnownLocation?: {
    lat: number;
    lng: number;
    accuracy?: number | null;
    batteryPercent?: number | null;
    recordedAt?: string;
  } | null;
  trackUrl: string;
  targetUids: string[];
  emergencyContact?: {
    name?: string;
    phone?: string;
    email?: string;
  } | null;
  hikerName?: string;
  eventId?: string;
  queuedAtMs: number;
}

let opsDbPromise: Promise<IDBPDatabase> | null = null;

function getOpsDb(): Promise<IDBPDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!opsDbPromise) {
    opsDbPromise = openDB(OPS_IDB_NAME, OPS_IDB_VERSION, {
      upgrade(idb) {
        if (!idb.objectStoreNames.contains(STORE_ACK_OUTBOX)) {
          idb.createObjectStore(STORE_ACK_OUTBOX, { keyPath: 'id' });
        }
        if (!idb.objectStoreNames.contains(STORE_NOTES_OUTBOX)) {
          const notes = idb.createObjectStore(STORE_NOTES_OUTBOX, { keyPath: 'id' });
          notes.createIndex('sessionId', 'sessionId', { unique: false });
        }
        if (!idb.objectStoreNames.contains(STORE_NOTES_CACHE)) {
          const cache = idb.createObjectStore(STORE_NOTES_CACHE, { keyPath: 'id' });
          cache.createIndex('sessionId', 'sessionId', { unique: false });
        }
        if (!idb.objectStoreNames.contains(STORE_ALERT_OUTBOX)) {
          idb.createObjectStore(STORE_ALERT_OUTBOX, { keyPath: 'id' });
        }
      },
    });
  }
  return opsDbPromise;
}

export function timestampToMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (val && typeof val === 'object') {
    const ts = val as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.toDate === 'function') return ts.toDate().getTime();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  }
  return 0;
}

export function formatResponseElapsed(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export function formatShortTimeMy(val: unknown): string {
  const ms = timestampToMs(val);
  if (!ms) return 'N/A';
  return new Date(ms).toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function toAscii(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function csvEscape(raw: unknown): string {
  const s = String(raw ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Persists an explicit Admin/SAR acknowledgment with author, exact timestamp, and responseTimeSeconds.
 * Falls back cleanly into IndexedDB outbox when offline.
 */
export async function acknowledgeTrailEvent(params: {
  sessionId: string;
  eventId?: string | null;
  eventTimestamp?: unknown;
  operatorUid: string;
  operatorName: string;
}): Promise<{ ack: AcknowledgmentInfo; queuedOffline: boolean }> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eventMs = timestampToMs(params.eventTimestamp);
  const responseTimeSeconds =
    eventMs > 0 && nowMs >= eventMs ? Math.round((nowMs - eventMs) / 1000) : 0;

  const ack: AcknowledgmentInfo = {
    acknowledged: true,
    acknowledgedBy: params.operatorUid,
    acknowledgedByName: params.operatorName || 'SAR Operator',
    acknowledgedAt: nowIso,
    responseTimeSeconds,
  };

  const entry: QueuedAckEntry = {
    id: `${params.sessionId}__${params.eventId || 'checkin'}`,
    sessionId: params.sessionId,
    eventId: params.eventId || null,
    ack,
    createdAtMs: nowMs,
  };

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (db && isOnline) {
    try {
      if (params.eventId) {
        await updateDoc(doc(db, 'trailSessions', params.sessionId, 'motionEvents', params.eventId), {
          ack,
          acked: true,
          acknowledged: true,
          acknowledgedBy: ack.acknowledgedBy,
          acknowledgedByName: ack.acknowledgedByName,
          acknowledgedAt: ack.acknowledgedAt,
          responseTimeSeconds: ack.responseTimeSeconds,
        });
      } else {
        await setDoc(
          doc(db, 'trailSessions', params.sessionId),
          {
            lastCheckInAck: ack,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
      return { ack, queuedOffline: false };
    } catch {
      // Queue offline if cloud write fails (e.g. signal flap)
    }
  }

  try {
    const idb = await getOpsDb();
    await idb.put(STORE_ACK_OUTBOX, entry);
  } catch {
    // Ignore storage quota errors
  }
  return { ack, queuedOffline: true };
}

/**
 * Adds a persistent SAR Team Dispatch Note under `trailSessions/{sessionId}/dispatchNotes/{noteId}`.
 * Buffers locally in IndexedDB when offline and caches immediately for UI display.
 */
export async function addSarDispatchNote(params: {
  sessionId: string;
  trailId?: string | null;
  trailName?: string | null;
  shareAcrossCorridor?: boolean;
  authorId: string;
  authorName: string;
  priority: DispatchPriority;
  message: string;
}): Promise<{ note: DispatchNote; queuedOffline: boolean }> {
  const cleanMsg = params.message.trim().slice(0, 1200);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const id = `note-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const note: DispatchNote = {
    id,
    sessionId: params.sessionId,
    trailId: params.trailId || null,
    trailName: params.trailName || null,
    shareAcrossCorridor: Boolean(params.shareAcrossCorridor),
    authorId: params.authorId,
    authorName: params.authorName || 'SAR Operator',
    priority: params.priority,
    message: cleanMsg,
    createdAt: nowIso,
    createdAtMs: nowMs,
    updatedAt: nowIso,
    queuedOffline: false,
  };

  try {
    const idb = await getOpsDb();
    await idb.put(STORE_NOTES_CACHE, note);
  } catch {
    // ignore
  }

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (db && isOnline) {
    try {
      await setDoc(doc(db, 'trailSessions', params.sessionId, 'dispatchNotes', note.id), {
        sessionId: note.sessionId,
        trailId: note.trailId,
        trailName: note.trailName,
        shareAcrossCorridor: note.shareAcrossCorridor,
        authorId: note.authorId,
        authorName: note.authorName,
        priority: note.priority,
        message: note.message,
        createdAt: nowIso,
        createdAtMs: nowMs,
        updatedAt: nowIso,
        syncedAt: serverTimestamp(),
      });
      return { note, queuedOffline: false };
    } catch {
      // Queue for retry
    }
  }

  const offlineNote: DispatchNote = { ...note, queuedOffline: true };
  try {
    const idb = await getOpsDb();
    await idb.put(STORE_NOTES_OUTBOX, offlineNote);
    await idb.put(STORE_NOTES_CACHE, offlineNote);
  } catch {
    // ignore
  }
  return { note: offlineNote, queuedOffline: true };
}

/**
 * Optimistic concurrency lock for editing an existing SAR dispatch note.
 * Rejects stale overwrites when another operator updated the note concurrently.
 */
export async function updateSarDispatchNoteWithLock(params: {
  sessionId: string;
  noteId: string;
  expectedUpdatedAtMs: number;
  message: string;
  priority: DispatchPriority;
  editorId: string;
  editorName: string;
}): Promise<{ ok: true; updatedAtMs: number } | { ok: false; conflict: boolean; reason: string }> {
  if (!db) return { ok: false, conflict: false, reason: 'Cloud database unavailable.' };
  const ref = doc(db, 'trailSessions', params.sessionId, 'dispatchNotes', params.noteId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('NOTE_MISSING');
      }
      const data = snap.data() as { updatedAtMs?: number; createdAtMs?: number; version?: number };
      const remoteMs = Number(data.updatedAtMs || data.createdAtMs || 0);
      if (params.expectedUpdatedAtMs > 0 && remoteMs > params.expectedUpdatedAtMs) {
        throw new Error('NOTE_CONFLICT');
      }
      tx.update(ref, {
        message: params.message.trim().slice(0, 1200),
        priority: params.priority,
        editedBy: params.editorId,
        editedByName: params.editorName,
        updatedAt: nowIso,
        updatedAtMs: nowMs,
        version: Number(data.version || 1) + 1,
      });
    });
    return { ok: true, updatedAtMs: nowMs };
  } catch (err: any) {
    if (err?.message === 'NOTE_CONFLICT') {
      return {
        ok: false,
        conflict: true,
        reason: 'Another SAR operator updated this note. Refresh before saving.',
      };
    }
    return { ok: false, conflict: false, reason: 'Failed to update note. Retry when online.' };
  }
}

export async function fetchDispatchNotesForSession(sessionId: string): Promise<DispatchNote[]> {
  const byId = new Map<string, DispatchNote>();
  try {
    const idb = await getOpsDb();
    const cached = (await idb.getAllFromIndex(STORE_NOTES_CACHE, 'sessionId', sessionId)) as DispatchNote[];
    cached.forEach((n) => byId.set(n.id, n));
  } catch {
    // ignore
  }

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const q = query(
        collection(db, 'trailSessions', sessionId, 'dispatchNotes'),
        orderBy('createdAtMs', 'desc'),
        limit(120)
      );
      const snap = await getDocs(q);
      const idb = await getOpsDb().catch(() => null);
      snap.forEach((d) => {
        const data = d.data() as Omit<DispatchNote, 'id'>;
        const note: DispatchNote = { ...data, id: d.id, sessionId, queuedOffline: false };
        byId.set(d.id, note);
        if (idb) void idb.put(STORE_NOTES_CACHE, note).catch(() => {});
      });
    } catch {
      // Use cached offline notes
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => (b.createdAtMs || timestampToMs(b.createdAt)) - (a.createdAtMs || timestampToMs(a.createdAt))
  );
}

/**
 * Sends a screen-off trail safety notification via `/api/notify-trail-alert`
 * (FCM HTTP v1 + Resend email + optional SMS). Queues in IndexedDB when offline.
 */
export async function notifyTrailAlert(params: {
  sessionId: string;
  eventType: 'hard_drop' | 'extreme_slip' | 'pre_alert' | 'overdue';
  severity: 'warning' | 'high' | 'critical';
  title: string;
  body: string;
  lastKnownLocation?: {
    lat: number;
    lng: number;
    accuracy?: number | null;
    batteryPercent?: number | null;
    recordedAt?: string;
  } | null;
  trackUrl?: string;
  targetUids?: string[];
  emergencyContact?: {
    name?: string;
    phone?: string;
    email?: string;
  } | null;
  hikerName?: string;
  eventId?: string;
}): Promise<{ dispatched: boolean; queuedOffline: boolean }> {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://camgo.my';
  const trackUrl =
    params.trackUrl || `${origin}/?track=${encodeURIComponent(params.sessionId)}`;

  const intent: QueuedTrailAlertIntent = {
    id: `alert-${params.sessionId}-${params.eventType}-${Math.floor(Date.now() / 60_000)}`,
    sessionId: params.sessionId,
    eventType: params.eventType,
    severity: params.severity,
    title: params.title,
    body: params.body,
    lastKnownLocation: params.lastKnownLocation || null,
    trackUrl,
    targetUids: Array.from(new Set((params.targetUids || []).filter(Boolean))),
    emergencyContact: params.emergencyContact || null,
    hikerName: params.hikerName,
    eventId: params.eventId,
    queuedAtMs: Date.now(),
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      const idb = await getOpsDb();
      await idb.put(STORE_ALERT_OUTBOX, intent);
    } catch {
      // ignore
    }
    return { dispatched: false, queuedOffline: true };
  }

  try {
    const idToken = auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
    const resp = await fetchWithTimeout('/api/notify-trail-alert', {
      method: 'POST',
      headers,
      body: JSON.stringify(intent),
    });
    if (resp.ok) {
      return { dispatched: true, queuedOffline: false };
    }
    if (resp.status >= 500 || resp.status === 429) {
      const idb = await getOpsDb().catch(() => null);
      if (idb) await idb.put(STORE_ALERT_OUTBOX, intent).catch(() => {});
      return { dispatched: false, queuedOffline: true };
    }
    return { dispatched: false, queuedOffline: false };
  } catch {
    try {
      const idb = await getOpsDb();
      await idb.put(STORE_ALERT_OUTBOX, intent);
    } catch {
      // ignore
    }
    return { dispatched: false, queuedOffline: true };
  }
}

/**
 * Flushes offline-queued acknowledgments, SAR dispatch notes, and trail alert intents.
 */
export async function flushPendingTrailOpsOutbox(): Promise<{
  acksFlushed: number;
  notesFlushed: number;
  alertsFlushed: number;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { acksFlushed: 0, notesFlushed: 0, alertsFlushed: 0 };
  }

  let acksFlushed = 0;
  let notesFlushed = 0;
  let alertsFlushed = 0;

  try {
    const idb = await getOpsDb();

    if (db) {
      const acks = (await idb.getAll(STORE_ACK_OUTBOX)) as QueuedAckEntry[];
      for (const item of acks) {
        try {
          if (item.eventId) {
            await updateDoc(doc(db, 'trailSessions', item.sessionId, 'motionEvents', item.eventId), {
              ack: item.ack,
              acked: true,
              acknowledged: true,
              acknowledgedBy: item.ack.acknowledgedBy,
              acknowledgedByName: item.ack.acknowledgedByName,
              acknowledgedAt: item.ack.acknowledgedAt,
              responseTimeSeconds: item.ack.responseTimeSeconds,
            });
          } else {
            await setDoc(
              doc(db, 'trailSessions', item.sessionId),
              { lastCheckInAck: item.ack },
              { merge: true }
            );
          }
          await idb.delete(STORE_ACK_OUTBOX, item.id);
          acksFlushed += 1;
        } catch {
          break;
        }
      }

      const notes = (await idb.getAll(STORE_NOTES_OUTBOX)) as DispatchNote[];
      for (const note of notes) {
        try {
          await setDoc(doc(db, 'trailSessions', note.sessionId, 'dispatchNotes', note.id), {
            ...note,
            queuedOffline: false,
            syncedAt: serverTimestamp(),
          });
          await idb.delete(STORE_NOTES_OUTBOX, note.id);
          await idb.put(STORE_NOTES_CACHE, { ...note, queuedOffline: false });
          notesFlushed += 1;
        } catch {
          break;
        }
      }
    }

    const alerts = (await idb.getAll(STORE_ALERT_OUTBOX)) as QueuedTrailAlertIntent[];
    const idToken = auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
    for (const intent of alerts) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
        const resp = await fetchWithTimeout('/api/notify-trail-alert', {
          method: 'POST',
          headers,
          body: JSON.stringify(intent),
        });
        if (resp.ok || (resp.status >= 400 && resp.status < 500 && resp.status !== 429)) {
          await idb.delete(STORE_ALERT_OUTBOX, intent.id);
          if (resp.ok) alertsFlushed += 1;
        } else {
          break;
        }
      } catch {
        break;
      }
    }
  } catch {
    // ignore idb errors
  }

  return { acksFlushed, notesFlushed, alertsFlushed };
}

/**
 * Exports a Live SAR Snapshot PDF containing session telemetry, acknowledgment
 * timestamps (with responseTimeSeconds), motion events, and SAR dispatch notes.
 */
export async function exportLiveSarSnapshotPdf(params: {
  session: TrailSession;
  pings: TrailPing[];
  motionEvents: MotionEvent[];
  dispatchNotes: DispatchNote[];
}): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const { session, pings, motionEvents, dispatchNotes } = params;
  const docPdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  let y = 44;

  docPdf.setFillColor(6, 20, 17);
  docPdf.rect(0, 0, 595, 76, 'F');
  docPdf.setTextColor(52, 211, 153);
  docPdf.setFontSize(10);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text('CAMGO SAR COMMAND  |  LIVE TRAIL SNAPSHOT', margin, 28);
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(16);
  docPdf.text(toAscii(session.trailName || 'Highland Trail'), margin, 50);
  docPdf.setFontSize(9);
  docPdf.setTextColor(209, 250, 229);
  docPdf.text(
    `Session: ${toAscii(session.id)}   |   Status: ${toAscii(session.status).toUpperCase()}   |   Captured: ${toAscii(formatShortTimeMy(new Date().toISOString()))}`,
    margin,
    66
  );

  y = 100;
  docPdf.setTextColor(15, 23, 42);
  docPdf.setFontSize(11);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text('Hiker Telemetry & Check-In Acknowledgment', margin, y);
  y += 15;

  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9);
  const lastLoc = session.lastKnownLocation || pings[pings.length - 1];
  const ack = session.lastCheckInAck;
  const lines = [
    `Hiker: ${toAscii(session.hikerName)} (Group ${session.groupSize || 1})   Phone: ${toAscii(session.hikerPhone || 'N/A')}`,
    `Emergency Contact: ${toAscii(session.emergencyContactName || 'N/A')} (${toAscii(session.emergencyContactPhone || 'N/A')})`,
    `Last Known GPS: ${lastLoc ? `${lastLoc.lat.toFixed(6)}, ${lastLoc.lng.toFixed(6)} (+/-${lastLoc.accuracy ?? '-'}m)` : 'N/A'}`,
    `Battery: ${session.batteryPercent ?? lastLoc?.batteryPercent ?? 'N/A'}%   Pings: ${pings.length}   Online: ${session.isOnline === false ? 'OFFLINE' : 'YES'}`,
    `Check-In Ack: ${ack?.acknowledged ? `YES by ${toAscii(ack.acknowledgedByName || ack.acknowledgedBy)} at ${toAscii(formatShortTimeMy(ack.acknowledgedAt))} (${formatResponseElapsed(ack.responseTimeSeconds)} response)` : 'UNACKNOWLEDGED'}`,
  ];
  for (const line of lines) {
    docPdf.text(line, margin, y);
    y += 14;
  }

  y += 8;
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.text(`Motion / Safety Events & Acknowledgments (${motionEvents.length})`, margin, y);
  y += 14;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(8.2);
  if (motionEvents.length === 0) {
    docPdf.text('No motion alerts or inactivity prompts recorded.', margin, y);
    y += 12;
  } else {
    for (const ev of motionEvents.slice(0, 20)) {
      if (y > 760) {
        docPdf.addPage();
        y = 44;
      }
      const evAck = ev.ack?.acknowledged
        ? `ACK by ${toAscii(ev.ack.acknowledgedByName || ev.ack.acknowledgedBy)} @ ${toAscii(formatShortTimeMy(ev.ack.acknowledgedAt))} (+${formatResponseElapsed(ev.ack.responseTimeSeconds)})`
        : 'UNACKNOWLEDGED';
      docPdf.text(
        `[${toAscii(ev.type).toUpperCase()}] ${toAscii(formatShortTimeMy(ev.timestamp))} | ${evAck} | ${toAscii(ev.note || '')}`.slice(0, 118),
        margin,
        y
      );
      y += 12;
    }
  }

  y += 10;
  if (y > 730) {
    docPdf.addPage();
    y = 44;
  }
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.text(`SAR Team Dispatch Notes (${dispatchNotes.length})`, margin, y);
  y += 14;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(8.4);
  if (dispatchNotes.length === 0) {
    docPdf.text('No SAR dispatch notes logged yet.', margin, y);
  } else {
    for (const note of dispatchNotes.slice(0, 24)) {
      if (y > 760) {
        docPdf.addPage();
        y = 44;
      }
      const wrapped = docPdf.splitTextToSize(
        `[${note.priority.toUpperCase()}] ${toAscii(formatShortTimeMy(note.createdAt))} · ${toAscii(note.authorName)}: ${toAscii(note.message)}`,
        515
      ) as string[];
      docPdf.text(wrapped, margin, y);
      y += wrapped.length * 11 + 4;
    }
  }

  const slug = toAscii(session.hikerName || 'hiker').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'live';
  docPdf.save(`camgo-live-sar-${slug}-${session.id.slice(0, 8)}.pdf`);
}

export function exportLiveSarSnapshotCsv(params: {
  session: TrailSession;
  pings: TrailPing[];
  motionEvents: MotionEvent[];
  dispatchNotes: DispatchNote[];
}): void {
  const { session, pings, motionEvents, dispatchNotes } = params;
  const lines: string[] = [
    ['SECTION', 'TIMESTAMP', 'TYPE_OR_PRIORITY', 'AUTHOR_OR_SOURCE', 'LAT', 'LNG', 'ACCURACY_OR_ACK', 'RESPONSE_SEC', 'DETAILS']
      .map(csvEscape)
      .join(','),
  ];

  const checkInAck = session.lastCheckInAck;
  lines.push(
    [
      'CHECK_IN_ACK',
      checkInAck?.acknowledgedAt || session.startedAt || '',
      checkInAck?.acknowledged ? 'ACKED' : 'UNACKED',
      checkInAck?.acknowledgedByName || checkInAck?.acknowledgedBy || '',
      session.startBeacon?.lat ?? '',
      session.startBeacon?.lng ?? '',
      checkInAck?.acknowledged ? 'acknowledged' : 'pending',
      checkInAck?.responseTimeSeconds ?? '',
      `${session.hikerName} - ${session.trailName}`,
    ]
      .map(csvEscape)
      .join(',')
  );

  for (const ev of motionEvents) {
    lines.push(
      [
        'MOTION_EVENT',
        ev.timestamp || '',
        ev.type,
        ev.ack?.acknowledgedByName || ev.ack?.acknowledgedBy || '',
        ev.lat ?? '',
        ev.lng ?? '',
        ev.ack?.acknowledged ? `ACKED @ ${ev.ack.acknowledgedAt || ''}` : 'UNACKED',
        ev.ack?.responseTimeSeconds ?? '',
        ev.note || '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  for (const n of dispatchNotes) {
    lines.push(
      [
        'DISPATCH_NOTE',
        n.createdAt || '',
        n.priority,
        n.authorName,
        '',
        '',
        n.shareAcrossCorridor ? 'corridor' : 'session',
        '',
        n.message,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  for (const p of pings) {
    lines.push(
      [
        'GPS_PING',
        p.recordedAt || '',
        p.source,
        p.batteryPercent != null ? `bat:${p.batteryPercent}%` : '',
        p.lat.toFixed(6),
        p.lng.toFixed(6),
        p.accuracy ?? '',
        '',
        `alt:${p.altitude ?? ''} speed:${p.speed ?? ''} hdg:${p.heading ?? ''}`,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const slug = toAscii(session.hikerName || 'hiker').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'live';
  triggerBlobDownload(
    `\uFEFF${lines.join('\r\n')}`,
    `camgo-live-sar-${slug}-${session.id.slice(0, 8)}.csv`,
    'text/csv;charset=utf-8'
  );
}
