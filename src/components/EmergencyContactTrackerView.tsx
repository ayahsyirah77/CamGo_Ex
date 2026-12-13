import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  Activity,
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryWarning,
  Bell,
  BellOff,
  Check,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Footprints,
  Home,
  LocateFixed,
  MapPin,
  Mountain,
  Navigation,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Timer,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { CAMERON_TRAILS } from '../data/trailsData';
import {
  TrailSafetySession,
  getCachedActiveTrailSession,
  playStillnessWarningTone,
} from '../services/trailSafetyService';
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

  const inAppBrowserInfo = useMemo(() => detectRestrictedInAppBrowser(), []);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const hasInitialCenteredRef = useRef(false);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const startMarkerRef = useRef<L.CircleMarker | null>(null);
  const endMarkerRef = useRef<L.CircleMarker | null>(null);
  const footprintLineRef = useRef<L.Polyline | null>(null);
  const footprintDotsRef = useRef<L.Layer[]>([]);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const liveMarkerRef = useRef<L.Marker | null>(null);
  const lastAlertEventKeysRef = useRef<Set<string>>(new Set());
  const wasSignalPausedRef = useRef<boolean>(false);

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

  const crumbs = useMemo(
    () => (Array.isArray(session?.breadcrumbs) ? session.breadcrumbs : []),
    [session?.breadcrumbs]
  );
  const latestCrumb = crumbs.length > 0 ? crumbs[crumbs.length - 1] : null;

  const liveLat =
    session?.currentLocation?.lat ??
    session?.lastKnownLat ??
    latestCrumb?.lat ??
    4.475;
  const liveLng =
    session?.currentLocation?.lng ??
    session?.lastKnownLng ??
    latestCrumb?.lng ??
    101.38;
  const currentAltitudeM = Math.round(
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
    session?.currentLocation?.accuracy ??
    session?.telemetry?.gpsAccuracy ??
    latestCrumb?.accuracy ??
    null;
  const lastUpdateIso =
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
    if (footprintLineRef.current) {
      footprintLineRef.current.remove();
      footprintLineRef.current = null;
    }
    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }

    if (crumbs.length > 0) {
      const latLngs = crumbs.map((c) => [c.lat, c.lng] as [number, number]);
      if (latLngs.length > 1) {
        footprintLineRef.current = L.polyline(latLngs, {
          color: isEmergencyAlertActive ? '#fb7185' : '#38bdf8',
          weight: 5,
          opacity: 0.92,
          dashArray: '6 5',
        }).addTo(map);
      }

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
      const circleColor = isEmergencyAlertActive
        ? '#f43f5e'
        : isSignalPaused
        ? '#f59e0b'
        : isCompleted
        ? '#10b981'
        : '#38bdf8';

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
      } else if (autoCenter) {
        map.panTo([liveLat, liveLng], { animate: true });
      }
    }
  }, [
    session,
    crumbs,
    liveLat,
    liveLng,
    gpsAccuracy,
    autoCenter,
    isEmergencyAlertActive,
    isSignalPaused,
    isCompleted,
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
    if (!session) {
      return {
        label: 'CONNECTING TO LIVE SESSION...',
        bannerClass: 'bg-stone-900 border-white/15 text-stone-200',
        pillClass: 'bg-stone-800 text-stone-300 border-white/10',
      };
    }
    if (isCompleted) {
      const timeSuffix = completedTimeLabel
        ? ` at ${completedTimeLabel}`
        : '';
      const timeSuffixBm = completedTimeLabel
        ? ` pada ${completedTimeLabel}`
        : '';
      return {
        label:
          language === 'bm'
            ? `DAFTAR KELUAR SELAMAT SELESAI${timeSuffixBm}`
            : `SAFE CHECK-OUT COMPLETED${timeSuffix}`,
        bannerClass: 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100',
        pillClass: 'bg-emerald-600 text-white border-emerald-400',
      };
    }
    if (isEmergencyAlertActive) {
      return {
        label:
          language === 'bm'
            ? isSos
              ? 'AMARAN KECEMASAN SOS AKTIF'
              : 'AMARAN LEWAT DAFTAR KELUAR (SOS / OVERDUE)'
            : 'SOS / OVERDUE ALERT',
        bannerClass:
          'bg-rose-950/95 border-rose-400 text-rose-50 shadow-[0_0_24px_rgba(244,63,94,0.45)]',
        pillClass: 'bg-rose-600 text-white border-rose-300 animate-pulse',
      };
    }
    if (isSignalPaused) {
      return {
        label:
          language === 'bm'
            ? 'ISYARAT TERHENTI - MEMAPARKAN LOKASI TERAKHIR'
            : 'SIGNAL PAUSED - SHOWING LAST KNOWN LOCATION',
        bannerClass: 'bg-amber-950/95 border-amber-400/70 text-amber-100',
        pillClass: 'bg-amber-500/25 text-amber-200 border-amber-400/60',
      };
    }
    return {
      label: language === 'bm' ? 'AKTIF DI LALUAN' : 'ACTIVE ON TRAIL',
      bannerClass: 'bg-emerald-950/90 border-emerald-500/45 text-emerald-100',
      pillClass: 'bg-emerald-600/25 text-emerald-200 border-emerald-400/50',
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
            className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white text-xs font-bold border border-white/15 flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>CamGo</span>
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
                  {isSos ? 'Immediate check required' : 'Expected return time passed'}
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

      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 space-y-4 pb-10">
        {/* In-App Browser Helper Prompt (WhatsApp / Facebook / Instagram WebView) */}
        {inAppBrowserInfo.isInApp && (
          <div className="p-3.5 rounded-2xl bg-sky-950/80 border border-sky-400/50 text-sky-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="font-black text-sky-200">
                Opened inside {inAppBrowserInfo.appName} In-App Browser
              </div>
              <p className="text-sky-100/90 leading-snug">
                Tap <strong>⋮ / Safari icon → &lsquo;Open in Chrome / Safari&rsquo;</strong> to receive lock-screen SOS push notifications.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyTrackerUrl}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedShareLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedShareLink ? 'Link Copied' : 'Copy Link'}</span>
            </button>
          </div>
        )}

        {/* Zero-Login Alert Opt-In Banner (for Unregistered Emergency Contacts) */}
        {session && !isCompleted && (
          <div
            className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
              pushSubscribed && alertsArmed
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-100'
                : 'bg-amber-950/45 border-amber-400/60 text-amber-50'
            }`}
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  pushSubscribed && alertsArmed
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {pushSubscribed && alertsArmed ? (
                  <Bell className="w-5 h-5" />
                ) : (
                  <BellOff className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs sm:text-sm font-black text-white">
                  {pushSubscribed && alertsArmed
                    ? 'Live SOS, Overdue & Signal-Recovery Push Alerts Active'
                    : 'Enable Live SOS & Overdue Push Alerts'}
                </div>
                <p className="text-xs opacity-90 leading-snug">
                  {pushFeedback ||
                    (notificationPermission === 'denied'
                      ? 'Notifications are blocked in browser settings. Tap to arm live siren & screen alerts.'
                      : 'No login required — subscribe in one tap to get background lock-screen push alerts for SOS, overdue status, signal recovery, or safe check-out.')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleEnablePushAndAudioAlerts}
              disabled={subscribingPush}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer shrink-0 transition-colors ${
                pushSubscribed && alertsArmed
                  ? 'bg-emerald-600/30 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-400/50'
                  : 'bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-lg'
              }`}
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span>
                {subscribingPush
                  ? 'Enabling...'
                  : pushSubscribed && alertsArmed
                  ? 'Push & Siren Armed'
                  : 'Enable Live Push Alerts'}
              </span>
            </button>
          </div>
        )}

        {loading && !session && (
          <div className="p-8 rounded-3xl bg-stone-900 border border-white/10 text-center space-y-3">
            <Compass className="w-8 h-8 text-emerald-400 mx-auto animate-spin" />
            <p className="text-sm font-bold text-stone-200">
              Connecting to live hiker trail telemetry...
            </p>
          </div>
        )}

        {errorMsg && !session && (
          <div className="p-6 rounded-3xl bg-rose-950/50 border border-rose-500/40 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
            <h2 className="text-base font-black text-white">Trail Tracking Notice</h2>
            <p className="text-xs text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={onExitTracker}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs cursor-pointer"
            >
              Return to CamGo Home
            </button>
          </div>
        )}

        {session && (
          <>
            {/* Flashing Full-Width SOS / Overdue Emergency Banner */}
            {isEmergencyAlertActive && (
              <div
                role="alert"
                className="p-4 sm:p-5 rounded-3xl border-2 border-rose-400 bg-rose-950/95 text-rose-50 shadow-[0_0_32px_rgba(244,63,94,0.5)] space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-2xl bg-rose-600 text-white shrink-0 animate-pulse">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-white animate-pulse">
                        {isSos
                          ? language === 'bm'
                            ? 'KECEMASAN SOS DIAKTIFKAN OLEH PENDAKI'
                            : 'EMERGENCY SOS TRIGGERED BY HIKER'
                          : language === 'bm'
                          ? 'AMARAN LEWAT DAFTAR MASUK: MASA PULANG TAMAT!'
                          : 'OVERDUE CHECK-IN ALERT: EXPECTED RETURN PASSED!'}
                      </div>
                      {isSos && session.alertReason && session.alertReason !== 'manual_sos' && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-400 text-stone-950 text-[10px] font-mono font-black uppercase">
                          {session.alertReason === 'impact_detected'
                            ? 'Cause: Possible Fall / Impact Detected (No Response 30s)'
                            : session.alertReason === 'inactivity_incapacitated'
                            ? 'Cause: Zero Motion / Unresponsive on Trail'
                            : `Cause: ${session.alertReason}`}
                        </div>
                      )}
                      <p className="text-xs text-rose-100/95 leading-relaxed">
                        <strong>{session.hikerName}</strong> on <strong>{session.trailName}</strong>.
                        Last known GPS:{' '}
                        <span className="font-mono font-bold text-white">
                          {liveLat.toFixed(6)}, {liveLng.toFixed(6)}
                        </span>{' '}
                        ({formatLastSeenAgo(lastUpdateIso, nowMs)}).
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAlarmSilenced((s) => !s)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-900/90 hover:bg-rose-800 border border-rose-400/50 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {alarmSilenced ? (
                      <>
                        <VolumeX className="w-4 h-4" />
                        <span>Alarm Muted</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4 animate-bounce" />
                        <span>Mute Siren</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Safe Check-Out Completed Banner */}
            {isCompleted && (
              <div className="p-4 rounded-2xl bg-emerald-950/75 border border-emerald-500/50 text-emerald-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div className="text-xs sm:text-sm font-bold">
                    {session.hikerName} has checked out safely from {session.trailName}.
                  </div>
                </div>
                {session.checkedOutAt && (
                  <span className="text-[11px] font-mono text-emerald-300">
                    Exited at{' '}
                    {new Date(session.checkedOutAt).toLocaleTimeString('en-MY', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
            )}

            {/* Low-Battery Survival Mode Warning */}
            {isLowBatterySurvival && (
              <div className="p-3.5 rounded-2xl bg-amber-950/90 border-2 border-amber-400/80 text-amber-100 flex items-start gap-2.5 text-xs shadow-lg">
                <BatteryWarning className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                <div className="space-y-0.5">
                  <div className="font-black text-amber-200 uppercase tracking-wide">
                    LOW BATTERY SURVIVAL MODE ACTIVE ({batteryPercent ?? '≤15'}%)
                  </div>
                  <p className="leading-snug text-amber-100/95">
                    Hiker phone dropped to {batteryPercent ?? '15'}% and switched to low-power mode (90s GPS sync). Showing Last Known GPS ({liveLat.toFixed(5)}, {liveLng.toFixed(5)}) captured{' '}
                    {formatLastSeenAgo(lastUpdateIso, nowMs)}.
                  </p>
                </div>
              </div>
            )}

            {/* Signal Paused Dead-Zone Notice */}
            {isSignalPaused && (
              <div className="p-3.5 rounded-2xl bg-amber-950/70 border border-amber-500/50 text-amber-100 flex items-center gap-2.5 text-xs">
                <Radio className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Hiker entered a low/zero-signal zone. Displaying their exact{' '}
                  <strong>Last Known Location</strong> captured {formatLastSeenAgo(lastUpdateIso, nowMs)}.
                  Queued offline GPS breadcrumbs will upload automatically when signal returns.
                </span>
              </div>
            )}

            {/* Persistent Emergency Action Bar (Always Accessible) */}
            <section
              aria-label="Emergency Action Bar"
              className="p-3.5 rounded-2xl bg-stone-900 border border-white/10 space-y-2.5"
            >
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-stone-400">
                Emergency Quick Actions
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 text-center"
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>Google Maps</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>

                <a
                  href={wazeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 text-center"
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>Waze Route</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={handleCopyCoords}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs border border-white/15 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedCoords ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  )}
                  <span>{copiedCoords ? 'Copied GPS!' : 'Copy Lat/Lng'}</span>
                </button>

                {dialHikerNumber ? (
                  <a
                    href={`tel:${dialHikerNumber}`}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-100 hover:bg-white text-stone-950 font-black text-xs flex items-center justify-center gap-1.5"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Call Hiker</span>
                  </a>
                ) : (
                  <div className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-500 font-semibold text-xs flex items-center justify-center gap-1.5">
                    <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                    <span>No Hiker Phone</span>
                  </div>
                )}

                <a
                  href="tel:999"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <Siren className="w-3.5 h-3.5 shrink-0" />
                  <span>999 Malaysia</span>
                </a>

                <div className="grid grid-cols-2 gap-1.5">
                  <a
                    href="tel:+6054911444"
                    className="min-h-[44px] px-2 py-2 rounded-xl bg-rose-950/90 hover:bg-rose-900 border border-rose-500/40 text-rose-200 font-bold text-[11px] flex items-center justify-center gap-1"
                    title="Bomba Cameron Highlands (+60 5-491 1444)"
                  >
                    <PhoneCall className="w-3 h-3 shrink-0" />
                    <span>Bomba</span>
                  </a>
                  <a
                    href="tel:+6054911222"
                    className="min-h-[44px] px-2 py-2 rounded-xl bg-sky-950/90 hover:bg-sky-900 border border-sky-500/40 text-sky-200 font-bold text-[11px] flex items-center justify-center gap-1"
                    title="PDRM Cameron Highlands (+60 5-491 1222)"
                  >
                    <PhoneCall className="w-3 h-3 shrink-0" />
                    <span>PDRM</span>
                  </a>
                </div>
              </div>
            </section>

            {/* Full-Width Interactive Live Breadcrumb Map (Leaflet) */}
            <div
              className={`rounded-3xl overflow-hidden border-2 bg-stone-900 shadow-2xl ${
                isEmergencyAlertActive
                  ? 'border-rose-500/70'
                  : isSignalPaused
                  ? 'border-amber-500/60'
                  : 'border-emerald-500/40'
              }`}
            >
              <div className="px-4 py-2.5 bg-stone-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-mono text-stone-300 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                      isSignalPaused
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : isEmergencyAlertActive
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                        isSignalPaused
                          ? 'bg-amber-400'
                          : isEmergencyAlertActive
                          ? 'bg-rose-400'
                          : 'bg-emerald-400'
                      }`}
                    />
                    {isSignalPaused ? 'LAST KNOWN PIN' : 'LIVE BREADCRUMB MAP'}
                  </span>
                  <span className="text-stone-400 text-[11px]">
                    {gpsAccuracy != null ? `Accuracy ±${Math.round(gpsAccuracy)}m` : 'Accuracy Radius ±25m'} ·{' '}
                    {crumbs.length} waypoints
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setAutoCenter((v) => !v)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
                    autoCenter
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                      : 'bg-stone-800 border-white/10 text-stone-400'
                  }`}
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>{autoCenter ? 'Auto-Follow On' : 'Follow Hiker'}</span>
                </button>
              </div>

              <div className="relative h-[360px] sm:h-[440px] w-full">
                <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-10" />
                <div className="absolute top-3 left-3 z-20 px-3 py-2 rounded-2xl bg-stone-950/90 backdrop-blur-md border border-white/10 text-[11px] font-mono space-y-1 shadow-lg max-w-[calc(100%-24px)]">
                  <div
                    className={`font-bold flex items-center gap-1.5 ${
                      isEmergencyAlertActive
                        ? 'text-rose-300'
                        : isSignalPaused
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full animate-ping ${
                        isEmergencyAlertActive
                          ? 'bg-rose-400'
                          : isSignalPaused
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                      }`}
                    />
                    <span>
                      {isSignalPaused
                        ? 'Last Known Location'
                        : session.coordSource === 'live_gps' || session.coordSource === 'map_watch'
                        ? `Live GPS Pin${gpsAccuracy != null ? ` (±${Math.round(gpsAccuracy)}m)` : ''}`
                        : session.coordSource === 'trailhead'
                        ? 'Trailhead Pin'
                        : 'Last Known Pin'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-white tabular-nums flex-wrap">
                    <span>
                      {liveLat.toFixed(6)}, {liveLng.toFixed(6)}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCoords}
                      className="px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-sky-300 border border-white/10 text-[10px] inline-flex items-center gap-1 cursor-pointer"
                      title="Copy coordinates"
                    >
                      {copiedCoords ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedCoords ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Hiker & Trail Telemetry Card */}
            <section className="rounded-3xl bg-stone-900 border border-white/10 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
                  <Users className="w-4 h-4 shrink-0" />
                  <span>Hiker &amp; Trail Telemetry Card</span>
                </div>
                <span className={`text-xs font-mono font-bold ${movementStatusInfo.tone}`}>
                  Status: {movementStatusInfo.label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-stone-400">Hiker Name &amp; Group</div>
                  <div className="text-sm font-black text-white">
                    {session.hikerName} (Group of {session.groupSize || 1})
                  </div>
                  <div className="text-xs text-stone-300 font-mono">
                    Phone:{' '}
                    {dialHikerNumber ? (
                      <a href={`tel:${dialHikerNumber}`} className="text-emerald-300 hover:underline font-bold">
                        {session.hikerPhone}
                      </a>
                    ) : (
                      <span className="text-stone-500">Not provided</span>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-stone-400">Selected Trail</div>
                  <div className="text-sm font-black text-emerald-300">{session.trailName}</div>
                  <div className="text-xs text-stone-400 font-mono">
                    Started:{' '}
                    {Number.isFinite(startedAtMs)
                      ? new Date(startedAtMs).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '--:--'}
                  </div>
                </div>

                <div
                  className={`p-3 rounded-2xl border space-y-1 ${
                    isCompleted
                      ? 'bg-emerald-950/40 border-emerald-500/40'
                      : isEmergencyAlertActive
                      ? 'bg-rose-950/50 border-rose-500/50'
                      : 'bg-stone-950/80 border-white/10'
                  }`}
                >
                  <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                    <Timer className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{isOverdue || isPastExpectedReturn ? 'Overdue Elapsed' : 'Expected Return'}</span>
                  </div>
                  <div className="text-sm font-black text-white font-mono tabular-nums">
                    {Number.isFinite(expectedReturnMs)
                      ? new Date(expectedReturnMs).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '--:--'}{' '}
                    <span className="text-xs text-stone-300">
                      ({isCompleted ? 'SAFE' : formatDurationHhMmSs(remainingMs)})
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                    {session.telemetry?.isCharging ? (
                      <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Battery className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Device Battery</span>
                  </div>
                  <div
                    className={`text-sm font-black font-mono ${
                      batteryPercent != null && batteryPercent <= 20 ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {batteryPercent != null ? `${batteryPercent}%` : 'Unavailable'}
                    {session.telemetry?.isCharging ? ' (Charging)' : ''}
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono truncate">
                    {session.telemetry?.signalLabel || 'Trail Telemetry'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                    <Mountain className="w-3.5 h-3.5 text-amber-400" />
                    <span>Altitude &amp; Accuracy</span>
                  </div>
                  <div className="text-sm font-black text-amber-300 font-mono">
                    {currentAltitudeM}m ASL
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono">
                    {gpsAccuracy != null ? `GPS Precision ±${Math.round(gpsAccuracy)}m` : 'GPS Watch Active'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-sky-400" />
                    <span>Movement &amp; Last Ping</span>
                  </div>
                  <div className={`text-sm font-black ${movementStatusInfo.tone}`}>
                    {movementStatusInfo.label}
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono">
                    Last Seen: {formatLastSeenAgo(lastUpdateIso, nowMs)}
                  </div>
                </div>
              </div>
            </section>

            {/* Recorded Breadcrumb Waypoints Log */}
            <div className="p-4 rounded-3xl bg-stone-900 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Activity className="w-4 h-4" />
                  <span>Recorded Breadcrumb Waypoints</span>
                </h3>
                <span className="text-[11px] font-mono text-stone-400">
                  Real-time Firestore sync ({crumbs.length} recorded)
                </span>
              </div>
              {crumbs.length === 0 ? (
                <div className="text-xs text-stone-400 py-3 text-center">
                  Awaiting first GPS breadcrumb ping from hiker device...
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {[...crumbs]
                    .map((pt, idx) => ({ pt, waypointNumber: idx + 1 }))
                    .reverse()
                    .slice(0, 15)
                    .map(({ pt, waypointNumber }) => (
                      <div
                        key={`${pt.timestamp}-${waypointNumber}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-950 border border-white/5 text-[11px] font-mono text-stone-300"
                      >
                        <span className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">
                            #{waypointNumber}
                          </span>
                          <MapPin className="w-3 h-3 text-sky-400 shrink-0" />
                          <span className="tabular-nums">
                            {pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}
                          </span>
                        </span>
                        <span className="text-amber-300">{Math.round(pt.altitude || 1450)}m</span>
                        <span className="text-stone-400">
                          {pt.time ||
                            new Date(pt.timestamp).toLocaleTimeString('en-MY', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
