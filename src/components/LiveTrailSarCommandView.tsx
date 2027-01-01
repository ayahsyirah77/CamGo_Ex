import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Battery,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  FileText,
  Layers,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Users,
  WifiOff,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { CAMERON_TRAILS } from '../data/trailsData';
import { TrailSafetySession } from '../services/trailSafetyService';
import { calculateHaversineDistance } from '../utils/beaconUtils';
import { exportBreadcrumbsGpx } from '../utils/sarExport';
import {
  acknowledgeTrailEvent,
  addSarDispatchNote,
  exportLiveSarSnapshotCsv,
  exportLiveSarSnapshotPdf,
  flushPendingTrailOpsOutbox,
  formatResponseElapsed,
  formatShortTimeMy,
  timestampToMs,
} from '../services/trailLiveOpsService';
import {
  classifyTrailHikerStatus,
  detectOfflineGapWindows,
} from '../services/trailTrackingStore';
import type {
  AcknowledgmentInfo,
  DispatchNote,
  DispatchPriority,
  MotionEvent,
  TrailPing,
  TrailSession,
  TrailSessionStatus,
} from '../types/trailSafety';
import { Language } from '../types';

const HIKER_COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#a78bfa', '#f43f5e', '#14b8a6'];

interface LiveTrailSarCommandViewProps {
  sessions: TrailSafetySession[]; // All active sessions on the selected trail corridor
  initialFocusSessionId: string | null; // null = "All Active Hikers on Trail" corridor mode
  trailTitle: string;
  operatorUid: string;
  operatorName: string;
  language: Language;
  onBack: () => void;
  onSessionClosed: (sessionId: string) => void;
  onToast: (msg: string) => void;
}

function toUnifiedSession(s: TrailSafetySession, cloudPatch?: Partial<TrailSession>): TrailSession {
  const lat = cloudPatch?.lastKnownLocation?.lat ?? s.currentLocation?.lat ?? s.lastKnownLat ?? 0;
  const lng = cloudPatch?.lastKnownLocation?.lng ?? s.currentLocation?.lng ?? s.lastKnownLng ?? 0;
  return {
    id: s.id,
    sessionId: s.id,
    userId: (s as { userId?: string }).userId || s.uid || null,
    uid: s.uid || null,
    hikerName: cloudPatch?.hikerName || s.hikerName,
    hikerPhone: cloudPatch?.hikerPhone || s.hikerPhone || null,
    groupSize: cloudPatch?.groupSize || s.groupSize || 1,
    trailId: cloudPatch?.trailId || s.trailId,
    trailName: cloudPatch?.trailName || s.trailName,
    status: (cloudPatch?.status || s.status || 'active') as TrailSessionStatus,
    isActive: cloudPatch?.isActive ?? s.isActive,
    isDemo: cloudPatch?.isDemo ?? Boolean((s as { isDemo?: boolean }).isDemo),
    emergencyContactName: cloudPatch?.emergencyContactName || s.emergencyContactName || 'Emergency Contact',
    emergencyContactPhone: cloudPatch?.emergencyContactPhone || s.emergencyContactPhone || s.emergencyContact || '',
    startBeacon: cloudPatch?.startBeacon || s.breadcrumbs?.[0]
      ? (cloudPatch?.startBeacon || {
          lat: s.breadcrumbs![0].lat,
          lng: s.breadcrumbs![0].lng,
          altitude: s.breadcrumbs![0].altitude ?? null,
          recordedAt: s.breadcrumbs![0].timestamp || s.startedAt || '',
        })
      : null,
    destinationBeacon: cloudPatch?.destinationBeacon || (s.arrivalRecord ? {
      lat: s.arrivalRecord.lat,
      lng: s.arrivalRecord.lng,
      altitude: s.arrivalRecord.altitude ?? null,
      recordedAt: s.arrivalRecord.arrivedAt,
    } : null),
    checkoutBeacon: cloudPatch?.checkoutBeacon || (s.checkoutBeacon ? {
      lat: s.checkoutBeacon.lat,
      lng: s.checkoutBeacon.lng,
      altitude: s.checkoutBeacon.altitude ?? null,
      accuracy: s.checkoutBeacon.accuracy ?? null,
      batteryPercent: s.checkoutBeacon.batteryPercent ?? null,
      recordedAt: s.checkoutBeacon.recordedAt,
    } : null),
    lastKnownLocation: cloudPatch?.lastKnownLocation || (lat && lng ? {
      lat,
      lng,
      accuracy: s.telemetry?.gpsAccuracy ?? null,
      altitude: s.currentAltitude ?? null,
      batteryPercent: s.telemetry?.batteryPercent ?? null,
      isOnline: s.telemetry?.isOnline,
      recordedAt: s.lastPingAt || s.lastHeartbeatAt || s.updatedAt || '',
    } : null),
    etaOutboundMinutes: cloudPatch?.etaOutboundMinutes ?? null,
    etaReturnMinutes: cloudPatch?.etaReturnMinutes ?? null,
    currentEta: cloudPatch?.currentEta || s.currentEta || s.expectedReturnAt || null,
    returnEta: cloudPatch?.returnEta || s.returnEta || null,
    expectedReturnAt: cloudPatch?.expectedReturnAt || s.expectedReturnAt || null,
    inactivityState: (cloudPatch?.inactivityState ?? s.inactivityState ?? null) as TrailSession['inactivityState'],
    alertFlags: cloudPatch?.alertFlags || s.alertFlags || null,
    lastCheckInAck: cloudPatch?.lastCheckInAck || null,
    batteryPercent: cloudPatch?.batteryPercent ?? s.telemetry?.batteryPercent ?? null,
    isOnline: cloudPatch?.isOnline ?? s.telemetry?.isOnline ?? true,
    startedAt: cloudPatch?.startedAt || s.startedAt || null,
    lastPingAt: cloudPatch?.lastPingAt || s.lastPingAt || s.lastHeartbeatAt || s.updatedAt || null,
    updatedAt: cloudPatch?.updatedAt || s.updatedAt || null,
  };
}

function getAgeLabel(ms: number, nowMs: number): string {
  if (!ms) return 'No ping';
  const sec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (sec < 15) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

function getPriorityStyle(priority: DispatchPriority): string {
  if (priority === 'critical') return 'bg-rose-500/20 text-rose-200 border-rose-400/50';
  if (priority === 'action') return 'bg-amber-500/20 text-amber-200 border-amber-400/50';
  return 'bg-sky-500/20 text-sky-200 border-sky-400/40';
}

export const LiveTrailSarCommandView: React.FC<LiveTrailSarCommandViewProps> = ({
  sessions,
  initialFocusSessionId,
  trailTitle,
  operatorUid,
  operatorName,
  language,
  onBack,
  onSessionClosed,
  onToast,
}) => {
  const isBm = language === 'bm';
  const [focusedId, setFocusedId] = useState<string>(
    initialFocusSessionId || sessions[0]?.id || ''
  );
  const [compareMode, setCompareMode] = useState<'focus' | 'split'>(
    !initialFocusSessionId && sessions.length > 1 ? 'split' : 'focus'
  );
  const [feedCollapsed, setFeedCollapsed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );

  // Scoped real-time Firestore state for active session(s) on this trail
  const [cloudSessionsById, setCloudSessionsById] = useState<Record<string, Partial<TrailSession>>>({});
  const [pingsBySession, setPingsBySession] = useState<Record<string, TrailPing[]>>({});
  const [eventsBySession, setEventsBySession] = useState<Record<string, MotionEvent[]>>({});
  const [notesBySession, setNotesBySession] = useState<Record<string, DispatchNote[]>>({});

  // SAR Dispatch Note composer
  const [noteMessage, setNoteMessage] = useState('');
  const [notePriority, setNotePriority] = useState<DispatchPriority>('info');
  const [shareNoteCorridor, setShareNoteCorridor] = useState(true);
  const [savingNote, setSavingNote] = useState(false);

  // Close session confirmation
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const [closingSession, setClosingSession] = useState(false);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const dynamicLayerRef = useRef<L.LayerGroup | null>(null);
  const animatedMarkerRefs = useRef<Record<string, L.CircleMarker>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      void flushPendingTrailOpsOutbox();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Ensure focusedId stays valid if a session completes/leaves
  useEffect(() => {
    if (sessions.length === 0) return;
    if (!sessions.some((s) => s.id === focusedId)) {
      setFocusedId(sessions[0].id);
    }
  }, [sessions, focusedId]);

  // Scoped Firestore listeners ONLY for the focused session (+ up to 3 compared corridor sessions)
  // Avoids duplicate streams by keying strictly on session ID list
  const watchedIdsKey = useMemo(() => {
    const ids = sessions.slice(0, 4).map((s) => s.id);
    if (focusedId && !ids.includes(focusedId)) ids.unshift(focusedId);
    return ids.slice(0, 4).join(',');
  }, [sessions, focusedId]);

  useEffect(() => {
    if (!db || !watchedIdsKey) return;
    const ids = watchedIdsKey.split(',').filter(Boolean);
    const unsubs: (() => void)[] = [];

    ids.forEach((sid) => {
      // Shadow trailSessions metadata
      unsubs.push(
        onSnapshot(
          doc(db, 'trailSessions', sid),
          (snap) => {
            if (!snap.exists()) return;
            setCloudSessionsById((prev) => ({
              ...prev,
              [sid]: snap.data() as Partial<TrailSession>,
            }));
          },
          () => {
            // Permission or offline — fall back cleanly to safety_sessions data
          }
        )
      );

      // Pings subcollection (bounded last 150)
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'trailSessions', sid, 'pings'),
            orderBy('recordedAtMs', 'asc'),
            limit(150)
          ),
          (snap) => {
            const rows: TrailPing[] = snap.docs.map((d) => ({
              ...(d.data() as Omit<TrailPing, 'id' | 'sessionId'>),
              id: d.id,
              sessionId: sid,
            }));
            setPingsBySession((prev) => ({ ...prev, [sid]: rows }));
          },
          () => {}
        )
      );

      // Motion events subcollection (bounded last 80)
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'trailSessions', sid, 'motionEvents'),
            orderBy('timestampMs', 'desc'),
            limit(80)
          ),
          (snap) => {
            const rows: MotionEvent[] = snap.docs.map((d) => {
              const raw = d.data() as Partial<MotionEvent> & {
                acked?: boolean;
                acknowledged?: boolean;
                acknowledgedBy?: string;
                acknowledgedByName?: string;
                acknowledgedAt?: string;
                responseTimeSeconds?: number;
              };
              const ackObj: AcknowledgmentInfo = raw.ack || {
                acknowledged: Boolean(raw.acked || raw.acknowledged),
                acknowledgedBy: raw.acknowledgedBy || null,
                acknowledgedByName: raw.acknowledgedByName || null,
                acknowledgedAt: raw.acknowledgedAt || null,
                responseTimeSeconds: raw.responseTimeSeconds ?? null,
              };
              return {
                id: d.id,
                sessionId: sid,
                type: (raw.type || 'check_in') as MotionEvent['type'],
                magnitude: raw.magnitude ?? null,
                timestamp: raw.timestamp || new Date(raw.timestampMs || Date.now()).toISOString(),
                timestampMs: raw.timestampMs || timestampToMs(raw.timestamp),
                lat: raw.lat ?? null,
                lng: raw.lng ?? null,
                note: raw.note || null,
                acked: ackObj.acknowledged,
                ack: ackObj,
                deliveryReceipt: raw.deliveryReceipt || null,
              };
            });
            setEventsBySession((prev) => ({ ...prev, [sid]: rows }));
          },
          () => {}
        )
      );

      // Dispatch notes subcollection
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'trailSessions', sid, 'dispatchNotes'),
            orderBy('createdAtMs', 'desc'),
            limit(100)
          ),
          (snap) => {
            const rows: DispatchNote[] = snap.docs.map((d) => ({
              ...(d.data() as Omit<DispatchNote, 'id'>),
              id: d.id,
              sessionId: sid,
              queuedOffline: false,
            }));
            setNotesBySession((prev) => ({ ...prev, [sid]: rows }));
          },
          () => {}
        )
      );
    });

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [watchedIdsKey]);

  const unifiedSessions = useMemo(
    () => sessions.map((s) => toUnifiedSession(s, cloudSessionsById[s.id])),
    [sessions, cloudSessionsById]
  );

  const focusedSession = useMemo(
    () => unifiedSessions.find((s) => s.id === focusedId) || unifiedSessions[0] || null,
    [unifiedSessions, focusedId]
  );

  const getPingsFor = (s: TrailSession): TrailPing[] => {
    const cloudPings = pingsBySession[s.id] || [];
    if (cloudPings.length > 0) return cloudPings;
    const raw = sessions.find((orig) => orig.id === s.id);
    return (raw?.breadcrumbs || []).map((b, i) => ({
      id: `crumb-${i}`,
      sessionId: s.id,
      lat: b.lat,
      lng: b.lng,
      accuracy: b.accuracy ?? null,
      altitude: b.altitude ?? null,
      speed: null,
      heading: null,
      source: b.segmentBreak ? 'cached' : 'gps',
      recordedAt: b.timestamp || s.startedAt || '',
      recordedAtMs: timestampToMs(b.timestamp),
    }));
  };

  const focusedPings = focusedSession ? getPingsFor(focusedSession) : [];
  const focusedEvents = focusedSession ? eventsBySession[focusedSession.id] || [] : [];

  // Shared corridor dispatch notes (focused session + any corridor-shared notes from sibling hikers)
  const visibleDispatchNotes = useMemo(() => {
    if (!focusedSession) return [];
    const merged = new Map<string, DispatchNote>();
    Object.entries(notesBySession).forEach(([sid, list]) => {
      list.forEach((note) => {
        if (sid === focusedSession.id || note.shareAcrossCorridor) {
          merged.set(note.id, note);
        }
      });
    });
    return Array.from(merged.values()).sort(
      (a, b) => (b.createdAtMs || timestampToMs(b.createdAt)) - (a.createdAtMs || timestampToMs(a.createdAt))
    );
  }, [notesBySession, focusedSession]);

  const unackedCountFor = (sid: string): number =>
    (eventsBySession[sid] || []).filter((e) => !e.ack?.acknowledged && e.type !== 'resumed').length;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const initLat = focusedSession?.lastKnownLocation?.lat || 4.4926;
    const initLng = focusedSession?.lastKnownLocation?.lng || 101.3879;
    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView([initLat, initLng], 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    }).addTo(map);

    dynamicLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      dynamicLayerRef.current = null;
      animatedMarkerRefs.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Render all active hikers on the shared trail corridor with color-coded trails & alert pins
  useEffect(() => {
    const map = mapRef.current;
    const layer = dynamicLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const boundsPts: [number, number][] = [];

    // Reference trail corridor polyline
    const refTrail = CAMERON_TRAILS.find(
      (t) =>
        t.id === focusedSession?.trailId ||
        t.name.toLowerCase() === (focusedSession?.trailName || trailTitle).toLowerCase()
    );
    if (refTrail && refTrail.coordinates.length > 1) {
      L.polyline(refTrail.coordinates, {
        color: '#94a3b8',
        weight: 3,
        opacity: 0.4,
        dashArray: '6 8',
      }).addTo(layer);
      refTrail.coordinates.forEach((c) => boundsPts.push(c));
    }

    unifiedSessions.forEach((sess, idx) => {
      const color = HIKER_COLORS[idx % HIKER_COLORS.length];
      const isFocused = sess.id === focusedSession?.id;
      const pings = getPingsFor(sess).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      const events = eventsBySession[sess.id] || [];
      const classified = classifyTrailHikerStatus({
        status: sess.status,
        isActive: sess.isActive,
        inactivityState: sess.inactivityState,
        isOnline: sess.isOnline,
        gpsAccuracy: sess.lastKnownLocation?.accuracy ?? null,
        lastPingAgeSec: sess.lastPingAt ? Math.floor((nowMs - timestampToMs(sess.lastPingAt)) / 1000) : null,
        alertFlags: sess.alertFlags,
      });

      if (pings.length > 1) {
        L.polyline(
          pings.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color,
            weight: isFocused ? 5 : 3,
            opacity: compareMode === 'split' || isFocused ? 0.95 : 0.45,
          }
        ).addTo(layer);
      }

      // Start trailhead pin
      const startPt = sess.startBeacon || pings[0];
      if (startPt) {
        L.circleMarker([startPt.lat, startPt.lng], {
          radius: 5,
          color: '#ffffff',
          weight: 1.5,
          fillColor: color,
          fillOpacity: 1,
        })
          .bindTooltip(`${sess.hikerName} · Check-In Start`)
          .addTo(layer);
        boundsPts.push([startPt.lat, startPt.lng]);
      }

      // Destination arrival beacon
      if (sess.destinationBeacon) {
        L.circleMarker([sess.destinationBeacon.lat, sess.destinationBeacon.lng], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#14b8a6',
          fillOpacity: 1,
        })
          .bindTooltip(`${sess.hikerName} · Destination Arrival`)
          .addTo(layer);
        boundsPts.push([sess.destinationBeacon.lat, sess.destinationBeacon.lng]);
      }

      // RED last-critical-location marker if offline or critical
      const latestPt = sess.lastKnownLocation || pings[pings.length - 1];
      if (latestPt && classified.isCriticalRed) {
        L.circleMarker([latestPt.lat, latestPt.lng], {
          radius: 13,
          color: '#ef4444',
          weight: 2.5,
          fillColor: '#ef4444',
          fillOpacity: 0.22,
        }).addTo(layer);
      }

      // Motion events alert pins
      events.forEach((ev) => {
        if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number') return;
        const evColor =
          ev.type === 'hard_drop' || ev.type === 'extreme_slip' || ev.type === 'pre_alert'
            ? '#ef4444'
            : ev.type === 'inactivity_prompt'
            ? '#f59e0b'
            : '#38bdf8';
        L.circleMarker([ev.lat, ev.lng], {
          radius: 6.5,
          color: '#ffffff',
          weight: 2,
          fillColor: evColor,
          fillOpacity: 0.95,
        })
          .bindTooltip(
            `${ev.type.toUpperCase()} (${ev.ack?.acknowledged ? 'ACKED' : 'UNACKED'}) · ${formatShortTimeMy(ev.timestamp)}`
          )
          .addTo(layer);
      });

      // Live animated hiker position marker (kept in ref for smooth coordinate moves)
      if (latestPt) {
        boundsPts.push([latestPt.lat, latestPt.lng]);
        const existingMarker = animatedMarkerRefs.current[sess.id];
        if (existingMarker && map.hasLayer(existingMarker)) {
          existingMarker.setLatLng([latestPt.lat, latestPt.lng]);
          existingMarker.setStyle({
            fillColor: classified.isCriticalRed ? '#ef4444' : color,
            radius: isFocused ? 9 : 7,
          });
        } else {
          const marker = L.circleMarker([latestPt.lat, latestPt.lng], {
            radius: isFocused ? 9 : 7,
            color: '#061411',
            weight: 2.5,
            fillColor: classified.isCriticalRed ? '#ef4444' : color,
            fillOpacity: 1,
          })
            .bindTooltip(
              `${sess.hikerName} · ${classified.labelEn}${sess.batteryPercent != null ? ` · ${sess.batteryPercent}%` : ''}`
            )
            .on('click', () => setFocusedId(sess.id))
            .addTo(map);
          animatedMarkerRefs.current[sess.id] = marker;
        }
      }
    });

    if (boundsPts.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [32, 32], maxZoom: 16 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unifiedSessions, eventsBySession, compareMode, focusedId, nowMs]);

  const handleAcknowledge = async (eventId?: string | null, eventTimestamp?: unknown) => {
    if (!focusedSession) return;
    const res = await acknowledgeTrailEvent({
      sessionId: focusedSession.id,
      eventId: eventId || null,
      eventTimestamp: eventTimestamp || focusedSession.startedAt,
      operatorUid,
      operatorName,
    });
    if (eventId) {
      setEventsBySession((prev) => ({
        ...prev,
        [focusedSession.id]: (prev[focusedSession.id] || []).map((e) =>
          e.id === eventId ? { ...e, acked: true, ack: res.ack } : e
        ),
      }));
    } else {
      setCloudSessionsById((prev) => ({
        ...prev,
        [focusedSession.id]: { ...prev[focusedSession.id], lastCheckInAck: res.ack },
      }));
    }
    onToast(
      res.queuedOffline
        ? 'Acknowledgment saved offline — will sync automatically.'
        : `Acknowledged (${formatResponseElapsed(res.ack.responseTimeSeconds)} response).`
    );
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusedSession || !noteMessage.trim()) return;
    setSavingNote(true);
    try {
      const res = await addSarDispatchNote({
        sessionId: focusedSession.id,
        trailId: focusedSession.trailId,
        trailName: focusedSession.trailName,
        shareAcrossCorridor: shareNoteCorridor,
        authorId: operatorUid || auth?.currentUser?.uid || 'sar-operator',
        authorName: operatorName || 'SAR Operator',
        priority: notePriority,
        message: noteMessage,
      });
      setNotesBySession((prev) => ({
        ...prev,
        [focusedSession.id]: [res.note, ...(prev[focusedSession.id] || [])],
      }));
      setNoteMessage('');
      onToast(
        res.queuedOffline
          ? 'Dispatch note queued offline (IndexedDB).'
          : 'SAR dispatch note saved.'
      );
    } finally {
      setSavingNote(false);
    }
  };

  const handleEndSession = async () => {
    if (!confirmCloseId || !db) return;
    setClosingSession(true);
    try {
      const nowIso = new Date().toISOString();
      await setDoc(
        doc(db, 'safety_sessions', confirmCloseId),
        { status: 'completed', isActive: false, checkedOutAt: nowIso, updatedAt: nowIso },
        { merge: true }
      );
      await setDoc(
        doc(db, 'trailSessions', confirmCloseId),
        { status: 'completed', isActive: false, checkedOutAt: nowIso, updatedAt: nowIso },
        { merge: true }
      ).catch(() => {});
      onSessionClosed(confirmCloseId);
      onToast('Session closed safely.');
      setConfirmCloseId(null);
    } finally {
      setClosingSession(false);
    }
  };

  const focusedOfflineGaps = useMemo(
    () =>
      detectOfflineGapWindows(
        focusedPings.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          timestamp: String(p.recordedAt || ''),
          recordedAt: p.recordedAtMs || timestampToMs(p.recordedAt),
        }))
      ),
    [focusedPings]
  );

  if (!focusedSession) {
    return (
      <div className="p-6 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] text-center space-y-3">
        <div className="text-sm font-bold text-white">No active hikers remaining on this trail.</div>
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Trail Monitor</span>
        </button>
      </div>
    );
  }

  const emergencyPhone = (focusedSession.emergencyContactPhone || '').replace(/[^\d+]/g, '');
  const focusedClassified = classifyTrailHikerStatus({
    status: focusedSession.status,
    isActive: focusedSession.isActive,
    inactivityState: focusedSession.inactivityState,
    isOnline: focusedSession.isOnline,
    gpsAccuracy: focusedSession.lastKnownLocation?.accuracy ?? null,
    lastPingAgeSec: focusedSession.lastPingAt
      ? Math.floor((nowMs - timestampToMs(focusedSession.lastPingAt)) / 1000)
      : null,
    alertFlags: focusedSession.alertFlags,
  });

  return (
    <div className="space-y-3.5">
      {/* Top Scoped Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1a3a31]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-xl bg-[#0e2620] hover:bg-[#174639] border border-emerald-400/50 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isBm ? 'Kembali' : 'Back'}</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                LIVE SAR COMMAND
              </span>
              {isOffline && (
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/20 border border-amber-400/40 text-amber-200 inline-flex items-center gap-1">
                  <WifiOff className="w-3 h-3" /> OFFLINE CACHED
                </span>
              )}
              <h2 className="text-sm sm:text-base font-black text-white truncate">{trailTitle}</h2>
            </div>
            <div className="text-[11px] font-mono text-emerald-100/60">
              {unifiedSessions.length} active hiker{unifiedSessions.length === 1 ? '' : 's'} on corridor
            </div>
          </div>
        </div>

        {/* Single Focus vs Side-by-Side Split Toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          {unifiedSessions.length > 1 && (
            <div className="inline-flex p-0.5 rounded-xl bg-[#0c1f1a] border border-[#1a3a31]">
              <button
                type="button"
                onClick={() => setCompareMode('focus')}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                  compareMode === 'focus'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-100/65 hover:text-white'
                }`}
              >
                Single Focus
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('split')}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  compareMode === 'split'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-100/65 hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Side-by-Side ({Math.min(4, unifiedSessions.length)})</span>
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() =>
              void exportLiveSarSnapshotPdf({
                session: focusedSession,
                pings: focusedPings,
                motionEvents: focusedEvents,
                dispatchNotes: visibleDispatchNotes,
              }).then(() => onToast('Live SAR Snapshot PDF exported.'))
            }
            className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const orig = sessions.find((s) => s.id === focusedSession.id);
              if (orig) {
                const ok = exportBreadcrumbsGpx({
                  ...orig,
                  breadcrumbs: focusedPings.map((p) => ({
                    lat: p.lat,
                    lng: p.lng,
                    altitude: p.altitude ?? 1450,
                    timestamp: String(p.recordedAt || ''),
                    time: formatShortTimeMy(p.recordedAt),
                  })),
                });
                onToast(ok ? 'GPX downloaded.' : 'No coordinates to export.');
              }
            }}
            className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] border border-[#1d4439] text-emerald-200 text-[11px] font-bold cursor-pointer"
          >
            GPX
          </button>
          <button
            type="button"
            onClick={() => {
              exportLiveSarSnapshotCsv({
                session: focusedSession,
                pings: focusedPings,
                motionEvents: focusedEvents,
                dispatchNotes: visibleDispatchNotes,
              });
              onToast('Live SAR Snapshot CSV exported.');
            }}
            className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] border border-[#1d4439] text-amber-200 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Multi-Hiker Side-by-Side Switcher Strip */}
      {unifiedSessions.length > 0 && (
        <div
          className={
            compareMode === 'split' && unifiedSessions.length > 1
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5'
              : 'flex gap-2 overflow-x-auto pb-1'
          }
        >
          {unifiedSessions.slice(0, compareMode === 'split' ? 4 : 12).map((sess, idx) => {
            const color = HIKER_COLORS[idx % HIKER_COLORS.length];
            const isSelected = sess.id === focusedSession.id;
            const unacked = unackedCountFor(sess.id);
            const st = classifyTrailHikerStatus({
              status: sess.status,
              isActive: sess.isActive,
              inactivityState: sess.inactivityState,
              isOnline: sess.isOnline,
              gpsAccuracy: sess.lastKnownLocation?.accuracy ?? null,
              lastPingAgeSec: sess.lastPingAt
                ? Math.floor((nowMs - timestampToMs(sess.lastPingAt)) / 1000)
                : null,
              alertFlags: sess.alertFlags,
            });
            const start = sess.startBeacon;
            const latest = sess.lastKnownLocation;
            const distFromStartKm =
              start && latest
                ? (calculateHaversineDistance(start.lat, start.lng, latest.lat, latest.lng) / 1000).toFixed(2)
                : '0.00';

            return (
              <button
                key={sess.id}
                type="button"
                onClick={() => setFocusedId(sess.id)}
                className={`p-3 rounded-2xl border text-left space-y-1.5 cursor-pointer transition-all ${
                  compareMode === 'split' ? 'w-full' : 'min-w-[220px] shrink-0'
                } ${
                  isSelected
                    ? 'bg-[#102923] border-emerald-400 shadow-lg'
                    : st.isCriticalRed
                    ? 'bg-rose-950/35 border-rose-500/60 hover:border-rose-400'
                    : 'bg-[#0c1f1a] border-[#1a3a31] hover:border-emerald-500/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: color }}
                    />
                    <span className="text-xs font-bold text-white truncate">{sess.hikerName}</span>
                  </span>
                  {unacked > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold shrink-0">
                      {unacked} !
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span
                    className="px-1.5 py-0.5 rounded font-bold uppercase"
                    style={{
                      backgroundColor: `${st.colorHex}26`,
                      color: st.colorHex,
                    }}
                  >
                    {st.labelEn}
                  </span>
                  <span className="text-emerald-100/65">
                    {getAgeLabel(timestampToMs(sess.lastPingAt), nowMs)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px] font-mono text-emerald-100/75 pt-0.5">
                  <span className="inline-flex items-center gap-0.5">
                    <Compass className="w-2.5 h-2.5 text-emerald-400" />
                    {distFromStartKm}km
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Battery className="w-2.5 h-2.5 text-amber-300" />
                    {sess.batteryPercent ?? '—'}%
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Signal className="w-2.5 h-2.5 text-sky-300" />
                    ±{sess.lastKnownLocation?.accuracy ?? '—'}m
                  </span>
                </div>
                {(sess.returnEta || sess.currentEta) && (
                  <div className="text-[10px] font-mono text-emerald-300/90 truncate">
                    {sess.returnEta ? 'Return ETA: ' : 'ETA: '}
                    {formatShortTimeMy(sess.returnEta || sess.currentEta)}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Full-Screen Live Map + Collapsible Movement & Notes Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className={feedCollapsed ? 'lg:col-span-12 space-y-3' : 'lg:col-span-7 space-y-3'}>
          <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
            <div className="px-3.5 py-2 bg-[#0e2620] border-b border-[#1a3a31] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                <span>Focused: {focusedSession.hikerName}</span>
                <span
                  className="px-1.5 py-0.5 rounded text-[9px] font-mono uppercase"
                  style={{
                    backgroundColor: `${focusedClassified.colorHex}26`,
                    color: focusedClassified.colorHex,
                  }}
                >
                  {focusedClassified.labelEn}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setFeedCollapsed((v) => !v)}
                className="h-7 px-2.5 rounded-lg bg-[#081713] border border-[#1d4439] text-emerald-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {feedCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                <span>{feedCollapsed ? 'Show Feed & Notes' : 'Expand Map'}</span>
              </button>
            </div>
            <div ref={mapContainerRef} className="w-full h-[360px] sm:h-[460px] bg-[#081713]" />
            {focusedOfflineGaps.length > 0 && (
              <div className="px-3.5 py-2 bg-rose-950/60 border-t border-rose-500/40 text-[11px] font-mono text-rose-200 flex items-center gap-2">
                <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>
                  {focusedOfflineGaps.length} offline signal gap window
                  {focusedOfflineGaps.length === 1 ? '' : 's'} detected — RED marker marks last known point before drop.
                </span>
              </div>
            )}
          </section>

          {/* SAR Quick Actions Bar */}
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <button
              type="button"
              onClick={() => void handleAcknowledge(null, focusedSession.startedAt)}
              className={`h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                focusedSession.lastCheckInAck?.acknowledged
                  ? 'bg-emerald-950 border border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
              }`}
            >
              {focusedSession.lastCheckInAck?.acknowledged ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>
                {focusedSession.lastCheckInAck?.acknowledged
                  ? `Check-In Acked (${formatResponseElapsed(
                      focusedSession.lastCheckInAck.responseTimeSeconds
                    )})`
                  : 'Acknowledge Check-In'}
              </span>
            </button>

            {emergencyPhone && (
              <>
                <a
                  href={`tel:${emergencyPhone}`}
                  className="h-9 px-3 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call ICE</span>
                </a>
                <a
                  href={`https://wa.me/${emergencyPhone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp ICE</span>
                </a>
              </>
            )}

            <button
              type="button"
              onClick={() => setConfirmCloseId(focusedSession.id)}
              className="h-9 px-3 rounded-xl bg-rose-950/75 hover:bg-rose-900 border border-rose-500/45 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>End / Close Session</span>
            </button>
          </div>
        </div>

        {/* Right Side Panel: Live Check-Ins & Movement Feed + SAR Team Dispatch Notes */}
        {!feedCollapsed && (
          <div className="lg:col-span-5 space-y-3.5">
            {/* Check-In Acknowledgment Banner */}
            <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black uppercase tracking-wider text-[10px] text-emerald-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" /> Check-In Acknowledgment
                </span>
                <span className="font-mono text-[10px] text-emerald-100/55">
                  {getAgeLabel(timestampToMs(focusedSession.lastPingAt), nowMs)}
                </span>
              </div>
              {focusedSession.lastCheckInAck?.acknowledged ? (
                <div className="text-[11px] font-mono text-emerald-200">
                  Acked by <strong>{focusedSession.lastCheckInAck.acknowledgedByName}</strong> at{' '}
                  {formatShortTimeMy(focusedSession.lastCheckInAck.acknowledgedAt)} (+
                  {formatResponseElapsed(focusedSession.lastCheckInAck.responseTimeSeconds)})
                </div>
              ) : (
                <div className="text-[11px] font-mono text-amber-200">
                  Pending operator acknowledgment — click &ldquo;Acknowledge Check-In&rdquo; to stamp response time.
                </div>
              )}
            </div>

            {/* Live Events & Movement Feed */}
            <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
              <div className="px-3.5 py-2.5 bg-[#0e2620] border-b border-[#1a3a31] flex items-center justify-between">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Live Check-Ins &amp; Alerts ({focusedEvents.length})</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-100/55">
                  {focusedPings.length} pings
                </span>
              </div>
              <div className="p-3 space-y-2 max-h-60 overflow-y-auto">
                {focusedEvents.length === 0 ? (
                  <div className="text-xs text-emerald-100/50 text-center py-3">
                    No motion alerts or inactivity prompts for this session yet.
                  </div>
                ) : (
                  focusedEvents.map((ev) => {
                    const isUnacked = !ev.ack?.acknowledged && ev.type !== 'resumed';
                    return (
                      <div
                        key={ev.id}
                        className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                          isUnacked
                            ? 'bg-rose-950/45 border-rose-500/60'
                            : 'bg-[#081713] border-[#1a3a31]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold uppercase text-white flex items-center gap-1">
                            {isUnacked && <AlertTriangle className="w-3 h-3 text-rose-400" />}
                            {ev.type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-100/55">
                            {formatShortTimeMy(ev.timestamp)}
                          </span>
                        </div>
                        {ev.note && <div className="text-emerald-100/80">{ev.note}</div>}
                        {ev.ack?.acknowledged ? (
                          <div className="text-[10px] font-mono text-emerald-300">
                            Acked by {ev.ack.acknowledgedByName || 'SAR'} ·{' '}
                            {formatShortTimeMy(ev.ack.acknowledgedAt)} (+
                            {formatResponseElapsed(ev.ack.responseTimeSeconds)})
                          </div>
                        ) : (
                          isUnacked && (
                            <button
                              type="button"
                              onClick={() => void handleAcknowledge(ev.id, ev.timestamp)}
                              className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[10px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>Acknowledge Alert</span>
                            </button>
                          )
                        )}
                      </div>
                    );
                  })
                )}

                {/* Recent GPS Pings preview */}
                {focusedPings.slice(-5).reverse().map((p) => (
                  <div
                    key={p.id}
                    className="p-2 rounded-lg bg-[#081713]/70 border border-[#163028] flex items-center justify-between gap-2 text-[10px] font-mono text-emerald-100/75"
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                      {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                    </span>
                    <span className="shrink-0">
                      ±{p.accuracy ?? '—'}m · {p.source} · {formatShortTimeMy(p.recordedAt)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* SAR Team Dispatch Notes Panel */}
            <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
              <div className="px-3.5 py-2.5 bg-[#0e2620] border-b border-[#1a3a31] flex items-center justify-between">
                <span className="text-xs font-black text-white flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span>SAR Team Dispatch Notes ({visibleDispatchNotes.length})</span>
                </span>
              </div>

              <form onSubmit={handleSubmitNote} className="p-3 border-b border-[#1a3a31] space-y-2">
                <div className="flex items-center gap-1.5">
                  {(['info', 'action', 'critical'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setNotePriority(p)}
                      className={`h-7 px-2.5 rounded-lg border text-[10px] font-mono font-bold uppercase cursor-pointer ${
                        notePriority === p
                          ? getPriorityStyle(p)
                          : 'bg-[#081713] border-[#1a3a31] text-emerald-100/55'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                  <label className="ml-auto inline-flex items-center gap-1 text-[10px] text-emerald-100/65 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shareNoteCorridor}
                      onChange={(e) => setShareNoteCorridor(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Share corridor</span>
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteMessage}
                    onChange={(e) => setNoteMessage(e.target.value)}
                    placeholder="Log team dispatch, radio check, weather, pickup..."
                    className="flex-1 h-9 px-3 rounded-xl bg-[#081713] border border-[#1d4439] text-xs text-white placeholder:text-emerald-100/35 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !noteMessage.trim()}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              <div className="p-3 space-y-2 max-h-56 overflow-y-auto">
                {visibleDispatchNotes.length === 0 ? (
                  <div className="text-xs text-emerald-100/50 text-center py-2">
                    No operational notes logged yet.
                  </div>
                ) : (
                  visibleDispatchNotes.map((n) => (
                    <div
                      key={n.id}
                      className="p-2.5 rounded-xl bg-[#081713] border border-[#1a3a31] text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold uppercase ${getPriorityStyle(
                              n.priority
                            )}`}
                          >
                            {n.priority}
                          </span>
                          <span className="font-bold text-white">{n.authorName}</span>
                          {n.queuedOffline && (
                            <span className="text-[9px] font-mono text-amber-300">QUEUED</span>
                          )}
                        </span>
                        <span className="text-[10px] font-mono text-emerald-100/50 inline-flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {formatShortTimeMy(n.createdAt)}
                        </span>
                      </div>
                      <div className="text-emerald-100/85 leading-snug">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* End / Close Session Confirmation Modal */}
      {confirmCloseId && (
        <div className="fixed inset-0 z-[295] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0b1f1a] border border-rose-500/50 p-5 space-y-3 shadow-2xl">
            <div className="text-sm font-black text-white">End / Close Active Session?</div>
            <p className="text-xs text-emerald-100/75 leading-relaxed">
              This marks <strong>{focusedSession.hikerName}</strong> as safely completed and archives the session. Use only after confirming safe exit.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmCloseId(null)}
                className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={closingSession}
                onClick={() => void handleEndSession()}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                {closingSession ? 'Closing...' : 'Confirm Safe Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
