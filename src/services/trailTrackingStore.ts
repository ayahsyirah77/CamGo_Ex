/**
 * Highland Trails Subcollection Persistence, Offline IndexedDB Buffering,
 * Dynamic ETA, Return-Trip Detection, Status Classification, Immediate
 * Alert Dispatch & SAR Incident Report Builder.
 *
 * Firestore schema (dual-written alongside legacy `safety_sessions`):
 *  - trailSessions/{sessionId}
 *  - trailSessions/{sessionId}/pings/{pingId}
 *  - trailSessions/{sessionId}/motionEvents/{eventId}
 *  - trailIncidentReports/{reportId}
 */

import { openDB, IDBPDatabase } from 'idb';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { calculateHaversineDistance } from '../utils/beaconUtils';
import { triggerBlobDownload } from '../utils/sarExport';

export const TRAIL_TRACKING_IDB_NAME = 'camgo_trail_tracking_v1';
export const TRAIL_TRACKING_IDB_VERSION = 2;
export const STORE_PENDING_PINGS = 'pending_pings';
export const STORE_PENDING_MOTION_EVENTS = 'pending_motion_events';
export const STORE_PENDING_REPORTS = 'pending_incident_reports';
export const STORE_COMPLETED_ARCHIVE = 'completed_archive';

export const OFFLINE_CARRIER_GAP_SEC = 120;
export const WEAK_GPS_ACCURACY_M = 45;
export const EXTREME_GPS_OUTLIER_M = 160;
export const OFF_TRAIL_THRESHOLD_M = 50;
export const DESTINATION_ARRIVAL_RADIUS_M = 55;
export const RETURN_AWAY_DELTA_M = 35;

export interface BeaconSnapshot {
  lat: number;
  lng: number;
  altitude?: number | null;
  accuracy?: number | null;
  batteryPercent?: number | null;
  isOnline?: boolean;
  status?: string;
  recordedAt: string;
}

export interface DestinationArrivalRecord {
  lat: number;
  lng: number;
  altitude?: number | null;
  accuracy?: number | null;
  arrivedAt: string;
  destinationName?: string;
  outboundPingCount: number;
  outboundDistanceMeters: number;
  outboundTrack: { lat: number; lng: number; altitude?: number; timestamp?: string }[];
}

export type TrailPingSource = 'gps' | 'cached';

export interface TrailPingRecord {
  id: string;
  sessionId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null; // m/s
  heading: number | null; // deg
  recordedAt: string;
  recordedAtMs: number;
  source: TrailPingSource;
  batteryPercent?: number | null;
  isOnline?: boolean;
}

export type TrailMotionEventType =
  | 'hard_drop'
  | 'extreme_slip'
  | 'inactivity_prompt'
  | 'pre_alert'
  | 'resumed';

export interface TrailMotionEventRecord {
  id: string;
  sessionId: string;
  type: TrailMotionEventType;
  magnitude: number;
  timestamp: string;
  timestampMs: number;
  acked: boolean;
  lat?: number | null;
  lng?: number | null;
  note?: string;
}

export type TrailInactivityState =
  | 'active'
  | 'resting'
  | 'prompting'
  | 'pre_alert'
  | 'silent_destination'
  | 'returning';

export interface TrailAlertFlags {
  hardDrop: boolean;
  extremeSlip: boolean;
  preAlert: boolean;
  inactivityPrompt: boolean;
  offTrail: boolean;
  weakSignal: boolean;
  offlineCritical: boolean;
}

export type ClassifiedHikerStatus =
  | 'sos'
  | 'motion_alert'
  | 'pre_alert'
  | 'overdue'
  | 'offline'
  | 'off_trail'
  | 'weak_signal'
  | 'returning'
  | 'at_destination'
  | 'resting'
  | 'completed'
  | 'active';

export interface DynamicEtaResult {
  etaIso: string;
  etaMinutes: number;
  remainingMeters: number;
  effectiveSpeedKmh: number;
  terrainFactor: number;
  direction: 'outbound' | 'return';
}

export interface OfflineGapWindow {
  startedAt: string;
  endedAt: string;
  durationSec: number;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
}

export interface TrailIncidentReportSnapshot {
  id: string;
  sessionId: string;
  generatedAt: string;
  generatedBy: string;
  hiker: {
    name: string;
    phone?: string;
    email?: string;
    groupSize: number;
    emergencyContactName: string;
    emergencyContactPhone: string;
  };
  trail: {
    id: string;
    name: string;
  };
  status: string;
  startBeacon: BeaconSnapshot | null;
  lastKnownGps: BeaconSnapshot | null;
  arrivalRecord: DestinationArrivalRecord | null;
  checkoutBeacon: BeaconSnapshot | null;
  pingCount: number;
  offlineWindows: OfflineGapWindow[];
  motionAlerts: TrailMotionEventRecord[];
  batteryPercent: number | null;
  accuracyNotes: string;
  geoJson: Record<string, unknown>;
  gpxReadyTrack: { lat: number; lng: number; ele: number; time: string; source: string }[];
}

export interface ReturnTripSignalEvaluation {
  atDestination: boolean;
  returningDetected: boolean;
  confidence: number;
  reasons: string[];
  distanceToDestinationM: number;
  distanceToStartM: number;
  bearingTowardStartDeg: number | null;
}

let trackingDbPromise: Promise<IDBPDatabase> | null = null;

function getTrackingDb(): Promise<IDBPDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!trackingDbPromise) {
    trackingDbPromise = openDB(TRAIL_TRACKING_IDB_NAME, TRAIL_TRACKING_IDB_VERSION, {
      upgrade(idb) {
        if (!idb.objectStoreNames.contains(STORE_PENDING_PINGS)) {
          const pings = idb.createObjectStore(STORE_PENDING_PINGS, { keyPath: 'id' });
          pings.createIndex('sessionId', 'sessionId', { unique: false });
          pings.createIndex('recordedAtMs', 'recordedAtMs', { unique: false });
        }
        if (!idb.objectStoreNames.contains(STORE_PENDING_MOTION_EVENTS)) {
          const ev = idb.createObjectStore(STORE_PENDING_MOTION_EVENTS, { keyPath: 'id' });
          ev.createIndex('sessionId', 'sessionId', { unique: false });
          ev.createIndex('timestampMs', 'timestampMs', { unique: false });
        }
        if (!idb.objectStoreNames.contains(STORE_PENDING_REPORTS)) {
          const rp = idb.createObjectStore(STORE_PENDING_REPORTS, { keyPath: 'id' });
          rp.createIndex('sessionId', 'sessionId', { unique: false });
        }
        if (!idb.objectStoreNames.contains(STORE_COMPLETED_ARCHIVE)) {
          idb.createObjectStore(STORE_COMPLETED_ARCHIVE, { keyPath: 'id' });
        }
      },
    });
  }
  return trackingDbPromise;
}

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0 &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function bearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(lng2 - lng1);
  const y = Math.sin(dLng) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function angleDiffDeg(a: number, b: number): number {
  const d = Math.abs(((a - b + 540) % 360) - 180);
  return d;
}

/**
 * Buffers every accepted GPS ping locally in IndexedDB before any network attempt.
 */
export async function bufferTrailPingLocal(
  ping: Omit<TrailPingRecord, 'id' | 'recordedAtMs'> & { id?: string; recordedAtMs?: number }
): Promise<TrailPingRecord | null> {
  if (!ping.sessionId || !isFiniteCoord(ping.lat, ping.lng)) return null;
  const recordedAtMs =
    typeof ping.recordedAtMs === 'number' && Number.isFinite(ping.recordedAtMs)
      ? ping.recordedAtMs
      : Date.parse(ping.recordedAt) || Date.now();
  const record: TrailPingRecord = {
    ...ping,
    id:
      ping.id ||
      `p-${recordedAtMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    lat: Number(ping.lat.toFixed(6)),
    lng: Number(ping.lng.toFixed(6)),
    accuracy:
      typeof ping.accuracy === 'number' && Number.isFinite(ping.accuracy)
        ? Math.round(ping.accuracy)
        : null,
    altitude:
      typeof ping.altitude === 'number' && Number.isFinite(ping.altitude)
        ? Math.round(ping.altitude)
        : null,
    speed:
      typeof ping.speed === 'number' && Number.isFinite(ping.speed) && ping.speed >= 0
        ? Number(ping.speed.toFixed(2))
        : null,
    heading:
      typeof ping.heading === 'number' && Number.isFinite(ping.heading)
        ? Math.round(((ping.heading % 360) + 360) % 360)
        : null,
    recordedAt: ping.recordedAt || new Date(recordedAtMs).toISOString(),
    recordedAtMs,
    source: ping.source === 'cached' ? 'cached' : 'gps',
  };

  try {
    const idb = await getTrackingDb();
    await idb.put(STORE_PENDING_PINGS, record);
  } catch {
    // IndexedDB unavailable in private sandbox — still return record for in-memory track
  }
  return record;
}

export async function getPendingTrailPingCount(sessionId?: string): Promise<number> {
  try {
    const idb = await getTrackingDb();
    if (!sessionId) return (await idb.getAll(STORE_PENDING_PINGS)).length;
    const rows = await idb.getAllFromIndex(STORE_PENDING_PINGS, 'sessionId', sessionId);
    return rows.length;
  } catch {
    return 0;
  }
}

/**
 * Buffers a motion/inactivity event locally in IndexedDB and tries to flush immediately if online.
 */
export async function recordAndSyncMotionEvent(
  event: Omit<TrailMotionEventRecord, 'id' | 'timestampMs'> & { id?: string; timestampMs?: number }
): Promise<TrailMotionEventRecord> {
  const timestampMs =
    typeof event.timestampMs === 'number' && Number.isFinite(event.timestampMs)
      ? event.timestampMs
      : Date.parse(event.timestamp) || Date.now();
  const record: TrailMotionEventRecord = {
    ...event,
    id:
      event.id ||
      `m-${timestampMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    magnitude: Number((event.magnitude || 0).toFixed(2)),
    timestamp: event.timestamp || new Date(timestampMs).toISOString(),
    timestampMs,
    acked: Boolean(event.acked),
  };

  try {
    const idb = await getTrackingDb();
    await idb.put(STORE_PENDING_MOTION_EVENTS, record);
  } catch {
    // ignore storage errors
  }

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await setDoc(
        doc(db, 'trailSessions', record.sessionId, 'motionEvents', record.id),
        {
          type: record.type,
          magnitude: record.magnitude,
          timestamp: record.timestamp,
          timestampMs: record.timestampMs,
          acked: record.acked,
          ...(isFiniteCoord(record.lat, record.lng) ? { lat: record.lat, lng: record.lng } : {}),
          ...(record.note ? { note: record.note.slice(0, 200) } : {}),
          createdByUid: auth?.currentUser?.uid || null,
          syncedAt: serverTimestamp(),
        },
        { merge: true }
      );
      const idb = await getTrackingDb();
      await idb.delete(STORE_PENDING_MOTION_EVENTS, record.id).catch(() => {});
    } catch {
      // Kept safely in IndexedDB for retry on reconnect
    }
  }
  return record;
}

function writeWithTimeout<T>(promise: Promise<T>, timeoutMs = 6000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Firestore write timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Syncs compact metadata for `trailSessions/{sessionId}` without overwriting ping history.
 */
export async function syncTrailSessionShadowDoc(
  sessionId: string,
  patch: {
    userId?: string | null;
    hikerName?: string;
    trailId?: string;
    trailName?: string;
    status?: string;
    startBeacon?: BeaconSnapshot | null;
    arrivalRecord?: DestinationArrivalRecord | null;
    checkoutBeacon?: BeaconSnapshot | null;
    lastKnownLocation?: {
      lat: number;
      lng: number;
      altitude?: number | null;
      accuracy?: number | null;
      recordedAt?: string;
    } | null;
    currentEta?: string | null;
    returnEta?: string | null;
    lastPingAt?: string | null;
    inactivityState?: TrailInactivityState;
    alertFlags?: Partial<TrailAlertFlags>;
    batteryPercent?: number | null;
    isOnline?: boolean;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  }
): Promise<boolean> {
  if (!db || !sessionId || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return false;
  }
  try {
    const cleanPatch: Record<string, unknown> = {
      sessionId,
      updatedAt: new Date().toISOString(),
      syncedAt: serverTimestamp(),
    };
    const uid = patch.userId || auth?.currentUser?.uid;
    if (uid) cleanPatch.userId = uid;
    if (patch.hikerName !== undefined) cleanPatch.hikerName = String(patch.hikerName).slice(0, 120);
    if (patch.trailId !== undefined) cleanPatch.trailId = String(patch.trailId).slice(0, 120);
    if (patch.trailName !== undefined) cleanPatch.trailName = String(patch.trailName).slice(0, 160);
    if (patch.status !== undefined) cleanPatch.status = String(patch.status).slice(0, 40);
    if (patch.startBeacon) cleanPatch.startBeacon = patch.startBeacon;
    if (patch.arrivalRecord) {
      cleanPatch.arrivalRecord = {
        ...patch.arrivalRecord,
        outboundTrack: (patch.arrivalRecord.outboundTrack || []).slice(-200),
      };
    }
    if (patch.checkoutBeacon) cleanPatch.checkoutBeacon = patch.checkoutBeacon;
    if (
      patch.lastKnownLocation &&
      isFiniteCoord(patch.lastKnownLocation.lat, patch.lastKnownLocation.lng)
    ) {
      cleanPatch.lastKnownLocation = {
        lat: patch.lastKnownLocation.lat,
        lng: patch.lastKnownLocation.lng,
        altitude: patch.lastKnownLocation.altitude ?? null,
        accuracy: patch.lastKnownLocation.accuracy ?? null,
        recordedAt: patch.lastKnownLocation.recordedAt || new Date().toISOString(),
      };
    }
    if (patch.currentEta !== undefined) cleanPatch.currentEta = patch.currentEta;
    if (patch.returnEta !== undefined) cleanPatch.returnEta = patch.returnEta;
    if (patch.lastPingAt !== undefined) cleanPatch.lastPingAt = patch.lastPingAt;
    if (patch.inactivityState !== undefined) cleanPatch.inactivityState = patch.inactivityState;
    if (patch.alertFlags !== undefined) cleanPatch.alertFlags = patch.alertFlags;
    if (patch.batteryPercent !== undefined) cleanPatch.batteryPercent = patch.batteryPercent;
    if (patch.isOnline !== undefined) cleanPatch.isOnline = patch.isOnline;
    if (patch.emergencyContactName !== undefined) {
      cleanPatch.emergencyContactName = String(patch.emergencyContactName).slice(0, 120);
    }
    if (patch.emergencyContactPhone !== undefined) {
      cleanPatch.emergencyContactPhone = String(patch.emergencyContactPhone).slice(0, 40);
    }

    await writeWithTimeout(setDoc(doc(db, 'trailSessions', sessionId), cleanPatch, { merge: true }), 6000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Flushes buffered IndexedDB pings and motionEvents into their dedicated
 * `trailSessions/{sessionId}/pings/{pingId}` and `motionEvents/{eventId}` subcollections.
 * Removes ONLY successfully written items from IndexedDB.
 */
export async function flushPendingTrailTrackingData(sessionId: string): Promise<{
  pingsFlushed: number;
  eventsFlushed: number;
  remainingPings: number;
}> {
  if (!db || !sessionId || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      pingsFlushed: 0,
      eventsFlushed: 0,
      remainingPings: await getPendingTrailPingCount(sessionId),
    };
  }

  let pingsFlushed = 0;
  let eventsFlushed = 0;

  try {
    const idb = await getTrackingDb();
    const pendingPings = (await idb.getAllFromIndex(
      STORE_PENDING_PINGS,
      'sessionId',
      sessionId
    )) as TrailPingRecord[];
    pendingPings.sort((a, b) => a.recordedAtMs - b.recordedAtMs);

    const pingBatch = pendingPings.slice(0, 25);
    for (const ping of pingBatch) {
      try {
        await writeWithTimeout(
          setDoc(
            doc(db, 'trailSessions', sessionId, 'pings', ping.id),
            {
              lat: ping.lat,
              lng: ping.lng,
              accuracy: ping.accuracy,
              altitude: ping.altitude,
              speed: ping.speed,
              heading: ping.heading,
              recordedAt: ping.recordedAt,
              recordedAtMs: ping.recordedAtMs,
              source: ping.source,
              ...(ping.batteryPercent != null ? { batteryPercent: ping.batteryPercent } : {}),
              createdByUid: auth?.currentUser?.uid || null,
            },
            { merge: true }
          ),
          6000
        );
        await idb.delete(STORE_PENDING_PINGS, ping.id);
        pingsFlushed += 1;
      } catch {
        break; // Stop batch on timeout/permission/network error; keep remaining buffered
      }
    }

    const pendingEvents = (await idb.getAllFromIndex(
      STORE_PENDING_MOTION_EVENTS,
      'sessionId',
      sessionId
    )) as TrailMotionEventRecord[];
    pendingEvents.sort((a, b) => a.timestampMs - b.timestampMs);

    for (const ev of pendingEvents.slice(0, 20)) {
      try {
        await writeWithTimeout(
          setDoc(
            doc(db, 'trailSessions', sessionId, 'motionEvents', ev.id),
            {
              type: ev.type,
              magnitude: ev.magnitude,
              timestamp: ev.timestamp,
              timestampMs: ev.timestampMs,
              acked: ev.acked,
              ...(isFiniteCoord(ev.lat, ev.lng) ? { lat: ev.lat, lng: ev.lng } : {}),
              ...(ev.note ? { note: ev.note.slice(0, 200) } : {}),
              createdByUid: auth?.currentUser?.uid || null,
            },
            { merge: true }
          ),
          6000
        );
        await idb.delete(STORE_PENDING_MOTION_EVENTS, ev.id);
        eventsFlushed += 1;
      } catch {
        break;
      }
    }

    // Also push latest ping metadata onto parent shadow doc
    if (pingsFlushed > 0) {
      const last = pingBatch[pingsFlushed - 1];
      await syncTrailSessionShadowDoc(sessionId, {
        lastPingAt: last.recordedAt,
        batteryPercent: last.batteryPercent ?? null,
        isOnline: true,
      });
    }

    const remainingPings = await getPendingTrailPingCount(sessionId);
    return { pingsFlushed, eventsFlushed, remainingPings };
  } catch {
    return {
      pingsFlushed,
      eventsFlushed,
      remainingPings: await getPendingTrailPingCount(sessionId),
    };
  }
}

/**
 * Loads ordered subcollection pings & motion events for SAR report building or track replay.
 */
export async function fetchTrailSessionSubcollections(sessionId: string): Promise<{
  pings: TrailPingRecord[];
  motionEvents: TrailMotionEventRecord[];
}> {
  const pings: TrailPingRecord[] = [];
  const motionEvents: TrailMotionEventRecord[] = [];
  if (!db || !sessionId) return { pings, motionEvents };

  try {
    const pq = query(
      collection(db, 'trailSessions', sessionId, 'pings'),
      orderBy('recordedAtMs', 'asc'),
      limit(500)
    );
    const psnap = await getDocs(pq);
    psnap.forEach((d) => {
      pings.push({ ...(d.data() as Omit<TrailPingRecord, 'id' | 'sessionId'>), id: d.id, sessionId });
    });
  } catch {
    // Fallback to parent session breadcrumbs in callers
  }

  try {
    const eq = query(
      collection(db, 'trailSessions', sessionId, 'motionEvents'),
      orderBy('timestampMs', 'desc'),
      limit(100)
    );
    const esnap = await getDocs(eq);
    esnap.forEach((d) => {
      motionEvents.push({
        ...(d.data() as Omit<TrailMotionEventRecord, 'id' | 'sessionId'>),
        id: d.id,
        sessionId,
      });
    });
  } catch {
    // Graceful fallback
  }

  return { pings, motionEvents };
}

/**
 * Dispatches immediate motion / pre-alert notifications to existing webhook/SOS endpoint
 * without exposing any secret keys in the client.
 */
export async function dispatchImmediateTrailAlert(params: {
  sessionId: string;
  hikerName: string;
  trailName: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  alertType: 'hard_drop' | 'extreme_slip' | 'pre_alert';
  lat: number;
  lng: number;
  accuracy?: number | null;
  batteryPercent?: number | null;
  magnitude?: number;
}): Promise<{ dispatched: boolean; channel: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { dispatched: false, channel: 'offline_buffered' };
  }
  try {
    const res = await fetch('/api/sos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: `trail_${params.alertType}`,
        sessionId: params.sessionId,
        hikerName: params.hikerName,
        trailName: params.trailName,
        emergencyContactName: params.emergencyContactName,
        emergencyContactPhone: params.emergencyContactPhone,
        lat: params.lat,
        lng: params.lng,
        accuracy: params.accuracy ?? null,
        batteryPercent: params.batteryPercent ?? null,
        magnitude: params.magnitude ?? null,
        triggeredAt: new Date().toISOString(),
        mapsUrl: isFiniteCoord(params.lat, params.lng)
          ? `https://maps.google.com/?q=${params.lat.toFixed(6)},${params.lng.toFixed(6)}`
          : null,
      }),
    });
    return { dispatched: res.ok, channel: res.ok ? 'api_sos_webhook' : 'queued_fallback' };
  } catch {
    return { dispatched: false, channel: 'queued_fallback' };
  }
}

/**
 * Computes dynamic ETA from remaining trail distance, elevation/terrain factor,
 * and recent moving speed (bounded safely to realistic Cameron Highlands hiking pace).
 */
export function computeDynamicTrailEta(params: {
  currentLat: number;
  currentLng: number;
  targetLat: number;
  targetLng: number;
  remainingElevationM?: number;
  recentSpeedMps?: number | null;
  direction: 'outbound' | 'return';
  nowMs?: number;
}): DynamicEtaResult {
  const nowMs = params.nowMs ?? Date.now();
  const straightM = isFiniteCoord(params.currentLat, params.currentLng) &&
    isFiniteCoord(params.targetLat, params.targetLng)
    ? calculateHaversineDistance(
        params.currentLat,
        params.currentLng,
        params.targetLat,
        params.targetLng
      )
    : 0;

  // Highland switchbacks add ~32% winding distance over straight-line distance
  const remainingMeters = Math.round(straightM * 1.32);

  // Terrain/elevation penalty (steeper ascent slows pace; gentle descent speeds slightly)
  const elevDelta = params.remainingElevationM ?? 200;
  const terrainFactor =
    params.direction === 'outbound'
      ? Math.min(1.85, Math.max(1.0, 1 + Math.max(0, elevDelta) / 650))
      : Math.min(1.25, Math.max(0.82, 0.92 + Math.max(0, elevDelta) / 1400));

  // Clamp recent moving speed to realistic highland walking band [1.2 km/h .. 5.2 km/h]
  const rawKmh =
    typeof params.recentSpeedMps === 'number' &&
    Number.isFinite(params.recentSpeedMps) &&
    params.recentSpeedMps > 0.25
      ? params.recentSpeedMps * 3.6
      : 2.6;
  const effectiveSpeedKmh = Number(Math.min(5.2, Math.max(1.2, rawKmh)).toFixed(2));
  const distKm = remainingMeters / 1000;
  const etaMinutes = Math.max(
    1,
    Math.round(((distKm / effectiveSpeedKmh) * terrainFactor) * 60)
  );

  return {
    etaIso: new Date(nowMs + etaMinutes * 60_000).toISOString(),
    etaMinutes,
    remainingMeters,
    effectiveSpeedKmh,
    terrainFactor: Number(terrainFactor.toFixed(2)),
    direction: params.direction,
  };
}

/**
 * Multi-signal Destination Arrival & Return-Trip Detector:
 * - Detects when hiker reaches the destination (<= 55m) for silent monitoring.
 * - While at destination, combines heading reversal toward trailhead,
 *   distance delta moving away from destination, moving speed, and route direction
 *   to detect when the return trip has started.
 */
export function evaluateDestinationAndReturnTrip(params: {
  currentLat: number;
  currentLng: number;
  startLat: number;
  startLng: number;
  destLat: number;
  destLng: number;
  alreadyArrived: boolean;
  headingDeg?: number | null;
  speedMps?: number | null;
  hasStepMotion?: boolean;
  prevDistanceFromDestM?: number | null;
}): ReturnTripSignalEvaluation {
  const distanceToDestinationM =
    isFiniteCoord(params.currentLat, params.currentLng) && isFiniteCoord(params.destLat, params.destLng)
      ? calculateHaversineDistance(params.currentLat, params.currentLng, params.destLat, params.destLng)
      : Infinity;
  const distanceToStartM =
    isFiniteCoord(params.currentLat, params.currentLng) && isFiniteCoord(params.startLat, params.startLng)
      ? calculateHaversineDistance(params.currentLat, params.currentLng, params.startLat, params.startLng)
      : Infinity;

  const atDestination =
    params.alreadyArrived || distanceToDestinationM <= DESTINATION_ARRIVAL_RADIUS_M;

  const bearingTowardStartDeg =
    isFiniteCoord(params.currentLat, params.currentLng) && isFiniteCoord(params.startLat, params.startLng)
      ? bearingDeg(params.currentLat, params.currentLng, params.startLat, params.startLng)
      : null;

  if (!atDestination) {
    return {
      atDestination: false,
      returningDetected: false,
      confidence: 0,
      reasons: [],
      distanceToDestinationM: Math.round(distanceToDestinationM),
      distanceToStartM: Math.round(distanceToStartM),
      bearingTowardStartDeg: bearingTowardStartDeg !== null ? Math.round(bearingTowardStartDeg) : null,
    };
  }

  let score = 0;
  const reasons: string[] = [];

  if (distanceToDestinationM >= RETURN_AWAY_DELTA_M) {
    score += 0.4;
    reasons.push(`Moved ${Math.round(distanceToDestinationM)}m away from destination`);
  }
  if (
    typeof params.prevDistanceFromDestM === 'number' &&
    distanceToDestinationM - params.prevDistanceFromDestM >= 12
  ) {
    score += 0.2;
    reasons.push('Increasing distance from destination');
  }
  if (
    typeof params.headingDeg === 'number' &&
    Number.isFinite(params.headingDeg) &&
    bearingTowardStartDeg !== null &&
    angleDiffDeg(params.headingDeg, bearingTowardStartDeg) <= 55
  ) {
    score += 0.3;
    reasons.push('Heading reversed toward trailhead');
  }
  if (
    (typeof params.speedMps === 'number' && params.speedMps >= 0.45) ||
    params.hasStepMotion
  ) {
    score += 0.2;
    reasons.push('Sustained walking movement detected');
  }

  const confidence = Number(Math.min(1, score).toFixed(2));
  const returningDetected = distanceToDestinationM >= RETURN_AWAY_DELTA_M && confidence >= 0.5;

  return {
    atDestination: true,
    returningDetected,
    confidence,
    reasons,
    distanceToDestinationM: Math.round(distanceToDestinationM),
    distanceToStartM: Math.round(distanceToStartM),
    bearingTowardStartDeg: bearingTowardStartDeg !== null ? Math.round(bearingTowardStartDeg) : null,
  };
}

/**
 * Classifies a hiker's live display status with clear precedence across
 * emergency, offline, off-trail, weak signal, resting, silent destination, and return states.
 */
export function classifyTrailHikerStatus(input: {
  status?: string;
  isActive?: boolean;
  checkedOutAt?: string;
  emergencyStatus?: string | null;
  alertFlags?: Partial<TrailAlertFlags> | null;
  inactivityState?: string | null;
  isOnline?: boolean;
  gpsAccuracy?: number | null;
  lastPingAgeSec?: number | null;
  isOffTrail?: boolean;
  isAtDestination?: boolean;
  isReturning?: boolean;
}): {
  status: ClassifiedHikerStatus;
  labelEn: string;
  labelBm: string;
  colorHex: string;
  isCriticalRed: boolean;
} {
  if (input.status === 'completed' || input.isActive === false || input.checkedOutAt) {
    return { status: 'completed', labelEn: 'Safe Checkout', labelBm: 'Daftar Keluar Selamat', colorHex: '#10b981', isCriticalRed: false };
  }
  if (input.status === 'sos' || input.emergencyStatus === 'AUTO_FALL' || input.emergencyStatus === 'AUTO_IMMOBILIZED') {
    return { status: 'sos', labelEn: 'SOS Emergency', labelBm: 'Kecemasan SOS', colorHex: '#ef4444', isCriticalRed: true };
  }
  if (input.status === 'motion_alert' || input.alertFlags?.hardDrop || input.alertFlags?.extremeSlip) {
    return {
      status: 'motion_alert',
      labelEn: input.alertFlags?.extremeSlip ? 'Extreme Slip Alert' : 'Hard Drop Alert',
      labelBm: input.alertFlags?.extremeSlip ? 'Amaran Tergelincir' : 'Amaran Jatuh Kuat',
      colorHex: '#ef4444',
      isCriticalRed: true,
    };
  }
  if (input.status === 'pre_alert' || input.inactivityState === 'pre_alert' || input.alertFlags?.preAlert) {
    return { status: 'pre_alert', labelEn: 'Pre-Alert (No Response)', labelBm: 'Pra-Amaran (Tiada Respons)', colorHex: '#f97316', isCriticalRed: true };
  }
  if (input.status === 'overdue') {
    return { status: 'overdue', labelEn: 'Overdue', labelBm: 'Lewat Balik', colorHex: '#ef4444', isCriticalRed: true };
  }
  if (
    input.isOnline === false ||
    input.alertFlags?.offlineCritical ||
    (typeof input.lastPingAgeSec === 'number' && input.lastPingAgeSec > 300 && input.status !== 'resting' && !input.isAtDestination)
  ) {
    return { status: 'offline', labelEn: 'Offline · Last Known', labelBm: 'Luar Talian · Lokasi Terakhir', colorHex: '#dc2626', isCriticalRed: true };
  }
  if (input.isOffTrail || input.alertFlags?.offTrail) {
    return { status: 'off_trail', labelEn: 'Off-Trail', labelBm: 'Luar Laluan', colorHex: '#f97316', isCriticalRed: false };
  }
  if (input.alertFlags?.weakSignal || (typeof input.gpsAccuracy === 'number' && input.gpsAccuracy > WEAK_GPS_ACCURACY_M)) {
    return { status: 'weak_signal', labelEn: 'Weak Signal', labelBm: 'Isyarat Lemah', colorHex: '#f59e0b', isCriticalRed: false };
  }
  if (input.isReturning || input.status === 'returning' || input.inactivityState === 'returning') {
    return { status: 'returning', labelEn: 'Returning', labelBm: 'Sedang Pulang', colorHex: '#38bdf8', isCriticalRed: false };
  }
  if (input.isAtDestination || input.inactivityState === 'silent_destination') {
    return { status: 'at_destination', labelEn: 'At Destination (Silent)', labelBm: 'Di Destinasi (Senyap)', colorHex: '#14b8a6', isCriticalRed: false };
  }
  if (input.status === 'resting' || input.inactivityState === 'resting') {
    return { status: 'resting', labelEn: 'Resting', labelBm: 'Berehat', colorHex: '#2dd4bf', isCriticalRed: false };
  }
  return { status: 'active', labelEn: 'Live Tracking', labelBm: 'Penjejakan Langsung', colorHex: '#10b981', isCriticalRed: false };
}

/**
 * Detects offline/signal gaps between consecutive timestamped track points.
 */
export function detectOfflineGapWindows(
  points: { lat: number; lng: number; timestamp?: string; recordedAt?: number }[],
  thresholdSec = OFFLINE_CARRIER_GAP_SEC
): OfflineGapWindow[] {
  const sorted = points
    .filter((p) => isFiniteCoord(p.lat, p.lng))
    .map((p) => ({
      ...p,
      ms:
        typeof p.recordedAt === 'number' && Number.isFinite(p.recordedAt)
          ? p.recordedAt
          : p.timestamp
          ? Date.parse(p.timestamp)
          : 0,
    }))
    .filter((p) => p.ms > 0)
    .sort((a, b) => a.ms - b.ms);

  const gaps: OfflineGapWindow[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const dtSec = Math.round((sorted[i].ms - sorted[i - 1].ms) / 1000);
    if (dtSec >= thresholdSec) {
      gaps.push({
        startedAt: new Date(sorted[i - 1].ms).toISOString(),
        endedAt: new Date(sorted[i].ms).toISOString(),
        durationSec: dtSec,
        fromLat: sorted[i - 1].lat,
        fromLng: sorted[i - 1].lng,
        toLat: sorted[i].lat,
        toLng: sorted[i].lng,
      });
    }
  }
  return gaps;
}

/**
 * Builds a complete SAR & Emergency Contact Incident Report snapshot
 * containing full breadcrumb polyline, GeoJSON + GPX-ready log, offline gaps,
 * motion events, beacons, hiker profile, emergency contact, battery, and accuracy notes.
 */
export function buildTrailIncidentReport(params: {
  sessionId: string;
  hikerName: string;
  hikerPhone?: string;
  userEmail?: string;
  groupSize?: number;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  trailId: string;
  trailName: string;
  status: string;
  batteryPercent: number | null;
  gpsAccuracy: number | null;
  points: { lat: number; lng: number; altitude?: number | null; accuracy?: number | null; timestamp?: string; source?: string }[];
  motionEvents?: TrailMotionEventRecord[];
  arrivalRecord?: DestinationArrivalRecord | null;
  checkoutBeacon?: BeaconSnapshot | null;
  generatedBy?: string;
}): TrailIncidentReportSnapshot {
  const validPts = params.points.filter((p) => isFiniteCoord(p.lat, p.lng));
  const first = validPts[0];
  const last = validPts[validPts.length - 1];
  const nowIso = new Date().toISOString();

  const startBeacon: BeaconSnapshot | null = first
    ? {
        lat: first.lat,
        lng: first.lng,
        altitude: first.altitude ?? null,
        accuracy: first.accuracy ?? null,
        recordedAt: first.timestamp || nowIso,
      }
    : null;

  const lastKnownGps: BeaconSnapshot | null = last
    ? {
        lat: last.lat,
        lng: last.lng,
        altitude: last.altitude ?? null,
        accuracy: last.accuracy ?? params.gpsAccuracy ?? null,
        batteryPercent: params.batteryPercent ?? null,
        recordedAt: last.timestamp || nowIso,
      }
    : null;

  const offlineWindows = detectOfflineGapWindows(validPts);
  const accValues = validPts
    .map((p) => p.accuracy)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avgAcc = accValues.length > 0 ? Math.round(accValues.reduce((a, b) => a + b, 0) / accValues.length) : null;
  const maxAcc = accValues.length > 0 ? Math.round(Math.max(...accValues)) : null;

  const accuracyNotes = avgAcc !== null
    ? `Avg ±${avgAcc}m (worst ±${maxAcc}m across ${accValues.length} fixes). Dense moss forest canopy can inflate errors.`
    : params.gpsAccuracy !== null
    ? `Latest fix ±${Math.round(params.gpsAccuracy)}m. Verify visually within 50m–100m search radius.`
    : 'No horizontal accuracy metadata recorded; treat coordinates as approximate.';

  const gpxReadyTrack = validPts.map((p) => ({
    lat: Number(p.lat.toFixed(6)),
    lng: Number(p.lng.toFixed(6)),
    ele: Math.round(p.altitude ?? 1450),
    time: p.timestamp || nowIso,
    source: p.source || 'gps',
  }));

  const features: Record<string, unknown>[] = [];
  if (validPts.length > 1) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'breadcrumb_track',
        sessionId: params.sessionId,
        trailName: params.trailName,
        pingCount: validPts.length,
      },
      geometry: {
        type: 'LineString',
        coordinates: validPts.map((p) => [p.lng, p.lat, Math.round(p.altitude ?? 1450)]),
      },
    });
  }
  if (startBeacon) {
    features.push({
      type: 'Feature',
      properties: { kind: 'start_beacon', recordedAt: startBeacon.recordedAt },
      geometry: { type: 'Point', coordinates: [startBeacon.lng, startBeacon.lat] },
    });
  }
  if (lastKnownGps) {
    features.push({
      type: 'Feature',
      properties: { kind: 'last_known_gps', recordedAt: lastKnownGps.recordedAt, accuracy: lastKnownGps.accuracy },
      geometry: { type: 'Point', coordinates: [lastKnownGps.lng, lastKnownGps.lat] },
    });
  }
  if (params.arrivalRecord) {
    features.push({
      type: 'Feature',
      properties: { kind: 'destination_arrival', arrivedAt: params.arrivalRecord.arrivedAt },
      geometry: { type: 'Point', coordinates: [params.arrivalRecord.lng, params.arrivalRecord.lat] },
    });
  }
  if (params.checkoutBeacon) {
    features.push({
      type: 'Feature',
      properties: { kind: 'checkout_beacon', recordedAt: params.checkoutBeacon.recordedAt },
      geometry: { type: 'Point', coordinates: [params.checkoutBeacon.lng, params.checkoutBeacon.lat] },
    });
  }

  return {
    id: `sar-${params.sessionId.slice(0, 8)}-${Date.now().toString(36)}`,
    sessionId: params.sessionId,
    generatedAt: nowIso,
    generatedBy: params.generatedBy || auth?.currentUser?.email || 'Trail Monitor Command',
    hiker: {
      name: params.hikerName,
      phone: params.hikerPhone,
      email: params.userEmail,
      groupSize: params.groupSize || 1,
      emergencyContactName: params.emergencyContactName || 'N/A',
      emergencyContactPhone: params.emergencyContactPhone || 'N/A',
    },
    trail: {
      id: params.trailId,
      name: params.trailName,
    },
    status: params.status,
    startBeacon,
    lastKnownGps,
    arrivalRecord: params.arrivalRecord || null,
    checkoutBeacon: params.checkoutBeacon || null,
    pingCount: validPts.length,
    offlineWindows,
    motionAlerts: params.motionEvents || [],
    batteryPercent: params.batteryPercent ?? null,
    accuracyNotes,
    geoJson: {
      type: 'FeatureCollection',
      features,
    },
    gpxReadyTrack,
  };
}

export async function saveTrailIncidentReportToCloud(
  report: TrailIncidentReportSnapshot
): Promise<{ saved: boolean; queuedOffline: boolean }> {
  try {
    const idb = await getTrackingDb();
    await idb.put(STORE_PENDING_REPORTS, report);
  } catch {
    // ignore idb error
  }
  if (!db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { saved: false, queuedOffline: true };
  }
  try {
    await setDoc(doc(db, 'trailIncidentReports', report.id), {
      ...report,
      createdByUid: auth?.currentUser?.uid || null,
      createdAt: serverTimestamp(),
    });
    const idb = await getTrackingDb();
    await idb.delete(STORE_PENDING_REPORTS, report.id).catch(() => {});
    return { saved: true, queuedOffline: false };
  } catch {
    return { saved: false, queuedOffline: true };
  }
}

export function downloadSarReportGeoJson(report: TrailIncidentReportSnapshot): void {
  const slug = report.hiker.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'hiker';
  triggerBlobDownload(
    JSON.stringify(report.geoJson, null, 2),
    `camgo-sar-${slug}-${report.generatedAt.slice(0, 10)}.geojson`,
    'application/geo+json;charset=utf-8'
  );
}

export function downloadSarReportJson(report: TrailIncidentReportSnapshot): void {
  const slug = report.hiker.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'hiker';
  triggerBlobDownload(
    JSON.stringify(report, null, 2),
    `camgo-sar-report-${slug}-${report.generatedAt.slice(0, 10)}.json`,
    'application/json;charset=utf-8'
  );
}

/**
 * Caches completed track records in IndexedDB for offline Archive browsing.
 */
export async function cacheCompletedSessionsArchiveLocal(
  sessions: Record<string, unknown>[]
): Promise<void> {
  if (!sessions.length) return;
  try {
    const idb = await getTrackingDb();
    const tx = idb.transaction(STORE_COMPLETED_ARCHIVE, 'readwrite');
    for (const s of sessions) {
      if (typeof s.id === 'string' && s.id) {
        await tx.store.put(s);
      }
    }
    await tx.done;
  } catch {
    // ignore storage quota errors
  }
}

export async function readCompletedSessionsArchiveLocal<T = Record<string, unknown>>(): Promise<T[]> {
  try {
    const idb = await getTrackingDb();
    return (await idb.getAll(STORE_COMPLETED_ARCHIVE)) as T[];
  } catch {
    return [];
  }
}

/**
 * Queries completed trail sessions from `trailSessions` (plus merges `safety_sessions`)
 * with automatic IndexedDB fallback when offline or unavailable.
 */
export async function fetchCompletedTrailSessionsFromArchive<
  T extends { id: string; status?: string; checkedOutAt?: string; completedAt?: unknown; updatedAt?: string }
>(fallbackSessions: T[] = []): Promise<{ sessions: T[]; fromOfflineCache: boolean }> {
  const byId = new Map<string, T>();
  const mergeList = (list: T[]) => {
    list.forEach((item) => {
      if (!item?.id) return;
      const existing = byId.get(item.id);
      byId.set(item.id, existing ? { ...existing, ...item } : item);
    });
  };

  // Seed with caller-supplied live completed sessions
  mergeList(fallbackSessions.filter((s) => s.status === 'completed'));

  if (!db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const cached = await readCompletedSessionsArchiveLocal<T>();
    mergeList(cached);
    return { sessions: Array.from(byId.values()), fromOfflineCache: true };
  }

  let cloudHit = false;
  try {
    const tsQuery = query(
      collection(db, 'trailSessions'),
      where('status', '==', 'completed'),
      limit(150)
    );
    const snap = await getDocs(tsQuery);
    const tsRows: T[] = [];
    snap.forEach((d) => {
      tsRows.push({ ...(d.data() as T), id: d.id });
    });
    mergeList(tsRows);
    cloudHit = true;
  } catch {
    // May lack index or permission; fall back gracefully
  }

  try {
    const ssQuery = query(
      collection(db, 'safety_sessions'),
      where('status', '==', 'completed'),
      limit(150)
    );
    const snap = await getDocs(ssQuery);
    const ssRows: T[] = [];
    snap.forEach((d) => {
      ssRows.push({ ...(d.data() as T), id: d.id });
    });
    mergeList(ssRows);
    cloudHit = true;
  } catch {
    // Graceful fallback
  }

  const cached = await readCompletedSessionsArchiveLocal<T>();
  if (!cloudHit) {
    mergeList(cached);
    return { sessions: Array.from(byId.values()), fromOfflineCache: true };
  }

  const finalList = Array.from(byId.values());
  await cacheCompletedSessionsArchiveLocal(finalList as unknown as Record<string, unknown>[]);
  return { sessions: finalList, fromOfflineCache: false };
}

/**
 * Safely deletes a COMPLETED trail track from IndexedDB and Firestore
 * (`trailSessions/{id}` & `safety_sessions/{id}`). Refuses to delete active
 * sessions or destination beacons still marked active/under review.
 */
export async function deleteCompletedTrailTrack(
  sessionId: string,
  options: {
    status?: string;
    isActive?: boolean;
    ownerUid?: string | null;
    isAdmin?: boolean;
  }
): Promise<{ deleted: boolean; reason?: string }> {
  if (!sessionId) return { deleted: false, reason: 'Missing session ID' };

  const statusNorm = String(options.status || '').toLowerCase();
  const isCompletedState =
    statusNorm === 'completed' || statusNorm === 'safe' || options.isActive === false;
  if (!isCompletedState) {
    return {
      deleted: false,
      reason: 'Active sessions cannot be deleted. Complete safe check-out first.',
    };
  }

  const currentUid = auth?.currentUser?.uid || null;
  const isOwner = Boolean(currentUid && options.ownerUid && currentUid === options.ownerUid);
  if (!options.isAdmin && !isOwner) {
    return {
      deleted: false,
      reason: 'Only an admin or the trail owner can delete this completed track.',
    };
  }

  // 1. Clean local IndexedDB caches & pending outbox entries for this sessionId
  try {
    const idb = await getTrackingDb();
    await idb.delete(STORE_COMPLETED_ARCHIVE, sessionId).catch(() => {});

    const pendingPings = await idb.getAllFromIndex(STORE_PENDING_PINGS, 'sessionId', sessionId);
    for (const p of pendingPings) {
      await idb.delete(STORE_PENDING_PINGS, p.id).catch(() => {});
    }

    const pendingEvents = await idb.getAllFromIndex(
      STORE_PENDING_MOTION_EVENTS,
      'sessionId',
      sessionId
    );
    for (const ev of pendingEvents) {
      await idb.delete(STORE_PENDING_MOTION_EVENTS, ev.id).catch(() => {});
    }

    const pendingReports = await idb.getAllFromIndex(
      STORE_PENDING_REPORTS,
      'sessionId',
      sessionId
    );
    for (const rp of pendingReports) {
      await idb.delete(STORE_PENDING_REPORTS, rp.id).catch(() => {});
    }
  } catch {
    // Continue to cloud delete
  }

  // 2. Delete from Firestore if online and not an in-memory demo fixture
  if (
    db &&
    !sessionId.startsWith('demo-qa-') &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  ) {
    try {
      await deleteDoc(doc(db, 'trailSessions', sessionId)).catch(() => {});
      await deleteDoc(doc(db, 'safety_sessions', sessionId)).catch(() => {});
    } catch {
      return { deleted: false, reason: 'Cloud deletion blocked (check permissions).' };
    }
  }

  return { deleted: true };
}

