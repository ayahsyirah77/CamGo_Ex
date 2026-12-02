import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { doc, onSnapshot } from 'firebase/firestore';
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

function formatRelativeAgo(isoTime?: string, nowMs: number = Date.now()): string {
  if (!isoTime) return 'Waiting for signal...';
  const parsed = new Date(isoTime).getTime();
  if (!Number.isFinite(parsed)) return 'Waiting for signal...';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

function formatCountdownHhMmSs(diffMs: number): string {
  const absSec = Math.max(0, Math.floor(Math.abs(diffMs) / 1000));
  const hrs = Math.floor(absSec / 3600);
  const mins = Math.floor((absSec % 3600) / 60);
  const secs = absSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${diffMs < 0 ? '+' : ''}${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function maskPhoneDisplay(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `•••• •••${digits.slice(-4)}`;
}

function normalizeDialTel(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.trim().replace(/[^+\d]/g, '');
  return cleaned;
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
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [alertsArmed, setAlertsArmed] = useState<boolean>(false);
  const [alarmSilenced, setAlarmSilenced] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hasInitialCenteredRef = useRef(false);
  const trailLineRef = useRef<L.Polyline | null>(null);
  const startMarkerRef = useRef<L.CircleMarker | null>(null);
  const endMarkerRef = useRef<L.CircleMarker | null>(null);
  const footprintLineRef = useRef<L.Polyline | null>(null);
  const footprintDotsRef = useRef<L.CircleMarker[]>([]);
  const liveMarkerRef = useRef<L.Marker | null>(null);
  const lastNotifiedAlertKeyRef = useRef<string | null>(null);

  // Tick every 1 second for live Expected Return Countdown & stale signal detection
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Subscribe in real time to single Firestore doc safety_sessions/{sessionId}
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

  // Also listen for local updates when previewed on the same device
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

  const expectedReturnMs = session?.expectedReturnAt
    ? new Date(session.expectedReturnAt).getTime()
    : NaN;
  const remainingMs = Number.isFinite(expectedReturnMs)
    ? expectedReturnMs - nowMs
    : 0;

  const isCompleted = session?.status === 'completed';
  const isSos = session?.status === 'sos';
  const isPastExpectedReturn =
    Boolean(session) &&
    !isCompleted &&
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

  // Reset alarm silencing if session returns to completed or transitions cleanly
  useEffect(() => {
    if (!isEmergencyAlertActive) {
      setAlarmSilenced(false);
      lastNotifiedAlertKeyRef.current = null;
    }
  }, [isEmergencyAlertActive]);

  const handleToggleBrowserAlerts = async () => {
    if (alertsArmed) {
      setAlertsArmed(false);
      return;
    }

    // Unlock browser AudioContext under direct user gesture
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
      // Ignore if audio context unavailable
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          const perm = await Notification.requestPermission();
          setNotificationPermission(perm);
        } catch {
          setNotificationPermission(Notification.permission);
        }
      } else {
        setNotificationPermission(Notification.permission);
      }
    }

    setAlarmSilenced(false);
    setAlertsArmed(true);
  };

  // Fire audible alarm & desktop Notification on SOS or Overdue transition
  useEffect(() => {
    if (!alertsArmed || !session || !isEmergencyAlertActive || alarmSilenced) return;

    const alertKey = `${session.id}:${isSos ? 'sos' : 'overdue'}`;
    if (lastNotifiedAlertKeyRef.current !== alertKey) {
      lastNotifiedAlertKeyRef.current = alertKey;
      playStillnessWarningTone(true);

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const title = isSos
            ? `SOS EMERGENCY: ${session.hikerName}`
            : `OVERDUE CHECK-IN: ${session.hikerName}`;
          const body = `${session.trailName} • Last known GPS: ${liveLat.toFixed(5)}, ${liveLng.toFixed(5)} (${formatRelativeAgo(lastUpdateIso)})`;
          new Notification(title, {
            body,
            tag: alertKey,
            requireInteraction: true,
          });
        } catch {
          // Notification blocked in iframe/browser
        }
      }
    }

    const repeatTimer = window.setInterval(() => {
      playStillnessWarningTone(true);
    }, 20000);

    return () => window.clearInterval(repeatTimer);
  }, [
    alertsArmed,
    alarmSilenced,
    isEmergencyAlertActive,
    isSos,
    session,
    liveLat,
    liveLng,
    lastUpdateIso,
  ]);

  // Mount Leaflet Live Footprint Map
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
      liveMarkerRef.current = null;
      footprintDotsRef.current = [];
    };
  }, [Boolean(session)]);

  // Update Trail Pins + Breadcrumb Footprints + Live Hiker Pin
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
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: '#10b981',
          fillOpacity: 1,
        })
          .bindTooltip(`Trailhead: ${matchedTrail.trailheadName}`, { direction: 'bottom' })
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

    if (crumbs.length > 0) {
      const latLngs = crumbs.map((c) => [c.lat, c.lng] as [number, number]);
      if (latLngs.length > 1) {
        footprintLineRef.current = L.polyline(latLngs, {
          color: isEmergencyAlertActive ? '#fb7185' : '#38bdf8',
          weight: 5,
          opacity: 0.9,
          dashArray: '6 5',
        }).addTo(map);
      }

      crumbs.forEach((pt, idx) => {
        const isFirst = idx === 0;
        const dot = L.circleMarker([pt.lat, pt.lng], {
          radius: isFirst ? 6 : 4,
          color: '#ffffff',
          weight: isFirst ? 2 : 1.5,
          fillColor: isFirst ? '#10b981' : '#38bdf8',
          fillOpacity: 0.95,
        })
          .bindTooltip(
            `${isFirst ? 'Trail Start' : `Breadcrumb #${idx + 1}`} • ${
              pt.time || new Date(pt.timestamp).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })
            } (${Math.round(pt.altitude || 1450)}m)`,
            { direction: 'top' }
          )
          .addTo(map);
        footprintDotsRef.current.push(dot);
      });
    }

    if (typeof liveLat === 'number' && typeof liveLng === 'number') {
      const dotColor = isEmergencyAlertActive
        ? '#f43f5e'
        : isSignalPaused
        ? '#f59e0b'
        : isCompleted
        ? '#10b981'
        : '#38bdf8';

      const beaconIcon = L.divIcon({
        className: 'custom-hiker-live-beacon',
        html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;"><span style="position:absolute;inset:0;border-radius:50%;background:${dotColor};opacity:0.48;animation:ping 1.4s cubic-bezier(0,0,0.2,1) infinite;"></span><span style="width:15px;height:15px;background:${dotColor};border:3px solid #fff;border-radius:50%;box-shadow:0 0 14px ${dotColor};"></span></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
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
  }, [session, crumbs, liveLat, liveLng, autoCenter, isEmergencyAlertActive, isSignalPaused, isCompleted]);

  const handleCopyCoords = async () => {
    if (!session) return;
    const text = `${liveLat.toFixed(6)}, ${liveLng.toFixed(6)}`;
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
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
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2200);
    }
  };

  const mapsUrl = session ? `https://www.google.com/maps?q=${liveLat},${liveLng}` : '#';
  const dialHikerNumber = normalizeDialTel(session?.hikerPhone);

  const statusConfig = (() => {
    if (!session) {
      return {
        label: 'CONNECTING...',
        badgeClass: 'bg-stone-800 text-stone-300 border-white/10',
      };
    }
    if (isCompleted) {
      return {
        label: language === 'bm' ? 'SELAMAT TAMAT' : 'CHECKED OUT SAFE',
        badgeClass: 'bg-emerald-600 text-white border-emerald-400',
      };
    }
    if (isSos) {
      return {
        label: language === 'bm' ? 'SOS KECEMASAN DIAKTIFKAN' : 'EMERGENCY SOS TRIGGERED',
        badgeClass: 'bg-rose-600 text-white border-rose-300 animate-pulse',
      };
    }
    if (isOverdue) {
      return {
        label: language === 'bm' ? 'LEWAT DAFTAR MASUK' : 'OVERDUE CHECK-IN',
        badgeClass: 'bg-rose-600 text-white border-rose-300',
      };
    }
    if (isSignalPaused) {
      return {
        label:
          language === 'bm'
            ? 'ISYARAT TERHENTI — PIN TERAKHIR DIPAPARKAN'
            : 'SIGNAL PAUSED — SHOWING LAST KNOWN PIN',
        badgeClass: 'bg-amber-500/25 text-amber-200 border-amber-400/60',
      };
    }
    return {
      label: language === 'bm' ? 'AKTIF DI LALUAN' : 'ACTIVE ON TRAIL',
      badgeClass: 'bg-emerald-600/25 text-emerald-300 border-emerald-400/50',
    };
  })();

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col overflow-x-hidden">
      {/* Sticky Emergency Contact Live Watch Header */}
      <header className="sticky top-0 z-30 px-3 sm:px-5 py-3 bg-stone-900/95 backdrop-blur-md border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`p-2 rounded-2xl border shrink-0 ${
              isEmergencyAlertActive
                ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                : isSignalPaused
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
            }`}
          >
            {isEmergencyAlertActive ? <Siren className="w-5 h-5" /> : <Footprints className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
              CamGo Live Trail Watch (Read-Only)
            </div>
            <h1 className="text-sm sm:text-base font-heading font-black text-white truncate">
              {session ? `${session.hikerName} — ${session.trailName}` : 'CamGo Trail Monitor'}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleToggleBrowserAlerts}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
              alertsArmed
                ? 'bg-emerald-600/25 text-emerald-200 border-emerald-400/50 hover:bg-emerald-600/35'
                : 'bg-amber-500/20 text-amber-200 border-amber-400/50 hover:bg-amber-500/30'
            }`}
          >
            {alertsArmed ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            <span>
              {alertsArmed
                ? 'Alert Sound & Notifications Armed'
                : 'Enable Browser Alert Sound & Notifications'}
            </span>
          </button>

          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${statusConfig.badgeClass}`}
          >
            {statusConfig.label}
          </span>

          <button
            type="button"
            onClick={onExitTracker}
            className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            <span>CamGo</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto p-3 sm:p-5 space-y-4">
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
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs cursor-pointer"
            >
              Return to CamGo Home
            </button>
          </div>
        )}

        {session && (
          <>
            {/* High-Contrast Flashing Emergency Banner for SOS or Overdue Check-In */}
            {isEmergencyAlertActive && (
              <div className="p-4 sm:p-5 rounded-3xl border-2 border-rose-400 bg-rose-950/95 text-rose-50 shadow-[0_0_30px_rgba(244,63,94,0.45)] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-2xl bg-rose-600 text-white shrink-0 animate-pulse">
                      <ShieldAlert className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black uppercase tracking-wide text-white animate-pulse">
                        <span>
                          {isSos
                            ? language === 'bm'
                              ? 'KECEMASAN SOS DIAKTIFKAN OLEH PENDAKI'
                              : 'EMERGENCY SOS TRIGGERED BY HIKER'
                            : language === 'bm'
                            ? 'AMARAN LEWAT DAFTAR MASUK: MASA PULANG TAMAT!'
                            : 'OVERDUE CHECK-IN ALERT: EXPECTED RETURN PASSED!'}
                        </span>
                      </div>
                      {isSos && session.alertReason && session.alertReason !== 'manual_sos' && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[10px] font-mono font-black uppercase">
                          {session.alertReason === 'impact_detected'
                            ? 'Cause: Possible Fall / Impact Detected (No Response 30s)'
                            : session.alertReason === 'inactivity_incapacitated'
                            ? 'Cause: Zero Motion / Unresponsive on Trail'
                            : `Cause: ${session.alertReason}`}
                        </div>
                      )}
                      <p className="text-xs text-rose-100/95 leading-relaxed">
                        {session.hikerName} on <strong>{session.trailName}</strong>. Last known GPS:{' '}
                        <span className="font-mono font-bold text-white">
                          {liveLat.toFixed(6)}, {liveLng.toFixed(6)}
                        </span>{' '}
                        ({formatRelativeAgo(lastUpdateIso, nowMs)}).
                      </p>
                    </div>
                  </div>

                  {alertsArmed && (
                    <button
                      type="button"
                      onClick={() => setAlarmSilenced((s) => !s)}
                      className="px-3 py-1.5 rounded-xl bg-rose-900/90 hover:bg-rose-800 border border-rose-400/50 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {alarmSilenced ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5" />
                          <span>Alarm Silenced</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 animate-bounce" />
                          <span>Silence Alarm</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* One-Tap Emergency Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {dialHikerNumber ? (
                    <a
                      href={`tel:${dialHikerNumber}`}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-rose-950 font-black text-xs flex items-center gap-1.5 shadow-lg"
                    >
                      <PhoneCall className="w-4 h-4 text-rose-600" />
                      <span>Call Hiker</span>
                    </a>
                  ) : (
                    <span className="px-3 py-2 rounded-xl bg-rose-900/60 border border-rose-500/40 text-rose-200 text-xs font-semibold">
                      Hiker phone not provided
                    </span>
                  )}

                  <a
                    href="tel:999"
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs border border-rose-300/60 flex items-center gap-1.5 shadow-lg"
                  >
                    <Siren className="w-4 h-4" />
                    <span>Call 999 / BOMBA Malaysia</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyCoords}
                    className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs border border-white/20 flex items-center gap-1.5 cursor-pointer shadow"
                  >
                    {copiedCoords ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4 text-sky-300" />
                    )}
                    <span>{copiedCoords ? 'GPS Copied!' : 'Copy GPS Coordinates'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Completed Confirmation Banner */}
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

            {/* Low-Battery Survival Mode Warning Banner */}
            {isLowBatterySurvival && (
              <div className="p-3.5 rounded-2xl bg-amber-950/90 border-2 border-amber-400/80 text-amber-100 flex items-start gap-2.5 text-xs shadow-lg">
                <BatteryWarning className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                <div className="space-y-0.5">
                  <div className="font-black text-amber-200 uppercase tracking-wide">
                    LOW BATTERY SURVIVAL MODE ACTIVE ({batteryPercent ?? '≤15'}%)
                  </div>
                  <p className="leading-snug text-amber-100/95">
                    Hiker phone dropped to {batteryPercent ?? '15'}% and switched to ultra-low-power OLED mode (90s GPS sync). Showing{' '}
                    <strong>Last Known GPS Pin</strong> ({liveLat.toFixed(5)}, {liveLng.toFixed(5)}) captured{' '}
                    {formatRelativeAgo(lastUpdateIso, nowMs)}.
                  </p>
                </div>
              </div>
            )}

            {/* Dead-Zone / Signal Paused Notice */}
            {isSignalPaused && (
              <div className="p-3.5 rounded-2xl bg-amber-950/70 border border-amber-500/50 text-amber-100 flex items-center gap-2.5 text-xs">
                <Radio className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Hiker has entered a low/zero-signal zone. Displaying their{' '}
                  <strong>Last Known Pin</strong> captured {formatRelativeAgo(lastUpdateIso, nowMs)}.
                  GPS breadcrumbs will sync automatically when signal returns.
                </span>
              </div>
            )}

            {/* Notification Permission Hint if Alerts Not Yet Armed */}
            {!alertsArmed && !isCompleted && (
              <div className="px-3.5 py-2.5 rounded-2xl bg-stone-900 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-300">
                <span>
                  Arm browser audio chime &amp; alerts to be notified immediately if{' '}
                  <strong>{session.hikerName}</strong> becomes overdue or triggers SOS
                  {notificationPermission === 'denied' ? ' (audio chime only — notifications blocked in browser).' : '.'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleBrowserAlerts}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Enable Browser Alert Sound &amp; Notifications</span>
                </button>
              </div>
            )}

            {/* Real-Time Telemetry Metrics Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {/* Expected Return Countdown */}
              <div
                className={`p-3 rounded-2xl border space-y-1 ${
                  isCompleted
                    ? 'bg-emerald-950/40 border-emerald-500/40'
                    : isEmergencyAlertActive
                    ? 'bg-rose-950/60 border-rose-500/50'
                    : 'bg-stone-900 border-white/10'
                }`}
              >
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Timer
                    className={`w-3.5 h-3.5 ${
                      isEmergencyAlertActive ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  />
                  <span>{isOverdue || isPastExpectedReturn ? 'Overdue Elapsed' : 'Expected Return'}</span>
                </div>
                <div
                  className={`text-base sm:text-lg font-black font-mono tabular-nums ${
                    isCompleted
                      ? 'text-emerald-300'
                      : isEmergencyAlertActive
                      ? 'text-rose-300'
                      : 'text-white'
                  }`}
                >
                  {isCompleted ? 'SAFE' : formatCountdownHhMmSs(remainingMs)}
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  ETA:{' '}
                  {Number.isFinite(expectedReturnMs)
                    ? new Date(expectedReturnMs).toLocaleTimeString('en-MY', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '--:--'}
                </div>
              </div>

              {/* Last Known Position Timestamp */}
              <div className="p-3 rounded-2xl bg-stone-900 border border-white/10 space-y-1">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                  <span>Last Known Ping</span>
                </div>
                <div className="text-sm sm:text-base font-black text-sky-300 font-mono">
                  {formatRelativeAgo(lastUpdateIso, nowMs)}
                </div>
                <div className="text-[10px] text-stone-400 font-mono">
                  {lastUpdateIso
                    ? new Date(lastUpdateIso).toLocaleTimeString('en-MY', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : '--:--'}
                </div>
              </div>

              {/* Phone Battery Percentage */}
              <div className="p-3 rounded-2xl bg-stone-900 border border-white/10 space-y-1">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  {session.telemetry?.isCharging ? (
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Battery
                      className={`w-3.5 h-3.5 ${
                        batteryPercent != null && batteryPercent <= 20
                          ? 'text-rose-400'
                          : 'text-emerald-400'
                      }`}
                    />
                  )}
                  <span>Phone Battery</span>
                </div>
                <div
                  className={`text-base sm:text-lg font-black font-mono ${
                    batteryPercent != null && batteryPercent <= 20
                      ? 'text-rose-300'
                      : 'text-white'
                  }`}
                >
                  {batteryPercent != null ? `${batteryPercent}%` : 'N/A'}
                  {session.telemetry?.isCharging ? ' ⚡' : ''}
                </div>
                <div className="text-[10px] text-stone-400 font-mono truncate">
                  {session.telemetry?.signalLabel || 'Trail Telemetry'}
                </div>
              </div>

              {/* Elevation & Breadcrumbs */}
              <div className="p-3 rounded-2xl bg-stone-900 border border-white/10 space-y-1">
                <div className="text-[10px] font-mono uppercase text-stone-400 flex items-center gap-1">
                  <Mountain className="w-3.5 h-3.5 text-amber-400" />
                  <span>Elevation &amp; Track</span>
                </div>
                <div className="text-base sm:text-lg font-black text-amber-300 font-mono">
                  {currentAltitudeM}m ASL
                </div>
                <div className="text-[10px] text-emerald-300 font-mono">
                  {crumbs.length} GPS breadcrumbs
                </div>
              </div>
            </div>

            {/* Full-Width Interactive Live Leaflet Map */}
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
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold ${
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
                    {isSignalPaused ? 'LAST KNOWN PIN' : 'LIVE STREAM'}
                  </span>
                  <span className="text-stone-400 text-[11px]">
                    {gpsAccuracy != null ? `Accuracy ±${Math.round(gpsAccuracy)}m` : 'GPS Watch Active'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setAutoCenter((v) => !v)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 border cursor-pointer ${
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
                        ? 'Last Known Position (Signal Paused)'
                        : session.coordSource === 'live_gps' || session.coordSource === 'map_watch'
                        ? `Live GPS${gpsAccuracy != null ? ` (±${Math.round(gpsAccuracy)}m)` : ''}`
                        : session.coordSource === 'trailhead'
                        ? 'Trailhead Fallback (Awaiting GPS)'
                        : 'Last Known Pin'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-white tabular-nums flex-wrap">
                    <span>
                      {liveLat.toFixed(5)}, {liveLng.toFixed(5)}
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

              <div className="p-3.5 bg-stone-950 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-stone-300 space-y-0.5">
                  <div className="flex items-center gap-2 font-bold text-white flex-wrap">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {session.hikerName} (Group of {session.groupSize || 1})
                    </span>
                    {session.emergencyContactName && (
                      <span className="text-[11px] font-normal text-stone-400">
                        • Emergency Contact: {session.emergencyContactName}{' '}
                        {maskPhoneDisplay(session.emergencyContactPhone || session.emergencyContact)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-400 font-mono">
                    Started:{' '}
                    {new Date(session.startedAt).toLocaleTimeString('en-MY', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    • Expected Return:{' '}
                    {Number.isFinite(expectedReturnMs)
                      ? new Date(expectedReturnMs).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '--:--'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {dialHikerNumber && (
                    <a
                      href={`tel:${dialHikerNumber}`}
                      className="px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs border border-white/10 flex items-center gap-1.5"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Call Hiker</span>
                    </a>
                  )}
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Open Pin in Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Recent Breadcrumb Footprint Trail Log */}
            <div className="p-4 rounded-3xl bg-stone-900 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Activity className="w-4 h-4" />
                  <span>Recent Breadcrumb Footprint History</span>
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
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {[...crumbs]
                    .reverse()
                    .slice(0, 12)
                    .map((pt, i) => (
                      <div
                        key={`${pt.timestamp}-${i}`}
                        className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-stone-950 border border-white/5 text-[11px] font-mono text-stone-300"
                      >
                        <span className="flex items-center gap-1.5">
                          <MapPin className="w-3 h-3 text-sky-400" />
                          <span>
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
