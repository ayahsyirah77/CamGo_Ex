import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { collection, doc, limit, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryWarning,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Copy,
  ExternalLink,
  Footprints,
  Gauge,
  X,
  LocateFixed,
  MapPin,
  Mountain,
  Navigation,
  Pause,
  PhoneCall,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Timer,
  Users,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { CAMERON_TRAILS } from '../data/trailsData';
import {
  TrailBreadcrumbPoint,
  TrailSafetySession,
  StoredTrailIncident,
  getCachedActiveTrailSession,
  playStillnessWarningTone,
  subscribeTrailIncidents,
} from '../services/trailSafetyService';
import { classifyTrailHikerStatus } from '../services/trailTrackingStore';
import {
  TrailCoordWeather,
  buildTimelineEvents,
  computeTrackMetrics,
  fetchCoordWeather,
  formatDms,
  formatDurationCompact,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import { Language } from '../types';

interface EmergencyContactTrackerViewProps {
  sessionId: string;
  token?: string | null;
  language: Language;
  onExitTracker: () => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function getOrCreateTrackerSubscriberId(sessionId: string): string {
  const key = `camgo_tracker_sub_id_${sessionId}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const fresh = `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return `sub-${Date.now().toString(36)}`;
  }
}

function detectRestrictedInAppBrowser(): { isInApp: boolean; appName: string } {
  if (typeof navigator === 'undefined') return { isInApp: false, appName: '' };
  const ua = navigator.userAgent || '';
  if (/WhatsApp/i.test(ua)) return { isInApp: true, appName: 'WhatsApp' };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInApp: true, appName: 'Facebook' };
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram' };
  if (/\bLine\//i.test(ua)) return { isInApp: true, appName: 'LINE' };
  if (/MicroMessenger/i.test(ua)) return { isInApp: true, appName: 'WeChat' };
  if (/BytedanceWebview|TikTok/i.test(ua)) return { isInApp: true, appName: 'TikTok' };
  if (/Telegram/i.test(ua)) return { isInApp: true, appName: 'Telegram' };
  return { isInApp: false, appName: '' };
}

function formatLastSeenAgo(isoTime?: string, nowMs: number = Date.now()): string {
  if (!isoTime) return 'Waiting for GPS ping...';
  const parsed = new Date(isoTime).getTime();
  if (!Number.isFinite(parsed)) return 'Waiting for GPS ping...';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

function formatDurationHhMmSs(diffMs: number): string {
  const absSec = Math.max(0, Math.floor(Math.abs(diffMs) / 1000));
  const hrs = Math.floor(absSec / 3600);
  const mins = Math.floor((absSec % 3600) / 60);
  const secs = absSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${diffMs < 0 ? '+' : ''}${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function normalizeDialTel(phone?: string): string {
  if (!phone) return '';
  return phone.trim().replace(/[^+\d]/g, '');
}

export const EmergencyContactTrackerView: React.FC<EmergencyContactTrackerViewProps> = ({
  sessionId,
  token,
  language,
  onExitTracker,
}) => {
  const [session, setSession] = useState<TrailSafetySession | null>(() => {
    const local = getCachedActiveTrailSession();
    return local && local.id === sessionId ? local : null;
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoCenter, setAutoCenter] = useState(true);
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [alertsArmed, setAlertsArmed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem(`camgo_track_alerts_armed_${sessionId}`) === 'true';
    } catch {
      return false;
    }
  });
  const [pushSubscribed, setPushSubscribed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem(`camgo_track_sub_${sessionId}`) === 'true';
    } catch {
      return false;
    }
  });
  const [subscribingPush, setSubscribingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [alarmSilenced, setAlarmSilenced] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [incidents, setIncidents] = useState<StoredTrailIncident[]>([]);
  const [weather, setWeather] = useState<TrailCoordWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [signalToast, setSignalToast] = useState<string | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [shadowLastKnown, setShadowLastKnown] = useState<{
    lat: number;
    lng: number;
    altitude?: number | null;
    accuracy?: number | null;
    recordedAt?: string;
    lastPingAt?: string | null;
  } | null>(null);
  const [subcollectionPings, setSubcollectionPings] = useState<TrailBreadcrumbPoint[]>([]);

  const inAppBrowserInfo = useMemo(() => detectRestrictedInAppBrowser(), []);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const hasInitialCenteredRef = useRef(false);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const startMarkerRef = useRef<L.CircleMarker | null>(null);
  const endMarkerRef = useRef<L.CircleMarker | null>(null);
  const arrivalMarkerRef = useRef<L.Marker | null>(null);
  const checkoutBeaconMarkerRef = useRef<L.Marker | null>(null);
  const replayMarkerRef = useRef<L.CircleMarker | null>(null);
  const footprintLineRef = useRef<L.Polyline | null>(null);
  const footprintFlowLinesRef = useRef<L.Polyline[]>([]);
  const footprintGapLinesRef = useRef<L.Polyline[]>([]);
  const footprintDotsRef = useRef<L.Layer[]>([]);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const liveMarkerRef = useRef<L.Marker | null>(null);
  const lastAlertEventKeysRef = useRef<Set<string>>(new Set());
  const wasSignalPausedRef = useRef<boolean>(false);
  const lastSignalHealthLevelRef = useRef<string | null>(null);

  // Unlock body scroll on mount in case parent app opened from splash state
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }
  }, []);

  // Register Service Worker early on tracking page
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        swRegRef.current = reg;
        return navigator.serviceWorker.ready;
      })
      .then((readyReg) => {
        if (readyReg) swRegRef.current = readyReg;
      })
      .catch(() => {});
  }, []);

  const isCompletedCheck = Boolean(
    session &&
      (session.status === 'completed' ||
        (session.status as string) === 'safe' ||
        session.isActive === false ||
        Boolean(session.completedAt) ||
        Boolean(session.checkedOutAt))
  );

  // Live 1-second clock tick for Elapsed Trail Time, Countdown & Last Seen (halts when completed)
  useEffect(() => {
    if (isCompletedCheck) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [isCompletedCheck]);

  // Real-time Firestore listener on safety_sessions/{sessionId}
  useEffect(() => {
    if (!sessionId) {
      setErrorMsg('Missing trail session reference.');
      setLoading(false);
      return;
    }

    if (!db) {
      setLoading(false);
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'safety_sessions', sessionId),
      (snap) => {
        setLoading(false);
        if (!snap.exists()) {
          const cached = getCachedActiveTrailSession();
          if (cached && cached.id === sessionId) {
            setSession(cached);
          } else {
            setErrorMsg('Trail tracking session not found or has expired.');
          }
          return;
        }
        const data = { ...(snap.data() as TrailSafetySession), id: snap.id };
        if (
          token &&
          data.trackingToken &&
          data.trackingToken.toUpperCase() !== token.trim().toUpperCase()
        ) {
          setErrorMsg('Invalid tracking access token for this safety session.');
          return;
        }
        setErrorMsg(null);
        setSession(data);
      },
      (err) => {
        console.warn('[EmergencyContactTracker] Live stream notice:', err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [sessionId, token]);

  // Also subscribe to shadow trailSessions/{sessionId} and pings subcollection so live
  // intermediate fixes show immediately even when parent safety_sessions writes are throttled.
  useEffect(() => {
    if (!sessionId || !db) return;
    const unsubShadow = onSnapshot(
      doc(db, 'trailSessions', sessionId),
      (snap) => {
        if (!snap.exists()) return;
        const raw = snap.data() as {
          lastKnownLocation?: { lat: number; lng: number; altitude?: number | null; accuracy?: number | null; recordedAt?: string };
          lastPingAt?: string | null;
        };
        if (raw.lastKnownLocation && Number.isFinite(raw.lastKnownLocation.lat) && Number.isFinite(raw.lastKnownLocation.lng)) {
          setShadowLastKnown({ ...raw.lastKnownLocation, lastPingAt: raw.lastPingAt ?? null });
        } else if (raw.lastPingAt) {
          setShadowLastKnown((prev) => (prev ? { ...prev, lastPingAt: raw.lastPingAt ?? null } : prev));
        }
      },
      () => {
        // Non-fatal fallback to safety_sessions listener
      }
    );

    const unsubPings = onSnapshot(
      query(
        collection(db, 'trailSessions', sessionId, 'pings'),
        orderBy('recordedAtMs', 'asc'),
        limit(200)
      ),
      (snap) => {
        if (snap.empty) return;
        const mapped: TrailBreadcrumbPoint[] = [];
        snap.docs.forEach((d) => {
          const p = d.data() as {
            lat?: number;
            lng?: number;
            altitude?: number | null;
            accuracy?: number | null;
            recordedAt?: string;
          };
          if (typeof p.lat !== 'number' || typeof p.lng !== 'number' || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
            return;
          }
          const recIso = p.recordedAt || new Date().toISOString();
          mapped.push({
            lat: p.lat,
            lng: p.lng,
            altitude: typeof p.altitude === 'number' && Number.isFinite(p.altitude) ? p.altitude : 0,
            ...(typeof p.accuracy === 'number' && Number.isFinite(p.accuracy) ? { accuracy: p.accuracy } : {}),
            timestamp: recIso,
            time: new Date(recIso).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' }),
          });
        });
        if (mapped.length > 0) {
          setSubcollectionPings(mapped);
        }
      },
      () => {
        // Non-fatal fallback to safety_sessions breadcrumbs
      }
    );

    return () => {
      unsubShadow();
      unsubPings();
    };
  }, [sessionId]);

  // Listen for local storage updates if previewed on same device
  useEffect(() => {
    const onLocalUpdate = (e: Event) => {
      const detail = (e as CustomEvent<TrailSafetySession | null>).detail;
      if (detail && detail.id === sessionId) {
        setSession(detail);
      }
    };
    window.addEventListener('camgo-trail-session-updated', onLocalUpdate);
    return () => window.removeEventListener('camgo-trail-session-updated', onLocalUpdate);
  }, [sessionId]);

  // Subscribe to session incidents / rescue dispatched logs
  useEffect(() => {
    if (!sessionId) return;
    return subscribeTrailIncidents(sessionId, (list) => setIncidents(list));
  }, [sessionId]);

  const crumbs = useMemo(() => {
    const base = Array.isArray(session?.breadcrumbs) ? session.breadcrumbs : [];
    if (subcollectionPings.length === 0) return base;
    if (base.length === 0) return subcollectionPings;
    const byKey = new Map<string, typeof base[number]>();
    [...base, ...subcollectionPings].forEach((pt) => {
      const tsKey = pt.timestamp || `${pt.lat.toFixed(5)},${pt.lng.toFixed(5)}`;
      byKey.set(tsKey, pt);
    });
    return Array.from(byKey.values()).sort((a, b) => {
      const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return ta - tb;
    });
  }, [session?.breadcrumbs, subcollectionPings]);
  const latestCrumb = crumbs.length > 0 ? crumbs[crumbs.length - 1] : null;

  const shadowTsMs = shadowLastKnown?.recordedAt ? new Date(shadowLastKnown.recordedAt).getTime() : 0;
  const sessionTsMs = session?.lastUpdatedAt
    ? new Date(session.lastUpdatedAt).getTime()
    : session?.updatedAt
    ? new Date(session.updatedAt).getTime()
    : 0;
  const useShadowLoc = Boolean(shadowLastKnown && shadowTsMs >= sessionTsMs);

  const liveLat = useShadowLoc
    ? shadowLastKnown!.lat
    : session?.currentLocation?.lat ??
      session?.lastKnownLat ??
      latestCrumb?.lat ??
      4.475;
  const liveLng = useShadowLoc
    ? shadowLastKnown!.lng
    : session?.currentLocation?.lng ??
      session?.lastKnownLng ??
      latestCrumb?.lng ??
      101.38;
  const currentAltitudeM = Math.round(
    (useShadowLoc ? shadowLastKnown?.altitude : undefined) ??
      session?.currentLocation?.altitude ??
      session?.currentAltitude ??
      latestCrumb?.altitude ??
      1450
  );
  const batteryPercent =
    session?.currentLocation?.batteryLevel ??
    session?.telemetry?.batteryPercent ??
    null;
  const gpsAccuracy =
    (useShadowLoc ? shadowLastKnown?.accuracy : undefined) ??
    session?.currentLocation?.accuracy ??
    session?.telemetry?.gpsAccuracy ??
    latestCrumb?.accuracy ??
    null;
  const lastUpdateIso =
    (useShadowLoc ? shadowLastKnown?.recordedAt || shadowLastKnown?.lastPingAt : undefined) ||
    session?.lastUpdatedAt ||
    session?.updatedAt ||
    latestCrumb?.timestamp ||
    session?.startedAt;

  const lastUpdateMs = lastUpdateIso ? new Date(lastUpdateIso).getTime() : NaN;
  const staleSeconds = Number.isFinite(lastUpdateMs)
    ? Math.max(0, Math.floor((nowMs - lastUpdateMs) / 1000))
    : 0;

  const startedAtMs = session?.startedAt ? new Date(session.startedAt).getTime() : NaN;
  const elapsedMs = Number.isFinite(startedAtMs) ? Math.max(0, nowMs - startedAtMs) : 0;

  const expectedReturnMs = session?.expectedReturnAt
    ? new Date(session.expectedReturnAt).getTime()
    : NaN;
  const remainingMs = Number.isFinite(expectedReturnMs)
    ? expectedReturnMs - nowMs
    : 0;

  const isCompleted = Boolean(
    session &&
      (session.status === 'completed' ||
        (session.status as string) === 'safe' ||
        session.isActive === false ||
        Boolean(session.completedAt) ||
        Boolean(session.checkedOutAt))
  );
  const isSos = Boolean(session && !isCompleted && session.status === 'sos');
  const isPastExpectedReturn =
    Boolean(session) &&
    !isCompleted &&
    session?.status === 'active' &&
    session?.isActive === true &&
    !session?.completedAt &&
    Number.isFinite(expectedReturnMs) &&
    nowMs > expectedReturnMs;
  const isOverdue =
    Boolean(session) &&
    !isCompleted &&
    !isSos &&
    (session?.status === 'overdue' || isPastExpectedReturn);
  const isSignalPaused =
    Boolean(session) &&
    !isCompleted &&
    !isSos &&
    !isOverdue &&
    (session?.telemetry?.isOnline === false || staleSeconds >= 150);

  // When onSnapshot detects completion, immediately cancel active vibration & alarm states
  useEffect(() => {
    if (!isCompleted) return;
    setAlarmSilenced(true);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(0);
      }
    } catch {
      // ignore vibration reset errors
    }
  }, [isCompleted]);

  const completedTimeLabel = useMemo(() => {
    const rawCompleted = session?.completedAt ?? session?.checkedOutAt ?? session?.updatedAt;
    if (!rawCompleted) return '';
    try {
      let dateObj: Date | null = null;
      if (typeof rawCompleted === 'string' || typeof rawCompleted === 'number') {
        dateObj = new Date(rawCompleted);
      } else if (typeof rawCompleted === 'object') {
        const tsLike = rawCompleted as { toDate?: () => Date; seconds?: number };
        if (typeof tsLike.toDate === 'function') {
          dateObj = tsLike.toDate();
        } else if (typeof tsLike.seconds === 'number') {
          dateObj = new Date(tsLike.seconds * 1000);
        }
      }
      if (!dateObj || Number.isNaN(dateObj.getTime())) return '';
      return dateObj.toLocaleTimeString('en-MY', {
        timeZone: 'Asia/Kuala_Lumpur',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [session?.completedAt, session?.checkedOutAt, session?.updatedAt]);

  const isLowBatterySurvival =
    Boolean(session) &&
    !isCompleted &&
    Boolean(
      session?.lowBatteryAlert ||
        (batteryPercent !== null &&
          batteryPercent <= 15 &&
          session?.telemetry?.isCharging !== true)
    );

  const isEmergencyAlertActive = isSos || isOverdue;

  const movementStatusInfo = useMemo(() => {
    if (!session) {
      return { label: 'Connecting...', tone: 'text-stone-400' };
    }
    if (isCompleted) {
      return { label: 'Safely Exited Trail', tone: 'text-emerald-300' };
    }
    if (isSos) {
      if (session.alertReason === 'impact_detected') {
        return { label: 'Fall / Impact Detected', tone: 'text-rose-300' };
      }
      if (session.alertReason === 'inactivity_incapacitated') {
        return { label: 'Zero Motion / Unresponsive', tone: 'text-rose-300' };
      }
      return { label: 'Manual SOS Activated', tone: 'text-rose-300' };
    }
    if (session.inactivityAlert2Sent || isOverdue) {
      return { label: 'Critical Immobility / Overdue', tone: 'text-rose-300' };
    }
    if (session.inactivityAlert1Sent) {
      return { label: '15m+ Stillness Warning', tone: 'text-amber-300' };
    }
    if (isSignalPaused) {
      return { label: 'Offline Dead-Zone (Last Fix Saved)', tone: 'text-amber-300' };
    }
    return { label: 'Active Movement on Trail', tone: 'text-emerald-300' };
  }, [session, isCompleted, isSos, isOverdue, isSignalPaused]);

  const signalHealth = useMemo(
    () => (session ? getSignalHealthState(session, nowMs) : null),
    [session, nowMs]
  );

  const classifiedStatus = useMemo(
    () =>
      session
        ? classifyTrailHikerStatus({
            status: session.status,
            isActive: session.isActive,
            checkedOutAt: session.checkedOutAt,
            emergencyStatus: session.emergencyStatus,
            alertFlags: session.alertFlags,
            inactivityState: session.inactivityState,
            isOnline: session.telemetry?.isOnline,
            gpsAccuracy,
            lastPingAgeSec: staleSeconds,
            isAtDestination: session.isAtDestination,
            isReturning: session.isReturning,
          })
        : null,
    [session, gpsAccuracy, staleSeconds]
  );

  const trackMetrics = useMemo(
    () => (session ? computeTrackMetrics(session, nowMs) : null),
    [session, nowMs]
  );

  // Track replay interval (steps smoothly along recorded breadcrumbs)
  useEffect(() => {
    if (!isReplaying || crumbs.length < 2) return;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev + 1 >= crumbs.length) {
          setIsReplaying(false);
          return crumbs.length - 1;
        }
        return prev + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [isReplaying, crumbs.length]);

  // Render replay cursor marker on map when scrubbing or playing back
  useEffect(() => {
    const map = mapRef.current;
    if (!map || crumbs.length === 0 || (!isReplaying && replayIndex === 0)) {
      if (replayMarkerRef.current) {
        replayMarkerRef.current.remove();
        replayMarkerRef.current = null;
      }
      return;
    }
    const safeIdx = Math.min(Math.max(0, replayIndex), crumbs.length - 1);
    const pt = crumbs[safeIdx];
    if (!pt) return;
    if (!replayMarkerRef.current) {
      replayMarkerRef.current = L.circleMarker([pt.lat, pt.lng], {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#f59e0b',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      replayMarkerRef.current.setLatLng([pt.lat, pt.lng]);
    }
    if (isReplaying) {
      map.panTo([pt.lat, pt.lng], { animate: true, duration: 0.4 });
    }
  }, [isReplaying, replayIndex, crumbs]);

  const timelineEvents = useMemo(
    () => (session ? buildTimelineEvents(session, incidents) : []),
    [session, incidents]
  );

  const loadWeather = useCallback(
    async (force = false) => {
      if (!Number.isFinite(liveLat) || !Number.isFinite(liveLng)) return;
      setWeatherLoading(true);
      try {
        const w = await fetchCoordWeather(liveLat, liveLng, force);
        if (w) setWeather(w);
      } finally {
        setWeatherLoading(false);
      }
    },
    [liveLat, liveLng]
  );

  // Fetch cached coordinate weather & refresh every 12 minutes
  useEffect(() => {
    if (!session) return;
    void loadWeather(false);
    const id = window.setInterval(() => void loadWeather(false), 12 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [Boolean(session), Math.round(liveLat * 100), Math.round(liveLng * 100), loadWeather]);

  // Signal health transition toast & optional chime when alertsArmed
  useEffect(() => {
    if (!signalHealth || !session) return;
    const prev = lastSignalHealthLevelRef.current;
    lastSignalHealthLevelRef.current = signalHealth.level;

    if (prev && prev !== signalHealth.level) {
      if (signalHealth.level === 'weak') {
        const msg =
          language === 'bm'
            ? 'Isyarat laluan lemah/terputus-putus — kemas kini mungkin tiba secara berkala.'
            : 'Weak/intermittent trail signal — updates may arrive in bursts.';
        setSignalToast(msg);
        window.setTimeout(() => setSignalToast((cur) => (cur === msg ? null : cur)), 8000);
      } else if (signalHealth.level === 'live' && (prev === 'weak' || prev === 'lost')) {
        const msg =
          language === 'bm'
            ? 'Isyarat kembali aktif — lokasi langsung disambung semula.'
            : 'Signal restored — live location updates resumed.';
        setSignalToast(msg);
        if (alertsArmed) {
          playStillnessWarningTone(false);
        }
        window.setTimeout(() => setSignalToast((cur) => (cur === msg ? null : cur)), 6500);
      } else if (signalHealth.level === 'lost') {
        const msg =
          language === 'bm'
            ? 'Isyarat terputus / lewat! Memaparkan koordinat GPS terakhir diketahui.'
            : 'Signal lost / overdue! Showing exact last known GPS coordinates.';
        setSignalToast(msg);
        if (alertsArmed && !alarmSilenced) {
          playStillnessWarningTone(true);
        }
      }
    } else if (!prev && signalHealth.isRecentBurst) {
      const msg =
        language === 'bm'
          ? 'Isyarat laluan lemah/terputus-putus — kumpulan GPS luar talian baru disegerakkan.'
          : 'Weak/intermittent trail signal — buffered GPS updates just arrived.';
      setSignalToast(msg);
      window.setTimeout(() => setSignalToast((cur) => (cur === msg ? null : cur)), 8000);
    }
  }, [signalHealth?.level, signalHealth?.isRecentBurst, session, language, alertsArmed, alarmSilenced]);

  // Dynamic document.title flashing on SOS / Overdue Alert
  useEffect(() => {
    if (typeof document === 'undefined' || !session) return;
    const baseTitle = `CamGo Live Tracker — ${session.hikerName}`;
    if (!isEmergencyAlertActive) {
      document.title = baseTitle;
      return;
    }

    const alertHeadline = isSos
      ? `🚨 SOS ALERT - ${session.hikerName}`
      : `🚨 OVERDUE ALERT - ${session.hikerName}`;

    let showAlert = true;
    document.title = alertHeadline;
    const flashId = window.setInterval(() => {
      showAlert = !showAlert;
      document.title = showAlert ? alertHeadline : baseTitle;
    }, 900);

    return () => {
      window.clearInterval(flashId);
      document.title = 'CamGo | Cameron Highlands';
    };
  }, [isEmergencyAlertActive, isSos, session]);

  const dispatchSystemOrSwNotification = useCallback(
    async (title: string, body: string, tag: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const options: NotificationOptions & Record<string, any> = {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        renotify: true,
        requireInteraction: true,
        vibrate: [500, 200, 500],
        data: {
          url: `/?track=${encodeURIComponent(sessionId)}`,
          sessionId,
        },
      };

      try {
        const reg =
          swRegRef.current ||
          ('serviceWorker' in navigator ? await navigator.serviceWorker.ready.catch(() => null) : null);
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, options);
          return;
        }
      } catch {
        // Fallback to window.Notification
      }

      try {
        new Notification(title, options);
      } catch {
        // Blocked in restricted context
      }
    },
    [sessionId]
  );

  // One-tap Zero-Login Push & Audio Opt-In
  const handleEnablePushAndAudioAlerts = async () => {
    setSubscribingPush(true);
    setPushFeedback(null);

    // 1. Unlock browser AudioContext under direct user gesture
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        const ctx = new AudioContextClass();
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(740, now);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.005, now + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.16);
      }
    } catch {
      // Audio unavailable
    }

    try {
      setAlertsArmed(true);
      setAlarmSilenced(false);
      localStorage.setItem(`camgo_track_alerts_armed_${sessionId}`, 'true');
    } catch {
      // ignore storage
    }

    // 2. Request Notification permission & register Web Push subscription
    let perm: NotificationPermission | 'unsupported' = 'unsupported';
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        perm =
          Notification.permission === 'default'
            ? await Notification.requestPermission()
            : Notification.permission;
      } catch {
        perm = Notification.permission;
      }
      setNotificationPermission(perm);
    }

    if (perm === 'granted') {
      try {
        let reg = swRegRef.current;
        if (!reg && 'serviceWorker' in navigator) {
          reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
          await navigator.serviceWorker.ready;
          swRegRef.current = reg;
        }

        let subscriptionJson: PushSubscriptionJSON | null = null;
        if (reg && 'pushManager' in reg) {
          let existingSub = await reg.pushManager.getSubscription();
          if (!existingSub) {
            const keyRes = await fetch('/api/trails/vapid-public-key').catch(() => null);
            const keyData = keyRes && keyRes.ok ? await keyRes.json() : null;
            if (keyData?.publicKey) {
              existingSub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
              });
            }
          }
          if (existingSub) {
            subscriptionJson = existingSub.toJSON();
          }
        }

        const subscriberId = getOrCreateTrackerSubscriberId(sessionId);
        const subRecord = {
          subscriberId,
          sessionId,
          endpoint: subscriptionJson?.endpoint || `sw-client-${subscriberId}`,
          subscription: subscriptionJson || null,
          permission: perm,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          subscribedAt: new Date().toISOString(),
        };

        if (db) {
          await setDoc(
            doc(db, 'safety_sessions', sessionId, 'subscribers', subscriberId),
            subRecord,
            { merge: true }
          ).catch(() => {});
        }

        if (subscriptionJson) {
          await fetch('/api/trails/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId,
              subscriberId,
              subscription: subscriptionJson,
            }),
          }).catch(() => {});
        }

        setPushSubscribed(true);
        try {
          localStorage.setItem(`camgo_track_sub_${sessionId}`, 'true');
        } catch {
          // ignore
        }
        setPushFeedback('Live lock-screen SOS & Overdue push alerts active on this device.');

        await dispatchSystemOrSwNotification(
          'CamGo Live Tracker Armed',
          `You will receive instant SOS, Overdue, Signal-Recovery & Check-Out alerts for ${session?.hikerName || 'this hiker'}.`,
          `camgo-armed-${sessionId}`
        );
      } catch (err) {
        console.warn('[TrackerPush] Subscribe notice:', err);
        setPushFeedback('Browser siren & alert banner armed. Keep tab open for live updates.');
      }
    } else if (perm === 'denied') {
      setPushFeedback(
        'System notifications are blocked in browser settings. In-app flashing banner & siren are armed.'
      );
    } else {
      setPushFeedback(
        'Web Push unsupported in this in-app browser — open in Chrome or Safari for lock-screen push.'
      );
    }

    setSubscribingPush(false);
  };

  // Multi-Event Trigger Watcher: SOS, Overdue, Signal Regained, Safe Check-Out
  useEffect(() => {
    if (!session) return;

    const coordText = `${liveLat.toFixed(5)}, ${liveLng.toFixed(5)}`;
    const activeEventKey = isSos
      ? `sos:${session.sosTriggeredAt || 'active'}`
      : isOverdue
      ? `overdue:${session.overdueTriggeredAt || 'past'}`
      : isCompleted
      ? `completed:${session.checkedOutAt || 'done'}`
      : null;

    // 1. SOS or Overdue Transition -> Urgent Siren, Vibration [500,200,500], & Push Notification
    if (isEmergencyAlertActive && activeEventKey && !alarmSilenced) {
      if (!lastAlertEventKeysRef.current.has(activeEventKey)) {
        lastAlertEventKeysRef.current.add(activeEventKey);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([500, 200, 500, 200, 500]);
          }
        } catch {
          // ignore vibration error
        }
        if (alertsArmed) {
          playStillnessWarningTone(true);
        }

        const notifTitle = isSos
          ? `🚨 SOS EMERGENCY: ${session.hikerName}`
          : `⏰ OVERDUE CHECK-IN: ${session.hikerName}`;
        const notifBody = `${session.trailName} • Last known GPS: ${coordText} (${formatLastSeenAgo(lastUpdateIso)})`;
        void dispatchSystemOrSwNotification(notifTitle, notifBody, `camgo-${activeEventKey}-${session.id}`);
      }
    }

    // 2. Signal Regained After Offline Gap Transition -> System Push Notification
    if (
      session.lastSignalRegainedAt &&
      !lastAlertEventKeysRef.current.has(`regained:${session.lastSignalRegainedAt}`)
    ) {
      lastAlertEventKeysRef.current.add(`regained:${session.lastSignalRegainedAt}`);
      if (alertsArmed || pushSubscribed) {
        void dispatchSystemOrSwNotification(
          `📶 SIGNAL REGAINED: ${session.hikerName}`,
          `${session.trailName} • Offline GPS breadcrumbs synced. Exact location: ${coordText}.`,
          `camgo-regained-${session.id}`
        );
      }
    } else if (wasSignalPausedRef.current && !isSignalPaused && !isCompleted) {
      const recoveredKey = `regained-local:${lastUpdateIso || 'now'}`;
      if (!lastAlertEventKeysRef.current.has(recoveredKey)) {
        lastAlertEventKeysRef.current.add(recoveredKey);
        if (alertsArmed || pushSubscribed) {
          void dispatchSystemOrSwNotification(
            `📶 SIGNAL REGAINED: ${session.hikerName}`,
            `${session.trailName} • Updated location synced: ${coordText}.`,
            `camgo-regained-${session.id}`
          );
        }
      }
    }
    wasSignalPausedRef.current = isSignalPaused;

    // 3. Safe Check-Out Completed -> System Push Notification
    if (isCompleted && activeEventKey && !lastAlertEventKeysRef.current.has(activeEventKey)) {
      lastAlertEventKeysRef.current.add(activeEventKey);
      if (alertsArmed || pushSubscribed) {
        void dispatchSystemOrSwNotification(
          `✅ SAFE CHECK-OUT: ${session.hikerName}`,
          `${session.hikerName} has safely exited ${session.trailName}.`,
          `camgo-safe-${session.id}`
        );
      }
    }
  }, [
    session,
    isEmergencyAlertActive,
    isSos,
    isOverdue,
    isSignalPaused,
    isCompleted,
    alertsArmed,
    pushSubscribed,
    alarmSilenced,
    liveLat,
    liveLng,
    lastUpdateIso,
    dispatchSystemOrSwNotification,
  ]);

  // Repeating emergency chime & vibration every 18s while SOS/Overdue active & unmuted
  useEffect(() => {
    if (!alertsArmed || !isEmergencyAlertActive || alarmSilenced) return;
    const repeatId = window.setInterval(() => {
      playStillnessWarningTone(true);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([500, 200, 500]);
        }
      } catch {
        // ignore
      }
    }, 18000);
    return () => window.clearInterval(repeatId);
  }, [alertsArmed, isEmergencyAlertActive, alarmSilenced]);

  // Mount Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [liveLat, liveLng],
      zoom: 15,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap | CamGo Safety Tracker',
    }).addTo(map);

    mapRef.current = map;
    window.setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapRef.current = null;
      hasInitialCenteredRef.current = false;
      trailLineRef.current = null;
      startMarkerRef.current = null;
      endMarkerRef.current = null;
      footprintLineRef.current = null;
      footprintFlowLinesRef.current = [];
      footprintGapLinesRef.current = [];
      accuracyCircleRef.current = null;
      liveMarkerRef.current = null;
      footprintDotsRef.current = [];
    };
  }, [Boolean(session)]);

  // Update Leaflet Polyline, Trailhead, Numbered Waypoints, Accuracy Circle & Pulsing Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !session) return;

    const matchedTrail = CAMERON_TRAILS.find((t) => t.id === session.trailId);

    if (trailLineRef.current) {
      trailLineRef.current.remove();
      trailLineRef.current = null;
    }
    if (startMarkerRef.current) {
      startMarkerRef.current.remove();
      startMarkerRef.current = null;
    }
    if (endMarkerRef.current) {
      endMarkerRef.current.remove();
      endMarkerRef.current = null;
    }

    if (matchedTrail) {
      if ((matchedTrail.hasVerifiedGpx || matchedTrail.isAdminTest) && matchedTrail.coordinates.length > 1) {
        trailLineRef.current = L.polyline(matchedTrail.coordinates, {
          color: matchedTrail.color || '#10b981',
          weight: 4,
          opacity: 0.65,
        }).addTo(map);
      }

      if (matchedTrail.coordinates[0]) {
        startMarkerRef.current = L.circleMarker(matchedTrail.coordinates[0], {
          radius: 8,
          color: '#ffffff',
          weight: 2.5,
          fillColor: '#10b981',
          fillOpacity: 1,
        })
          .bindTooltip(`Trailhead Start: ${matchedTrail.trailheadName}`, { direction: 'bottom' })
          .addTo(map);
      }

      const endCoord =
        matchedTrail.peakCoordinates ||
        matchedTrail.coordinates[matchedTrail.coordinates.length - 1];
      if (endCoord) {
        endMarkerRef.current = L.circleMarker(endCoord, {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#f43f5e',
          fillOpacity: 1,
        })
          .bindTooltip(`Summit / End: ${matchedTrail.peakName || matchedTrail.name}`, { direction: 'top' })
          .addTo(map);
      }
    }

    footprintDotsRef.current.forEach((m) => m.remove());
    footprintDotsRef.current = [];
    footprintFlowLinesRef.current.forEach((l) => l.remove());
    footprintFlowLinesRef.current = [];
    footprintGapLinesRef.current.forEach((l) => l.remove());
    footprintGapLinesRef.current = [];
    if (footprintLineRef.current) {
      footprintLineRef.current.remove();
      footprintLineRef.current = null;
    }
    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }

    if (crumbs.length > 0 && trackMetrics) {
      const solidColor = isEmergencyAlertActive ? '#fb7185' : '#10b981';
      const flowColor = isEmergencyAlertActive ? '#fecdd3' : '#a7f3d0';
      trackMetrics.segments.forEach((seg) => {
        if (seg.points.length < 2) return;
        if (seg.isGap) {
          const gapLine = L.polyline(seg.points, {
            color: isEmergencyAlertActive ? '#f43f5e' : '#f59e0b',
            weight: 3.5,
            opacity: 0.9,
            dashArray: '8 8',
          })
            .bindTooltip(
              `Signal gap (${formatDurationCompact(seg.gapSeconds)})`,
              { sticky: true }
            )
            .addTo(map);
          footprintGapLinesRef.current.push(gapLine);
        } else {
          const baseLine = L.polyline(seg.points, {
            color: solidColor,
            weight: 4.5,
            opacity: 0.9,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          const flowLine = L.polyline(seg.points, {
            color: flowColor,
            weight: 2.5,
            opacity: 0.95,
            dashArray: '6 12',
            className: 'trail-breadcrumb-flow',
          }).addTo(map);
          footprintFlowLinesRef.current.push(baseLine, flowLine);
        }
      });

      crumbs.forEach((pt, idx) => {
        const isFirst = idx === 0;
        const waypointNum = idx + 1;
        const waypointTime =
          pt.time ||
          new Date(pt.timestamp).toLocaleTimeString('en-MY', {
            hour: '2-digit',
            minute: '2-digit',
          });

        const numberedIcon = L.divIcon({
          className: 'custom-numbered-waypoint',
          html: `<div style="min-width:18px;height:18px;padding:0 4px;border-radius:9999px;background:${
            isFirst ? '#10b981' : '#0284c7'
          };color:#ffffff;border:2px solid #ffffff;font-size:10px;font-weight:800;font-family:monospace;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${waypointNum}</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });

        const wpMarker = L.marker([pt.lat, pt.lng], { icon: numberedIcon })
          .bindTooltip(
            `${isFirst ? 'Trail Start' : `Waypoint #${waypointNum}`} • ${waypointTime} (${Math.round(
              pt.altitude || 1450
            )}m)`,
            { direction: 'top' }
          )
          .addTo(map);
        footprintDotsRef.current.push(wpMarker);
      });
    }

    if (typeof liveLat === 'number' && typeof liveLng === 'number') {
      const circleColor = classifiedStatus?.isCriticalRed
        ? '#dc2626'
        : isEmergencyAlertActive
        ? '#f43f5e'
        : isSignalPaused
        ? '#dc2626'
        : classifiedStatus?.colorHex || (isCompleted ? '#10b981' : '#38bdf8');

      const accuracyMeters =
        typeof gpsAccuracy === 'number' && Number.isFinite(gpsAccuracy)
          ? Math.max(8, Math.round(gpsAccuracy))
          : 25;

      accuracyCircleRef.current = L.circle([liveLat, liveLng], {
        radius: accuracyMeters,
        color: circleColor,
        weight: 1.5,
        opacity: 0.75,
        fillColor: circleColor,
        fillOpacity: 0.16,
      })
        .bindTooltip(`GPS Accuracy Radius: ±${accuracyMeters}m`, { direction: 'bottom' })
        .addTo(map);

      const beaconIcon = L.divIcon({
        className: 'custom-hiker-live-beacon',
        html: `<div style="position:relative;width:26px;height:26px;display:flex;align-items:center;justify-content:center;"><span style="position:absolute;inset:0;border-radius:50%;background:${circleColor};opacity:0.48;animation:ping 1.4s cubic-bezier(0,0,0.2,1) infinite;"></span><span style="width:16px;height:16px;background:${circleColor};border:3px solid #fff;border-radius:50%;box-shadow:0 0 14px ${circleColor};"></span></div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      if (!liveMarkerRef.current) {
        liveMarkerRef.current = L.marker([liveLat, liveLng], { icon: beaconIcon }).addTo(map);
      } else {
        liveMarkerRef.current.setLatLng([liveLat, liveLng]);
        liveMarkerRef.current.setIcon(beaconIcon);
      }

      if (!hasInitialCenteredRef.current) {
        hasInitialCenteredRef.current = true;
        map.setView([liveLat, liveLng], 15, { animate: false });
      } else if (autoCenter && !isReplaying) {
        map.panTo([liveLat, liveLng], { animate: true });
      }
    }

    // Persistent Destination Arrival Marker
    if (arrivalMarkerRef.current) {
      arrivalMarkerRef.current.remove();
      arrivalMarkerRef.current = null;
    }
    if (
      session.arrivalRecord &&
      Number.isFinite(session.arrivalRecord.lat) &&
      Number.isFinite(session.arrivalRecord.lng)
    ) {
      const arrIcon = L.divIcon({
        className: 'arrival-beacon-marker',
        html: '<div style="padding:2px 6px;border-radius:9999px;background:#0d9488;color:#fff;border:2px solid #fff;font-size:10px;font-weight:800;box-shadow:0 2px 10px rgba(0,0,0,0.45);white-space:nowrap;">🏁 Arrived</div>',
        iconSize: [72, 22],
        iconAnchor: [36, 11],
      });
      arrivalMarkerRef.current = L.marker(
        [session.arrivalRecord.lat, session.arrivalRecord.lng],
        { icon: arrIcon }
      )
        .bindTooltip(
          `Destination Arrived · ${new Date(session.arrivalRecord.arrivedAt).toLocaleTimeString('en-MY', {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          { direction: 'top' }
        )
        .addTo(map);
    }

    // Persistent Safe Checkout Beacon Marker
    if (checkoutBeaconMarkerRef.current) {
      checkoutBeaconMarkerRef.current.remove();
      checkoutBeaconMarkerRef.current = null;
    }
    if (
      session.checkoutBeacon &&
      Number.isFinite(session.checkoutBeacon.lat) &&
      Number.isFinite(session.checkoutBeacon.lng)
    ) {
      const cbIcon = L.divIcon({
        className: 'checkout-beacon-marker',
        html: '<div style="padding:2px 7px;border-radius:9999px;background:#059669;color:#fff;border:2px solid #fff;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(5,150,105,0.65);white-space:nowrap;">✓ Checkout Beacon</div>',
        iconSize: [112, 22],
        iconAnchor: [56, 11],
      });
      checkoutBeaconMarkerRef.current = L.marker(
        [session.checkoutBeacon.lat, session.checkoutBeacon.lng],
        { icon: cbIcon }
      )
        .bindTooltip(
          `Safe Checkout Beacon · ${new Date(session.checkoutBeacon.recordedAt).toLocaleTimeString('en-MY', {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          { direction: 'top' }
        )
        .addTo(map);
    }
  }, [
    session,
    crumbs,
    trackMetrics,
    liveLat,
    liveLng,
    gpsAccuracy,
    autoCenter,
    isEmergencyAlertActive,
    isSignalPaused,
    isCompleted,
    classifiedStatus,
    isReplaying,
  ]);

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fallback below
    }
    if (typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
    return false;
  };

  const handleCopyCoords = async () => {
    if (!session) return;
    const text = `${liveLat.toFixed(6)}, ${liveLng.toFixed(6)}`;
    if (await copyTextSafely(text)) {
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2200);
    }
  };

  const handleCopyTrackerUrl = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (url && (await copyTextSafely(url))) {
      setCopiedShareLink(true);
      window.setTimeout(() => setCopiedShareLink(false), 2200);
    }
  };

  const googleMapsUrl = session ? `https://www.google.com/maps?q=${liveLat},${liveLng}` : '#';
  const wazeUrl = session ? `https://waze.com/ul?ll=${liveLat},${liveLng}&navigate=yes` : '#';
  const dialHikerNumber = normalizeDialTel(session?.hikerPhone);

  const liveBannerConfig = (() => {
    if (!session || !signalHealth) {
      return {
        label: 'CONNECTING TO LIVE SESSION...',
        bannerClass: 'bg-stone-900 border-white/15 text-stone-200',
        pillClass: 'bg-stone-800 text-stone-300 border-white/10',
        dotClass: 'bg-stone-400',
      };
    }
    if (signalHealth.level === 'completed') {
      const timeSuffix = completedTimeLabel ? ` · ${completedTimeLabel}` : '';
      return {
        label: `${language === 'bm' ? signalHealth.labelBm : signalHealth.labelEn}${timeSuffix}`,
        bannerClass: 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100',
        pillClass: 'bg-emerald-600 text-white border-emerald-400',
        dotClass: 'bg-emerald-300',
      };
    }
    if (session?.status === 'resting') {
      const restLeftMin = session.restUntil
        ? Math.max(0, Math.ceil((new Date(session.restUntil).getTime() - nowMs) / 60_000))
        : 0;
      const reasonTxt = session.restReason ? ` — ${session.restReason}` : '';
      return {
        label: `${language === 'bm' ? 'BEREHAT' : 'RESTING'}${reasonTxt}${
          restLeftMin > 0 ? ` • ${restLeftMin} min ${language === 'bm' ? 'lagi' : 'remaining'}` : ''
        }`,
        bannerClass: 'bg-sky-950/95 border-teal-400/60 text-teal-100',
        pillClass: 'bg-teal-600/30 text-teal-200 border-teal-400/70',
        dotClass: 'bg-teal-300',
      };
    }
    if (signalHealth.level === 'lost') {
      return {
        label: language === 'bm' ? signalHealth.labelBm : signalHealth.labelEn,
        bannerClass:
          'bg-rose-950/95 border-rose-400 text-rose-50 shadow-[0_0_24px_rgba(244,63,94,0.45)]',
        pillClass: 'bg-rose-600 text-white border-rose-300 animate-pulse',
        dotClass: 'bg-rose-200 animate-ping',
      };
    }
    if (signalHealth.level === 'weak') {
      return {
        label: language === 'bm' ? signalHealth.labelBm : signalHealth.labelEn,
        bannerClass: 'bg-amber-950/95 border-amber-400/70 text-amber-100',
        pillClass: 'bg-amber-500/25 text-amber-200 border-amber-400/60',
        dotClass: 'bg-amber-400 animate-pulse',
      };
    }
    return {
      label: language === 'bm' ? signalHealth.labelBm : signalHealth.labelEn,
      bannerClass: 'bg-emerald-950/90 border-emerald-500/45 text-emerald-100',
      pillClass: 'bg-emerald-600/25 text-emerald-200 border-emerald-400/50',
      dotClass: 'bg-emerald-400 animate-pulse',
    };
  })();

  return (
    <div className="tracker-scroll-shell bg-stone-950 text-stone-100 flex flex-col">
      {/* 1. Sticky Header + High-Contrast Live Status Banner */}
      <header className="sticky top-0 z-30 bg-[#08130f]/95 backdrop-blur-md border-b border-white/10">
        <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                isEmergencyAlertActive
                  ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                  : isSignalPaused
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
              }`}
            >
              {isEmergencyAlertActive ? (
                <Siren className="w-5 h-5" />
              ) : (
                <Footprints className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                CamGo Emergency Contact Live Watch
              </div>
              <h1 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {session ? `${session.hikerName} — ${session.trailName}` : 'CamGo Trail Monitor'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitTracker}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sticky High-Contrast Live Status Banner with Elapsed Trail Time & Last Seen */}
        {session && (
          <div
            className={`px-3 sm:px-5 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${liveBannerConfig.bannerClass}`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-black border ${liveBannerConfig.pillClass}`}
              >
                {liveBannerConfig.label}
              </span>
              {isEmergencyAlertActive && (
                <span className="text-[11px] font-bold text-rose-200">
                  {session.emergencyStatus === 'AUTO_FALL'
                    ? language === 'bm'
                      ? 'Jatuh automatik dikesan'
                      : 'Automatic fall detected'
                    : session.emergencyStatus === 'AUTO_IMMOBILIZED'
                    ? language === 'bm'
                      ? 'Tiada pergerakan dikesan'
                      : 'No movement detected'
                    : isSos
                    ? 'Immediate check required'
                    : 'Expected return time passed'}
                  {session.emergencyTriggeredAt
                    ? ` · ${new Date(session.emergencyTriggeredAt).toLocaleTimeString('en-MY', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </span>
              )}
              {!isCompleted &&
                ((batteryPercent !== null && batteryPercent <= 20) || session.survivalMode) && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black border ${
                      batteryPercent !== null && batteryPercent <= 10
                        ? 'bg-red-600 text-white border-red-300 animate-pulse'
                        : 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                    }`}
                  >
                    {batteryPercent !== null && batteryPercent <= 10
                      ? language === 'bm'
                        ? `BATERI KRITIKAL (${batteryPercent}%) — LOKASI TERAKHIR`
                        : `CRITICAL BATTERY (≤10%) — LAST KNOWN LOCATION`
                      : language === 'bm'
                      ? `BATERI RENDAH — MOD SURVIVAL (3 min)`
                      : `LOW BATTERY — SURVIVAL MODE (3 min updates)`}
                  </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums">
              <span className="flex items-center gap-1">
                <Timer className="w-3.5 h-3.5 opacity-80" />
                <span>Elapsed:</span>
                <strong className="text-white">{formatDurationHhMmSs(elapsedMs)}</strong>
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 opacity-80" />
                <span>Last Seen:</span>
                <strong className="text-white">{formatLastSeenAgo(lastUpdateIso, nowMs)}</strong>
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Signal Change Toast */}
      {signalToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[120] max-w-[92vw] px-4 py-2.5 rounded-2xl bg-amber-950/95 border border-amber-400/60 text-amber-100 text-xs font-semibold shadow-2xl flex items-center gap-2 backdrop-blur-md">
          <Radio className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
          <span>{signalToast}</span>
          <button
            type="button"
            onClick={() => setSignalToast(null)}
            className="ml-1 text-amber-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Full-Screen Standalone Body: Mobile = Map (68dvh) stacked above telemetry; Desktop = Full-height Split View */}
      {loading && !session ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="p-8 rounded-3xl bg-stone-900 border border-white/10 text-center space-y-3 max-w-sm w-full">
            <Compass className="w-8 h-8 text-emerald-400 mx-auto animate-spin" />
            <p className="text-sm font-bold text-stone-200">
              {language === 'bm'
                ? 'Menyambung ke telemetri pendaki...'
                : 'Connecting to live hiker trail telemetry...'}
            </p>
          </div>
        </main>
      ) : errorMsg && !session ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="p-6 rounded-3xl bg-rose-950/50 border border-rose-500/40 text-center space-y-3 max-w-md w-full">
            <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
            <h2 className="text-base font-black text-white">
              {language === 'bm' ? 'Notis Jejak Pendakian' : 'Trail Tracking Notice'}
            </h2>
            <p className="text-xs text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={onExitTracker}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs cursor-pointer"
            >
              {language === 'bm' ? 'Kembali ke Utama' : 'Return to CamGo Home'}
            </button>
          </div>
        </main>
      ) : session ? (
        <div className="flex-1 flex flex-col lg:flex-row lg:h-[calc(100dvh-106px)] lg:overflow-hidden min-h-0">
          {/* LEFT / TOP: Full-Bleed Interactive Live Breadcrumb Map */}
          <div className="relative w-full h-[68dvh] min-h-[380px] lg:h-full lg:flex-1 bg-stone-900 shrink-0 lg:shrink">
            <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-10" />

            {/* Floating GPS & Signal Overlay Chip */}
            <div className="absolute top-3 left-3 z-20 px-3 py-2 rounded-2xl bg-[#08130f]/92 backdrop-blur-md border border-white/15 text-[11px] font-mono space-y-1 shadow-xl max-w-[calc(100%-120px)]">
              <div
                className={`font-bold flex items-center gap-1.5 ${
                  signalHealth?.level === 'lost'
                    ? 'text-rose-300'
                    : signalHealth?.level === 'weak'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${liveBannerConfig.dotClass}`} />
                <span className="truncate">
                  {signalHealth?.level === 'lost'
                    ? language === 'bm'
                      ? 'Lokasi Terakhir Diketahui'
                      : 'Last Known GPS'
                    : signalHealth?.level === 'weak'
                    ? language === 'bm'
                      ? 'Isyarat Lemah / Berkala'
                      : 'Weak / Intermittent GPS'
                    : `Live GPS${gpsAccuracy != null ? ` (±${Math.round(gpsAccuracy)}m)` : ''}`}
                </span>
              </div>
              <div className="flex items-center gap-2 text-white tabular-nums flex-wrap">
                <span>
                  {liveLat.toFixed(6)}, {liveLng.toFixed(6)}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCoords}
                  className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-white/10 text-[10px] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCoords ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCoords ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="text-[10px] text-stone-400 tabular-nums">
                {formatDms(liveLat, liveLng)}
              </div>
            </div>

            {/* Floating Auto-Follow & Legend Controls */}
            <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
              <button
                type="button"
                onClick={() => setAutoCenter((v) => !v)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border backdrop-blur-md shadow-lg cursor-pointer ${
                  autoCenter
                    ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                    : 'bg-stone-950/85 border-white/15 text-stone-300'
                }`}
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>{autoCenter ? 'Auto-Follow' : 'Follow'}</span>
              </button>
              <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#08130f]/85 backdrop-blur-md border border-white/10 text-[10px] font-mono text-stone-300">
                <span className="flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-emerald-400 inline-block" /> Track
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block" /> Gap
                </span>
              </div>
            </div>

            {/* Bottom-Left Compact Weather Pill on Map */}
            {weather && (
              <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#08130f]/92 backdrop-blur-md border border-white/15 text-[11px] text-stone-100 shadow-xl">
                <CloudRain className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="font-mono font-bold">{weather.tempC}°C</span>
                <span className="text-stone-400 hidden sm:inline">·</span>
                <span className="hidden sm:flex items-center gap-1 font-mono text-stone-200">
                  <Wind className="w-3.5 h-3.5 text-emerald-300" />
                  {weather.windSpeedKmh} km/h {weather.windCardinal}
                </span>
                {weather.hasHazardWarning && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[9px] font-mono font-black uppercase">
                    {weather.hasThunderstormWarning
                      ? 'Storm'
                      : weather.hasHeavyRainWarning
                      ? 'Heavy Rain'
                      : 'High Wind'}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* RIGHT / BOTTOM: Dedicated Scrollable Telemetry & Timeline Panel */}
          <aside className="w-full lg:w-[430px] xl:w-[460px] lg:h-full lg:overflow-y-auto bg-[#07110d] border-t lg:border-t-0 lg:border-l border-white/10 p-3.5 sm:p-4 space-y-3.5 pb-10">
            {/* In-App Browser Notice */}
            {inAppBrowserInfo.isInApp && (
              <div className="p-3 rounded-2xl bg-sky-950/80 border border-sky-400/50 text-sky-100 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sky-200 truncate">
                    {inAppBrowserInfo.appName} Browser
                  </div>
                  <p className="text-[11px] text-sky-100/90 leading-snug">
                    Open in Chrome/Safari for lock-screen alerts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyTrackerUrl}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  {copiedShareLink ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}

            {/* Signal Lost / Overdue Urgent Actions Card */}
            {signalHealth?.level === 'lost' && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl border-2 border-rose-400 bg-rose-950/90 text-rose-50 space-y-2.5 shadow-[0_0_24px_rgba(244,63,94,0.35)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <ShieldAlert className="w-5 h-5 text-rose-300 shrink-0 mt-0.5 animate-pulse" />
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-black uppercase tracking-wide">
                        {language === 'bm' ? signalHealth.labelBm : signalHealth.labelEn}
                      </div>
                      <p className="text-[11px] text-rose-100/95 leading-snug">
                        {language === 'bm'
                          ? `Tiada kemas kini sejak ${signalHealth.ageTextBm}. GPS terakhir: ${liveLat.toFixed(6)}, ${liveLng.toFixed(6)}`
                          : `Last ping ${signalHealth.ageTextEn}. Exact Last Known GPS: ${liveLat.toFixed(6)}, ${liveLng.toFixed(6)}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAlarmSilenced((s) => !s)}
                    className="p-2 rounded-xl bg-rose-900 border border-rose-400/50 text-white cursor-pointer shrink-0"
                    title={alarmSilenced ? 'Unmute Siren' : 'Mute Siren'}
                  >
                    {alarmSilenced ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 animate-bounce" />}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCoords}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-rose-900/90 hover:bg-rose-800 border border-rose-400/50 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedCoords ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCoords ? 'Copied!' : 'Copy GPS'}</span>
                  </button>
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white text-stone-950 text-[11px] font-black flex items-center justify-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-rose-600" />
                    <span>Open Maps</span>
                  </a>
                </div>
              </div>
            )}

            {/* Weak Signal Notice */}
            {signalHealth?.level === 'weak' && (
              <div className="p-3 rounded-2xl bg-amber-950/75 border border-amber-400/60 text-amber-100 flex items-start gap-2.5 text-xs">
                <Radio className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 animate-pulse" />
                <p className="leading-snug text-[11px]">
                  {language === 'bm'
                    ? 'Isyarat laluan lemah/terputus-putus — kemas kini mungkin tiba secara berkala.'
                    : 'Weak/intermittent trail signal — updates may arrive in bursts.'}
                  {signalHealth.isRecentBurst && (
                    <span className="block text-amber-300 font-semibold mt-0.5">
                      {language === 'bm'
                        ? 'Kumpulan titik GPS luar talian baru diterima.'
                        : 'Buffered offline GPS points recently synced.'}
                    </span>
                  )}
                </p>
              </div>
            )}

            {/* Safe Checkout & Destination Arrival Summary Card */}
            {(isCompleted || session.arrivalRecord || session.checkoutBeacon) && (
              <div className="p-3 rounded-2xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-100 space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span className="font-bold">
                    {isCompleted
                      ? `${session.hikerName} ${language === 'bm' ? 'telah keluar dengan selamat' : 'checked out safely'}${completedTimeLabel ? ` (${completedTimeLabel})` : ''}.`
                      : `${language === 'bm' ? 'Rekod ketibaan destinasi direkodkan' : 'Destination arrival logged'}.`}
                  </span>
                </div>
                {session.arrivalRecord && (
                  <div className="text-[11px] font-mono text-teal-200/95 bg-teal-950/50 rounded-xl px-2.5 py-1.5 border border-teal-500/30">
                    Arrival: {new Date(session.arrivalRecord.arrivedAt).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                    {session.arrivalRecord.outboundPingCount} pts · {(session.arrivalRecord.outboundDistanceMeters / 1000).toFixed(2)} km
                  </div>
                )}
                {session.checkoutBeacon && (
                  <div className="text-[11px] font-mono text-emerald-200/95 bg-emerald-950/50 rounded-xl px-2.5 py-1.5 border border-emerald-500/30">
                    Checkout Beacon: {session.checkoutBeacon.lat.toFixed(5)}, {session.checkoutBeacon.lng.toFixed(5)}
                    {session.checkoutBeacon.accuracy ? ` (±${Math.round(session.checkoutBeacon.accuracy)}m)` : ''}
                  </div>
                )}
              </div>
            )}

            {/* Track Replay Scrubber (visible whenever >= 2 breadcrumbs recorded) */}
            {crumbs.length >= 2 && (
              <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-amber-300 font-bold uppercase tracking-wider">
                    {language === 'bm' ? 'Main Semula Laluan' : 'Track Replay'}
                  </span>
                  <span className="text-stone-300 tabular-nums">
                    {Math.min(replayIndex + 1, crumbs.length)} / {crumbs.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isReplaying && replayIndex >= crumbs.length - 1) {
                        setReplayIndex(0);
                      }
                      setIsReplaying((v) => !v);
                    }}
                    className="h-9 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {isReplaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isReplaying ? 'Pause' : 'Replay'}</span>
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, crumbs.length - 1)}
                    value={Math.min(replayIndex, Math.max(0, crumbs.length - 1))}
                    onChange={(e) => {
                      setIsReplaying(false);
                      setReplayIndex(Number(e.target.value));
                    }}
                    className="flex-1 accent-amber-400"
                    aria-label="Replay breadcrumb position"
                  />
                </div>
              </div>
            )}

            {/* Alert Toggle: "Alert me when signal returns or changes" */}
            {!isCompleted && (
              <button
                type="button"
                onClick={handleEnablePushAndAudioAlerts}
                disabled={subscribingPush}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-xs font-bold transition-colors cursor-pointer ${
                  alertsArmed
                    ? 'bg-emerald-950/60 border-emerald-400/50 text-emerald-200'
                    : 'bg-stone-900 border-white/15 text-stone-200 hover:border-amber-400/50'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {alertsArmed ? (
                    <Bell className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span className="truncate">
                    {subscribingPush
                      ? 'Enabling...'
                      : language === 'bm'
                      ? 'Maklumkan bila isyarat kembali / berubah'
                      : 'Alert me when signal returns or changes'}
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase shrink-0 ${
                    alertsArmed ? 'bg-emerald-500/25 text-emerald-200' : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {alertsArmed ? 'ON' : 'OFF'}
                </span>
              </button>
            )}
            {pushFeedback && (
              <div className="text-[10px] text-emerald-300/90 font-mono px-1 -mt-2">
                {pushFeedback}
              </div>
            )}

            {/* Emergency Action Quick Grid */}
            <div className="grid grid-cols-3 gap-2">
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-2 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center justify-center gap-1"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span>Maps</span>
              </a>
              <a
                href={wazeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-2 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Waze</span>
              </a>
              <a
                href="tel:999"
                className="min-h-[42px] px-2 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] flex items-center justify-center gap-1"
              >
                <Siren className="w-3.5 h-3.5 shrink-0" />
                <span>999</span>
              </a>
              <a
                href={dialHikerNumber ? `tel:${dialHikerNumber}` : undefined}
                aria-disabled={!dialHikerNumber}
                className={`min-h-[40px] px-2 py-1.5 rounded-xl font-bold text-[11px] flex items-center justify-center gap-1 ${
                  dialHikerNumber
                    ? 'bg-stone-100 hover:bg-white text-stone-950'
                    : 'bg-stone-900 border border-white/10 text-stone-500 pointer-events-none'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Call</span>
              </a>
              <a
                href="tel:+6054911444"
                className="min-h-[40px] px-2 py-1.5 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-500/40 text-rose-200 font-bold text-[11px] flex items-center justify-center gap-1"
              >
                <PhoneCall className="w-3 h-3 shrink-0" />
                <span>Bomba</span>
              </a>
              <a
                href="tel:+6054911222"
                className="min-h-[40px] px-2 py-1.5 rounded-xl bg-sky-950/90 hover:bg-sky-900 border border-sky-500/40 text-sky-200 font-bold text-[11px] flex items-center justify-center gap-1"
              >
                <PhoneCall className="w-3 h-3 shrink-0" />
                <span>PDRM</span>
              </a>
            </div>

            {/* Hiker Profile & ETA Card */}
            <section className="rounded-2xl bg-stone-900/90 border border-white/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  <Users className="w-3.5 h-3.5" />
                  <span>{language === 'bm' ? 'Profil Pendaki' : 'Hiker Profile'}</span>
                </div>
                <span className={`text-[10px] font-mono font-bold ${movementStatusInfo.tone}`}>
                  {movementStatusInfo.label}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-black text-white truncate">
                    {session.hikerName} · Pax {session.groupSize || 1}
                  </div>
                  <div className="text-xs font-semibold text-emerald-300 truncate">
                    {session.trailName}
                  </div>
                </div>
                <div className="text-right font-mono text-[11px] shrink-0">
                  <div className="text-stone-400 text-[10px]">
                    {session.returnEta ? 'Return ETA' : 'ETA'}
                  </div>
                  <div className="text-white font-bold">
                    {session.returnEta
                      ? new Date(session.returnEta).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : session.currentEta
                      ? new Date(session.currentEta).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : Number.isFinite(expectedReturnMs)
                      ? new Date(expectedReturnMs).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '--:--'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-mono text-stone-300 tabular-nums">
                <span>
                  Start:{' '}
                  {Number.isFinite(startedAtMs)
                    ? new Date(startedAtMs).toLocaleTimeString('en-MY', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '--:--'}
                </span>
                <span>Elapsed: {formatDurationHhMmSs(elapsedMs)}</span>
                <span className={isPastExpectedReturn ? 'text-rose-300 font-bold' : 'text-emerald-300'}>
                  {isCompleted ? 'SAFE' : formatDurationHhMmSs(remainingMs)}
                </span>
              </div>
            </section>

            {/* Live Metrics Grid */}
            <section className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Mountain className="w-3.5 h-3.5 text-amber-400" />
                  <span>{language === 'bm' ? 'Ketinggian' : 'Elevation'}</span>
                </div>
                <div className="text-sm font-black text-amber-300 font-mono">
                  {currentAltitudeM}m ASL
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  +{trackMetrics?.elevationGainM ?? 0}m gain
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{language === 'bm' ? 'Jarak' : 'Distance'}</span>
                </div>
                <div className="text-sm font-black text-white font-mono">
                  {(trackMetrics?.totalDistanceKm ?? 0).toFixed(2)} km
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  {crumbs.length} GPS pts
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5 text-sky-400" />
                  <span>{language === 'bm' ? 'Kelajuan / Rentak' : 'Speed / Pace'}</span>
                </div>
                <div className="text-sm font-black text-sky-300 font-mono">
                  {trackMetrics?.avgSpeedKmh != null ? `${trackMetrics.avgSpeedKmh} km/h` : '—'}
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  {trackMetrics?.avgPaceMinPerKm != null
                    ? `${trackMetrics.avgPaceMinPerKm} min/km`
                    : 'Stationary'}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-0.5">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{language === 'bm' ? 'Arah & Ketepatan' : 'Heading & Acc.'}</span>
                </div>
                <div className="text-sm font-black text-white font-mono">
                  {trackMetrics?.headingDeg != null
                    ? `${trackMetrics.headingDeg}° ${trackMetrics.headingCardinal}`
                    : '—'}
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  {gpsAccuracy != null ? `GPS ±${Math.round(gpsAccuracy)}m` : 'GPS Watch'}
                </div>
              </div>

              <div
                className={`col-span-2 p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                  batteryPercent != null && batteryPercent < 20
                    ? 'bg-rose-950/60 border-rose-500/50'
                    : 'bg-stone-900/90 border-white/10'
                }`}
              >
                <div className="flex items-center gap-2">
                  {session.telemetry?.isCharging ? (
                    <BatteryCharging className="w-4 h-4 text-emerald-400" />
                  ) : batteryPercent != null && batteryPercent < 20 ? (
                    <BatteryWarning className="w-4 h-4 text-rose-400 animate-pulse" />
                  ) : (
                    <Battery className="w-4 h-4 text-emerald-400" />
                  )}
                  <div>
                    <div className="text-[10px] font-mono uppercase text-stone-400">
                      {language === 'bm' ? 'Bateri & Rangkaian' : 'Battery & Signal'}
                    </div>
                    <div
                      className={`text-sm font-black font-mono ${
                        batteryPercent != null && batteryPercent < 20
                          ? 'text-rose-300'
                          : 'text-white'
                      }`}
                    >
                      {batteryPercent != null ? `${batteryPercent}%` : 'Unavailable'}
                      {session.telemetry?.isCharging ? ' (Charging)' : ''}
                      {batteryPercent != null && batteryPercent < 20 ? ' · LOW!' : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-stone-300 text-right">
                  {session.telemetry?.signalLabel || 'Trail Telemetry'}
                </span>
              </div>
            </section>

            {/* Live Weather & Wind Card (Open-Meteo 12-min cache) */}
            <section className="rounded-2xl bg-stone-900/90 border border-white/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-sky-300">
                  <CloudRain className="w-3.5 h-3.5" />
                  <span>{language === 'bm' ? 'Cuaca & Angin Lokasi' : 'Trail Weather & Wind'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadWeather(true)}
                  disabled={weatherLoading}
                  className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                  title="Refresh weather"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {weather ? (
                <>
                  {weather.hasHazardWarning && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {weather.hasThunderstormWarning
                          ? 'Thunderstorm warning at trail coordinates'
                          : weather.hasHeavyRainWarning
                          ? `Heavy rain alert (${weather.precipitationMmH} mm/h)`
                          : `High wind gusts (${weather.windGustsKmh} km/h)`}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2 text-center font-mono">
                    <div className="p-2 rounded-xl bg-stone-950/70 border border-white/5">
                      <div className="text-[10px] text-stone-400">Temp</div>
                      <div className="text-sm font-black text-white">{weather.tempC}°C</div>
                      <div className="text-[9px] text-stone-400">Feels {weather.feelsLikeC}°</div>
                    </div>
                    <div className="p-2 rounded-xl bg-stone-950/70 border border-white/5">
                      <div className="text-[10px] text-stone-400">Wind</div>
                      <div className="text-sm font-black text-emerald-300">
                        {weather.windSpeedKmh}
                      </div>
                      <div className="text-[9px] text-stone-400">
                        km/h {weather.windCardinal} · G{weather.windGustsKmh}
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-stone-950/70 border border-white/5">
                      <div className="text-[10px] text-stone-400">Rain</div>
                      <div className="text-sm font-black text-sky-300">
                        {weather.rainProbabilityPct}%
                      </div>
                      <div className="text-[9px] text-stone-400">
                        {weather.precipitationMmH} mm/h
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-stone-400">
                    <span>{language === 'bm' ? weather.conditionBm : weather.conditionEn}</span>
                    <span>
                      Updated{' '}
                      {new Date(weather.fetchedAt).toLocaleTimeString('en-MY', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-xs text-stone-400 font-mono">
                  {weatherLoading ? 'Loading Open-Meteo weather...' : 'Weather unavailable offline'}
                </div>
              )}
            </section>

            {/* Collapsible Vertical Event Timeline Log */}
            <section className="rounded-2xl bg-stone-900/90 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setTimelineOpen((v) => !v)}
                className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/5"
              >
                <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  <Activity className="w-3.5 h-3.5" />
                  <span>
                    {language === 'bm' ? 'Log Garis Masa' : 'Event Timeline'} ({timelineEvents.length})
                  </span>
                </span>
                {timelineOpen ? (
                  <ChevronUp className="w-4 h-4 text-stone-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-stone-400" />
                )}
              </button>
              {timelineOpen && (
                <div className="px-3.5 pb-3.5 max-h-72 overflow-y-auto space-y-2.5 border-t border-white/5 pt-3">
                  {timelineEvents.length === 0 ? (
                    <div className="text-xs text-stone-400 text-center py-2">
                      Awaiting trail events...
                    </div>
                  ) : (
                    timelineEvents.map((ev) => {
                      const dotColor =
                        ev.tone === 'rose'
                          ? 'bg-rose-400'
                          : ev.tone === 'amber'
                          ? 'bg-amber-400'
                          : ev.tone === 'sky'
                          ? 'bg-sky-400'
                          : ev.tone === 'emerald'
                          ? 'bg-emerald-400'
                          : 'bg-stone-400';
                      return (
                        <div key={ev.id} className="relative pl-4 border-l border-white/15">
                          <span
                            className={`absolute -left-[5px] top-1 w-2.5 h-2.5 rounded-full ${dotColor}`}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-stone-100">
                              {language === 'bm' ? ev.titleBm : ev.titleEn}
                            </span>
                            <span className="text-[10px] font-mono text-stone-400 shrink-0">
                              {new Date(ev.timestamp).toLocaleTimeString('en-MY', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          {(ev.detailEn || ev.detailBm) && (
                            <p className="text-[11px] text-stone-400 leading-snug mt-0.5">
                              {language === 'bm' ? ev.detailBm : ev.detailEn}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>
      ) : null}
    </div>
  );
};
