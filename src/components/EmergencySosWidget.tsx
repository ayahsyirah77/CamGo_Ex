import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  PhoneCall,
  ShieldAlert,
  X,
  Copy,
  Check,
  Flame,
  Hospital,
  Shield,
  MapPin,
  Loader2,
  ExternalLink,
  MessageSquare,
  Share2,
  Phone,
  Navigation,
  WifiOff,
  Wifi,
  RefreshCw,
  CheckCircle2,
  Clock,
  BatteryCharging,
  Battery,
  Radio,
  Pencil,
  Lightbulb,
  User,
  HeartPulse,
  Mountain,
  CarFront,
} from 'lucide-react';
import { Language, EmergencyCard } from '../types';
import { firebaseService } from '../services/firebase';
import { useOfflineSos } from '../hooks/useOfflineSos';
import { SosSeverityType } from '../services/offlineSosQueue';
import {
  DeviceTelemetrySnapshot,
  GpsCoordSource,
  LastKnownMapGps,
  TrailSafetySession,
  getCachedActiveTrailSession,
  getCachedLastKnownMapGps,
  readLiveDeviceTelemetry,
  resolveBestSosCoordinates,
  subscribeDeviceTelemetry,
  updateLastKnownMapGps,
} from '../services/trailSafetyService';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface EmergencySosWidgetProps {
  language: Language;
  isOpenControlled?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTriggerOnMobile?: boolean;
}

interface HotlineItem {
  id: string;
  name: string;
  nameBm: string;
  number: string;
  tel: string;
  category: 'sos' | 'fire' | 'hospital' | 'police';
  description: string;
  descriptionBm: string;
  isPrimary?: boolean;
}

const EMERGENCY_HOTLINES: HotlineItem[] = [
  {
    id: 'sos',
    name: 'National Emergency (999)',
    nameBm: 'Kecemasan Kebangsaan (999)',
    number: '999',
    tel: '999',
    category: 'sos',
    description: 'Police, Ambulance & Rescue',
    descriptionBm: 'Polis, Ambulans & Penyelamat',
    isPrimary: true,
  },
  {
    id: 'bomba',
    name: 'Balai Bomba Tanah Rata',
    nameBm: 'Balai Bomba Tanah Rata',
    number: '05-491 1444',
    tel: '054911444',
    category: 'fire',
    description: 'Landslide, fallen trees & fire rescue (05-491 1444)',
    descriptionBm: 'Tanah runtuh, pokok tumbang & bomba (05-491 1444)',
  },
  {
    id: 'hospital',
    name: 'Hospital Cameron Highlands',
    nameBm: 'Hospital Cameron Highlands',
    number: '05-491 1966',
    tel: '054911966',
    category: 'hospital',
    description: '24/7 Emergency & Trauma (05-491 1966)',
    descriptionBm: 'Kecemasan & Trauma 24/7 (05-491 1966)',
  },
  {
    id: 'polis',
    name: 'IPD Polis Cameron Highlands',
    nameBm: 'IPD Polis Cameron Highlands',
    number: '05-491 1222',
    tel: '054911222',
    category: 'police',
    description: 'District Police & Hill Patrol (05-491 1222)',
    descriptionBm: 'Polis Daerah & Rondaan Bukit (05-491 1222)',
  },
];

export const EmergencySosWidget: React.FC<EmergencySosWidgetProps> = ({
  language,
  isOpenControlled,
  onOpenChange,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isOpenControlled !== undefined ? isOpenControlled : internalOpen;
  const setIsOpen = (open: boolean) => {
    if (onOpenChange) onOpenChange(open);
    setInternalOpen(open);
  };
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);

  // Listen for custom event dispatch from anywhere (e.g. mobile radial menu)
  useEffect(() => {
    const handleOpenSos = () => setIsOpen(true);
    window.addEventListener('open-emergency-sos', handleOpenSos);
    return () => window.removeEventListener('open-emergency-sos', handleOpenSos);
  }, []);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [emergencyCard, setEmergencyCard] = useState<EmergencyCard>(() =>
    firebaseService.getEmergencyCard()
  );

  // Active target recipient selector ('primary' | 'secondary')
  const [selectedTarget, setSelectedTarget] = useState<'primary' | 'secondary'>('primary');
  const [sosType, setSosType] = useState<SosSeverityType>('medical');
  const {
    isOnline,
    queuedPackets,
    queuedCount,
    isSyncing,
    lastSyncedSummary,
    dispatchSos,
    retrySyncNow,
    dismissSyncedConfirmation,
  } = useOfflineSos();

  // Dispatch & hold interaction state
  const [dispatchStatus, setDispatchStatus] = useState<
    'idle' | 'locating' | 'dispatching' | 'success' | 'queued_offline' | 'error'
  >('idle');
  const [holdProgress, setHoldProgress] = useState(0);
  const holdIntervalRef = useRef<number | null>(null);
  const triggeredByHoldRef = useRef(false);

  const [bgSyncRegistered, setBgSyncRegistered] = useState<boolean>(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [coordSource, setCoordSource] = useState<GpsCoordSource | null>(null);
  const [dispatchedPayload, setDispatchedPayload] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [canShare, setCanShare] = useState(false);

  // Live Device Telemetry & Trail Session Sync State
  const [telemetry, setTelemetry] = useState<DeviceTelemetrySnapshot | null>(null);
  const [cachedMapGps, setCachedMapGps] = useState<LastKnownMapGps | null>(() =>
    getCachedLastKnownMapGps()
  );
  const [activeTrailSession, setActiveTrailSession] = useState<TrailSafetySession | null>(() =>
    getCachedActiveTrailSession()
  );
  const [liveGpsStatus, setLiveGpsStatus] = useState<
    'idle' | 'locating' | 'live' | 'cached' | 'unavailable'
  >('idle');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string | null>(null);
  const locatingRequestRef = useRef(0);

  const isRealCachedGps = (fix: LastKnownMapGps | null): fix is LastKnownMapGps =>
    Boolean(
      fix &&
        typeof fix.lat === 'number' &&
        typeof fix.lng === 'number' &&
        Number.isFinite(fix.lat) &&
        Number.isFinite(fix.lng) &&
        fix.source !== 'trailhead' &&
        fix.source !== 'highland_fallback'
    );

  const refreshLiveGps = (forceFresh = false) => {
    const reqId = ++locatingRequestRef.current;
    const latestSession = getCachedActiveTrailSession();
    const latestCached = getCachedLastKnownMapGps();
    setActiveTrailSession(latestSession);
    setCachedMapGps(latestCached);
    setGpsErrorMsg(null);

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (isRealCachedGps(latestCached)) {
        setCoords({ lat: latestCached.lat, lng: latestCached.lng });
        setGpsAccuracy(latestCached.accuracy ? Math.round(latestCached.accuracy) : null);
        setCoordSource(latestCached.source);
        setLiveGpsStatus('cached');
      } else {
        setLiveGpsStatus('unavailable');
      }
      setGpsErrorMsg(
        language === 'bm'
          ? 'GPS tidak disokong pada peranti ini.'
          : 'GPS is not supported on this device.'
      );
      return;
    }

    setLiveGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (locatingRequestRef.current !== reqId) return;
        const freshSession = getCachedActiveTrailSession();
        const fix: LastKnownMapGps = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          altitude:
            typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
              ? Math.round(pos.coords.altitude)
              : latestCached?.altitude || 0,
          accuracy: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          timestamp: new Date().toISOString(),
          source: 'live_gps',
          ...(freshSession ? { trailId: freshSession.trailId, trailName: freshSession.trailName } : {}),
        };
        setCoords({ lat: fix.lat, lng: fix.lng });
        setGpsAccuracy(fix.accuracy);
        setCoordSource('live_gps');
        setCachedMapGps(fix);
        setLiveGpsStatus('live');
        setGpsErrorMsg(null);
        void updateLastKnownMapGps(fix);
      },
      (err) => {
        if (locatingRequestRef.current !== reqId) return;
        const fallback = getCachedLastKnownMapGps();
        if (isRealCachedGps(fallback)) {
          setCoords({ lat: fallback.lat, lng: fallback.lng });
          setGpsAccuracy(fallback.accuracy ? Math.round(fallback.accuracy) : null);
          setCoordSource(fallback.source);
          setCachedMapGps(fallback);
          setLiveGpsStatus('cached');
        } else {
          setCoords(null);
          setGpsAccuracy(null);
          setCoordSource(null);
          setLiveGpsStatus('unavailable');
        }
        setGpsErrorMsg(
          err?.code === 1
            ? language === 'bm'
              ? 'Akses lokasi ditolak. Benarkan lokasi di tetapan pelayar.'
              : 'Location permission denied. Enable location in browser settings.'
            : language === 'bm'
            ? 'Isyarat GPS lemah buat masa ini. Ketuk muat semula untuk cuba lagi.'
            : 'GPS signal unavailable right now. Tap refresh to retry.'
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: forceFresh ? 0 : 15000,
      }
    );
  };

  // Detect Web Share API capability
  useEffect(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      setCanShare(true);
    }
  }, []);

  // Subscribe to device telemetry & shared map GPS updates when SOS panel is open
  useEffect(() => {
    if (!isOpen) return;
    const unsubTel = subscribeDeviceTelemetry((snap) => setTelemetry(snap));
    const refreshTrailContext = () => {
      setCachedMapGps(getCachedLastKnownMapGps());
      setActiveTrailSession(getCachedActiveTrailSession());
    };
    refreshTrailContext();
    refreshLiveGps(false);
    window.addEventListener('camgo-map-gps-updated', refreshTrailContext);
    window.addEventListener('camgo-trail-session-updated', refreshTrailContext);
    return () => {
      locatingRequestRef.current += 1;
      unsubTel();
      window.removeEventListener('camgo-map-gps-updated', refreshTrailContext);
      window.removeEventListener('camgo-trail-session-updated', refreshTrailContext);
    };
  }, [isOpen]);

  // Refresh card & lock body scroll whenever modal opens
  useEffect(() => {
    if (isOpen) {
      const card = firebaseService.getEmergencyCard();
      setEmergencyCard(card);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      setDispatchStatus('idle');
      setLiveGpsStatus('idle');
      setGpsErrorMsg(null);
      setCoords(null);
      setGpsAccuracy(null);
      setCoordSource(null);
      setHoldProgress(0);
      if (holdIntervalRef.current) {
        window.clearInterval(holdIntervalRef.current);
        holdIntervalRef.current = null;
      }
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleCopy = (id: string, number: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(number.replace(/\s+/g, ''));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const getTargetPhoneNumber = () => {
    if (selectedTarget === 'secondary') {
      return emergencyCard.secondaryContact?.phone || '';
    }
    return (
      emergencyCard.designatedSosNumber ||
      emergencyCard.primaryContact?.phone ||
      ''
    );
  };

  const getCleanPhoneForUrl = (phone: string) => {
    return phone.replace(/[^0-9+]/g, '');
  };

  // Cross-platform SMS URL builder (iOS requires '&body=', Android/standards use '?body=')
  const buildSmsUrl = (phone: string, message: string) => {
    const clean = getCleanPhoneForUrl(phone);
    const isIOS =
      typeof navigator !== 'undefined' &&
      /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const separator = isIOS ? '&' : '?';
    return `sms:${clean}${separator}body=${encodeURIComponent(message)}`;
  };

  // WhatsApp wa.me URL builder
  const buildWhatsAppUrl = (phone: string, message: string) => {
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.startsWith('0')) {
      clean = '60' + clean.substring(1);
    }
    return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
  };

  const handleSendSos = async () => {
    if (dispatchStatus === 'locating' || dispatchStatus === 'dispatching') return;
    setDispatchStatus('locating');
    const resolvedGps = await resolveBestSosCoordinates(5500);
    const liveActiveSession = getCachedActiveTrailSession();
    await triggerDispatch(
      { lat: resolvedGps.lat, lng: resolvedGps.lng },
      resolvedGps.accuracy,
      resolvedGps.source,
      liveActiveSession?.trailName
    );
  };

  const clearHoldTimer = () => {
    if (holdIntervalRef.current) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldProgress(0);
  };

  const startHoldSos = () => {
    if (dispatchStatus !== 'idle') return;
    clearHoldTimer();
    triggeredByHoldRef.current = false;
    const startedAt = Date.now();
    const holdDurationMs = 3000;
    holdIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const pct = Math.min(100, Math.round((elapsed / holdDurationMs) * 100));
      setHoldProgress(pct);
      if (pct >= 100) {
        clearHoldTimer();
        triggeredByHoldRef.current = true;
        void handleSendSos();
      }
    }, 30);
  };

  const handleSosButtonClick = () => {
    clearHoldTimer();
    if (triggeredByHoldRef.current) {
      triggeredByHoldRef.current = false;
    }
    // Single taps do not fire SOS; require full 3-second hold to prevent accidental pocket triggers.
  };

  const triggerDispatch = async (
    userCoords: { lat: number; lng: number },
    accuracy: number | null,
    resolvedSource: GpsCoordSource = 'live_gps',
    trailNameContext?: string
  ) => {
    setCoords(userCoords);
    setGpsAccuracy(accuracy ? Math.round(accuracy) : null);
    setCoordSource(resolvedSource);
    setDispatchStatus('dispatching');

    const liveTelemetry = await readLiveDeviceTelemetry(accuracy);
    setTelemetry(liveTelemetry);

    const destinationPhone = getTargetPhoneNumber();
    const mapsLink = `https://www.google.com/maps?q=${userCoords.lat},${userCoords.lng}`;
    const sosTypeLabels: Record<SosSeverityType, string> = {
      critical: 'CRITICAL EMERGENCY',
      medical: 'MEDICAL EMERGENCY',
      accident_landslide: 'ACCIDENT / LANDSLIDE',
      stranded_lost: 'STRANDED / FOREST TRAIL',
    };

    const activeTrailLabel = trailNameContext || getCachedActiveTrailSession()?.trailName;

    const formattedPayload = [
      `🚨 CAMGO ${sosTypeLabels[sosType]} ALERT 🚨`,
      `Name: ${emergencyCard.fullLegalName || 'Highland Visitor'}${
        emergencyCard.preferredName ? ` (${emergencyCard.preferredName})` : ''
      }`,
      activeTrailLabel ? `🥾 Active Trail: ${activeTrailLabel}` : null,
      `DOB: ${emergencyCard.dateOfBirth || 'N/A'} | Blood: ${
        emergencyCard.bloodType || 'Unknown'
      }`,
      emergencyCard.severeAllergies ? `⚠️ Allergies: ${emergencyCard.severeAllergies}` : null,
      emergencyCard.chronicConditions
        ? `🏥 Conditions: ${emergencyCard.chronicConditions}`
        : null,
      emergencyCard.currentMedications
        ? `💊 Current Meds: ${emergencyCard.currentMedications}`
        : null,
      `📍 GPS (${resolvedSource}): ${userCoords.lat.toFixed(6)}, ${userCoords.lng.toFixed(6)}${
        accuracy ? ` (±${Math.round(accuracy)}m)` : ''
      }`,
      `🔋 Battery: ${liveTelemetry.batteryPercent ?? 'N/A'}%${
        liveTelemetry.isCharging ? ' (Charging)' : ''
      } | 📶 ${liveTelemetry.signalLabel}`,
      `🗺️ Live Map: ${mapsLink}`,
      `📞 Target ICE: ${destinationPhone || '999'}`,
      `⏱️ Dispatched: ${new Date().toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })}`,
    ]
      .filter(Boolean)
      .join('\n');

    setDispatchedPayload(formattedPayload);

    // Build native SMS & WhatsApp deep links
    const smsUrl = buildSmsUrl(destinationPhone, formattedPayload);
    const waUrl = destinationPhone ? buildWhatsAppUrl(destinationPhone, formattedPayload) : '';

    // Programmatically dispatch BOTH WhatsApp and Native SMS automatically on SOS trigger
    if (destinationPhone && typeof document !== 'undefined') {
      const fireAnchor = (href: string, newTab: boolean) => {
        const a = document.createElement('a');
        a.href = href;
        if (newTab) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        window.setTimeout(() => a.remove(), 180);
      };
      if (waUrl) fireAnchor(waUrl, true);
      window.setTimeout(() => fireAnchor(smsUrl, false), 250);
    }

    const userHandle =
      firebaseService.getCurrentUser()?.displayName ||
      emergencyCard.preferredName ||
      emergencyCard.fullLegalName ||
      'Highland Visitor';

    try {
      const outcome = await dispatchSos({
        lat: userCoords.lat,
        lng: userCoords.lng,
        accuracy,
        userHandle,
        sosType,
        severity: sosType === 'critical' || sosType === 'medical' ? 'critical' : 'high',
        recipientPhone: destinationPhone || '999',
        emergencyCard,
        trailName: activeTrailLabel,
        trailSessionId: activeTrailSession?.id,
        triggerSource: 'widget',
        coordSource: resolvedSource,
        telemetry: liveTelemetry,
      });

      setBgSyncRegistered(outcome.backgroundSyncRegistered);

      if (outcome.outcome === 'queued_offline') {
        setDispatchStatus('queued_offline');
        return;
      }

      setDispatchStatus('success');

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('emergency-sos-dispatched', {
            detail: {
              id: outcome.packet.id,
              recipientPhone: destinationPhone || '999',
              coordinates: userCoords,
              dispatchedAt: outcome.packet.timestamp,
            },
          })
        );
      }
    } catch (e: unknown) {
      console.warn('SOS dispatch fallback notice:', e);
      setDispatchStatus('queued_offline');
    }
  };

  const handleNativeShare = async () => {
    if (!dispatchedPayload) return;
    try {
      if (navigator.share) {
        await navigator.share({
          title: '🚨 EMERGENCY SOS - Cameron Highlands',
          text: dispatchedPayload,
          url: coords ? `https://www.google.com/maps?q=${coords.lat},${coords.lng}` : undefined,
        });
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        console.warn('Share error:', err);
      }
    }
  };

  const handleCopyPayload = () => {
    if (dispatchedPayload) {
      navigator.clipboard.writeText(dispatchedPayload);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 2500);
    }
  };

  const getHotlineStyle = (category: HotlineItem['category']) => {
    switch (category) {
      case 'sos':
        return {
          card: 'bg-[#2a1114] border-red-500/35 hover:border-red-400/55',
          iconWrap: 'bg-red-500/20 border-red-400/30',
          icon: <ShieldAlert className="w-5 h-5 text-red-400" />,
          cta: 'bg-red-600 hover:bg-red-500 text-white shadow-red-950/60',
          ctaLabel: 'Call 999',
          ctaLabelBm: 'Panggil 999',
        };
      case 'fire':
        return {
          card: 'bg-[#231a0d] border-amber-500/35 hover:border-amber-400/55',
          iconWrap: 'bg-amber-500/20 border-amber-400/30',
          icon: <Flame className="w-5 h-5 text-amber-400" />,
          cta: 'bg-amber-700 hover:bg-amber-600 text-white shadow-amber-950/60',
          ctaLabel: 'Call',
          ctaLabelBm: 'Panggil',
        };
      case 'hospital':
        return {
          card: 'bg-[#0d241c] border-emerald-500/35 hover:border-emerald-400/55',
          iconWrap: 'bg-emerald-500/20 border-emerald-400/30',
          icon: <Hospital className="w-5 h-5 text-emerald-400" />,
          cta: 'bg-emerald-700 hover:bg-emerald-600 text-white shadow-emerald-950/60',
          ctaLabel: 'Call',
          ctaLabelBm: 'Panggil',
        };
      case 'police':
        return {
          card: 'bg-[#0f1d2b] border-sky-500/35 hover:border-sky-400/55',
          iconWrap: 'bg-sky-500/20 border-sky-400/30',
          icon: <Shield className="w-5 h-5 text-sky-400" />,
          cta: 'bg-sky-700 hover:bg-sky-600 text-white shadow-sky-950/60',
          ctaLabel: 'Call',
          ctaLabelBm: 'Panggil',
        };
    }
  };

  const activeDestinationPhone = getTargetPhoneNumber();
  const currentSmsUrl = dispatchedPayload
    ? buildSmsUrl(activeDestinationPhone, dispatchedPayload)
    : '#';
  const currentWhatsAppUrl = dispatchedPayload
    ? buildWhatsAppUrl(activeDestinationPhone, dispatchedPayload)
    : '#';

  const validCachedGps = isRealCachedGps(cachedMapGps) ? cachedMapGps : null;
  const displayLat = coords?.lat ?? validCachedGps?.lat ?? null;
  const displayLng = coords?.lng ?? validCachedGps?.lng ?? null;
  const displayLocationName = activeTrailSession?.trailName
    ? activeTrailSession.trailName
    : liveGpsStatus === 'live'
    ? language === 'bm'
      ? 'Lokasi GPS Langsung'
      : 'Live GPS Location'
    : liveGpsStatus === 'locating'
    ? language === 'bm'
      ? 'Mendapatkan lokasi GPS langsung...'
      : 'Acquiring live GPS...'
    : validCachedGps
    ? language === 'bm'
      ? 'Lokasi GPS Terakhir Diketahui'
      : 'Last Known GPS Location'
    : language === 'bm'
    ? 'Lokasi tidak tersedia — aktifkan GPS'
    : 'Location unavailable — enable GPS';

  const openIceEditor = () => {
    setIsOpen(false);
    window.dispatchEvent(new CustomEvent('open-emergency-card'));
  };

  return (
    <>
      {/* Preserved hidden/desktop trigger button */}
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Open Emergency SOS Hotlines & Native GPS Dispatch"
        className="group relative hidden h-11 w-11 sm:w-auto p-3.5 rounded-full bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-500 text-white font-bold text-xs shadow-2xl shadow-red-950/90 border border-red-400/40 active:scale-95 transition-transform cursor-pointer items-center justify-center gap-2"
        title="Emergency SOS 999 & Native SMS Protocol Dispatch"
      >
        <span className="absolute -top-1 -right-1 flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-80" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500 border border-stone-950" />
        </span>
        <PhoneCall className="w-4 h-4 shrink-0 text-white animate-bounce" />
        <span className="hidden sm:inline font-mono font-black tracking-wider uppercase">SOS 999</span>
      </button>

      {/* Full-Screen Emergency SOS Modal */}
      {shouldRender &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className={`fixed inset-0 z-[999] flex flex-col bg-[#08130f] overflow-hidden ${surfaceAnimClass}`}>
            <FullPageModalBackdrop modalId="sos" />
            <div className="relative z-10 w-full h-[100dvh] flex flex-col text-stone-100 overflow-hidden min-h-0">
              {/* Top Modal Header (Full-Width Edge-to-Edge) */}
              <header className="w-full shrink-0 border-b border-white/10 px-4 sm:px-6 py-3 bg-[#08130f]/95 backdrop-blur-md z-30">
                <div className="w-full max-w-2xl mx-auto">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1 flex-wrap">
                      <h3 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-lg text-white tracking-tight leading-snug whitespace-normal break-words">
                        Emergency SOS
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 border ${
                          isOnline
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                          }`}
                        />
                        {isOnline ? 'GPS ACTIVE · SIGNAL READY' : 'OFFLINE QUEUE · SMS READY'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      aria-label="Close Emergency SOS"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-400 mt-1.5 leading-snug whitespace-normal break-words">
                    {language === 'bm'
                      ? 'Bantuan segera, koordinat GPS & talian penyelamat rasmi Cameron Highlands'
                      : 'Instant help, GPS coordinates & official Cameron Highlands rescue contacts'}
                  </p>
                </div>
              </header>

              {/* Scrollable Content Body */}
              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y scroll-smooth"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                <div className="w-full max-w-2xl mx-auto px-4 py-3.5 space-y-3.5">
                {/* 1. Red GPS & Press/Hold SOS Dispatch Box */}
                <section
                  aria-label="Live GPS and SOS Dispatch"
                  className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-b from-[#2c1114] to-[#1a0a0c] border border-red-500/45 shadow-xl shadow-red-950/40 space-y-3"
                >
                  {/* Offline & Sync Status Banners */}
                  {!isOnline && (
                    <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center gap-2 text-[11px] text-amber-200">
                      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="leading-snug">
                        {language === 'bm'
                          ? 'Tiada isyarat: SOS disimpan dalam IndexedDB & dihantar automatik apabila isyarat kembali.'
                          : 'Offline Mode: SOS saves locally to IndexedDB & auto-transmits when signal returns.'}
                      </span>
                    </div>
                  )}

                  {lastSyncedSummary && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-start justify-between gap-2 text-xs text-emerald-100">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold text-emerald-200">
                            {language === 'bm'
                              ? 'Isyarat Dikesan: SOS Berjaya Dihantar!'
                              : 'Signal Restored: Queued SOS Transmitted!'}
                          </div>
                          <div className="text-[11px] text-emerald-300/90 mt-0.5">
                            {new Date(lastSyncedSummary.syncedAt).toLocaleTimeString('en-MY', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={dismissSyncedConfirmation}
                        className="p-1 rounded-lg hover:bg-emerald-500/20 text-emerald-300 cursor-pointer shrink-0"
                        aria-label="Dismiss sync confirmation"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {queuedCount > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-500/50 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                          <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
                          <span>
                            {queuedCount} SOS queued ({queuedPackets[0]?.attempts ? `Retry #${queuedPackets[0].attempts}` : bgSyncRegistered ? 'SW Sync armed' : 'Auto-retry'})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => retrySyncNow(true)}
                          disabled={!isOnline || isSyncing}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/40 text-amber-100 font-bold text-[11px] cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Location & Coordinates Readout */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <MapPin className={`w-4 h-4 shrink-0 mt-0.5 ${liveGpsStatus === 'live' ? 'text-emerald-400' : 'text-red-400'}`} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white leading-snug">
                          {language === 'bm' ? 'Lokasi Anda' : 'Your Location'}: {displayLocationName}
                        </div>
                        <div className="text-[11px] text-stone-300/90 mt-0.5 font-mono flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          {displayLat !== null && displayLng !== null ? (
                            <>
                              <span>
                                Lat: {displayLat.toFixed(5)}° · Lon: {displayLng.toFixed(5)}°
                              </span>
                              {gpsAccuracy !== null && (
                                <span className="text-stone-400">(±{gpsAccuracy}m)</span>
                              )}
                              <span
                                className={`font-sans font-semibold ${
                                  liveGpsStatus === 'live' ? 'text-emerald-300' : 'text-amber-300'
                                }`}
                              >
                                · {liveGpsStatus === 'live'
                                  ? language === 'bm'
                                    ? 'GPS Langsung'
                                    : 'Live GPS'
                                  : language === 'bm'
                                  ? 'Tersimpan'
                                  : 'Cached'}
                              </span>
                            </>
                          ) : (
                            <span className="font-sans text-amber-300">
                              {gpsErrorMsg ||
                                (language === 'bm'
                                  ? 'Menunggu isyarat GPS peranti...'
                                  : 'Waiting for device GPS signal...')}
                            </span>
                          )}
                        </div>
                        {displayLat !== null && displayLng !== null && gpsErrorMsg && (
                          <div className="text-[10px] text-amber-300/90 mt-0.5 leading-snug">
                            {gpsErrorMsg}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Refresh GPS + Subtle Telemetry Pill */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => refreshLiveGps(true)}
                        disabled={liveGpsStatus === 'locating'}
                        title={language === 'bm' ? 'Muat semula lokasi GPS' : 'Refresh live GPS location'}
                        aria-label={language === 'bm' ? 'Muat semula lokasi GPS' : 'Refresh live GPS location'}
                        className="p-1.5 rounded-lg bg-black/35 hover:bg-black/55 border border-white/15 text-stone-200 hover:text-white disabled:opacity-60 cursor-pointer transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            liveGpsStatus === 'locating' ? 'animate-spin text-emerald-400' : ''
                          }`}
                        />
                      </button>

                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/35 border border-white/10 text-[10px] font-mono text-stone-300 shrink-0">
                        {telemetry?.isCharging ? (
                          <BatteryCharging className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Battery className="w-3 h-3 text-amber-300" />
                        )}
                        <span>
                          {telemetry?.batteryPercent != null ? `${telemetry.batteryPercent}%` : 'Ready'}
                        </span>
                        {coordSource && (
                          <span className="text-[9px] text-stone-400 uppercase hidden sm:inline">
                            · {coordSource}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Primary Press & Hold / Tap SOS CTA */}
                  {dispatchStatus === 'idle' && (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onPointerDown={startHoldSos}
                        onPointerUp={clearHoldTimer}
                        onPointerLeave={clearHoldTimer}
                        onPointerCancel={clearHoldTimer}
                        onClick={handleSosButtonClick}
                        className="relative w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#dc2626] via-[#ef4444] to-[#b91c1c] hover:brightness-110 text-white shadow-[0_0_24px_rgba(239,68,68,0.35)] border border-red-300/40 active:scale-[0.99] transition-all cursor-pointer overflow-hidden text-center"
                      >
                        {holdProgress > 0 && (
                          <div
                            className="absolute inset-y-0 left-0 bg-white/25 transition-none pointer-events-none"
                            style={{ width: `${holdProgress}%` }}
                          />
                        )}
                        <div className="relative z-10 flex flex-col items-center justify-center">
                          <div className="flex items-center justify-center gap-2 font-extrabold text-sm tracking-wide uppercase">
                            <Radio className="w-4 h-4 text-white animate-pulse shrink-0" />
                            <span>
                              {holdProgress > 0
                                ? language === 'bm'
                                  ? `TAHAN ${Math.max(1, Math.ceil(((100 - holdProgress) / 100) * 3))}s UNTUK SOS...`
                                  : `HOLD ${Math.max(1, Math.ceil(((100 - holdProgress) / 100) * 3))}s TO SEND SOS...`
                                : language === 'bm'
                                ? 'TEKAN & TAHAN 3s UNTUK HANTAR SOS'
                                : 'PRESS & HOLD 3s TO SEND SOS'}
                            </span>
                          </div>
                          <span className="text-[10px] text-red-100/95 font-medium mt-0.5">
                            {language === 'bm'
                              ? 'Menghantar lokasi GPS tepat anda ke pasukan penyelamat & kenalan ICE'
                              : 'Prevents accidental pocket triggers · Sends GPS + alerts rescue & ICE contacts'}
                          </span>
                        </div>
                      </button>

                      <div className="flex justify-center">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] text-stone-300">
                          {isOnline ? (
                            <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <WifiOff className="w-3 h-3 text-amber-400 shrink-0" />
                          )}
                          <span>
                            {language === 'bm'
                              ? 'Berfungsi Luar Talian — Auto-hantar melalui SMS jika data lemah'
                              : 'Works Offline — Auto-sends via SMS if cellular data is weak'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {(dispatchStatus === 'locating' || dispatchStatus === 'dispatching') && (
                    <div className="p-3.5 rounded-xl bg-black/45 border border-red-400/45 flex items-center justify-center gap-3 text-xs text-red-100">
                      <Loader2 className="w-4 h-4 animate-spin text-red-400 shrink-0" />
                      <span>
                        {dispatchStatus === 'locating'
                          ? 'Capturing exact GPS coordinates via Geolocation API...'
                          : isOnline
                          ? 'Transmitting SOS & opening native messaging...'
                          : 'Saving SOS packet to IndexedDB & registering sync-sos...'}
                      </span>
                    </div>
                  )}

                  {dispatchStatus === 'queued_offline' && (
                    <div className="p-3.5 rounded-xl bg-[#0d1c16] border border-amber-500/60 space-y-2.5">
                      <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                        <WifiOff className="w-4 h-4 shrink-0" />
                        <span>
                          {language === 'bm'
                            ? 'Mod Luar Talian: SOS disimpan setempat untuk penghantaran automatik.'
                            : 'Offline Mode: SOS saved locally. Will auto-transmit when signal returns.'}
                        </span>
                      </div>

                      {coords && (
                        <div className="text-xs font-mono text-stone-300 bg-black/40 p-2 rounded-lg border border-white/5 flex items-center justify-between">
                          <span>GPS: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}</span>
                          {gpsAccuracy && <span className="text-[10px] text-amber-400">±{gpsAccuracy}m</span>}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={currentSmsUrl}
                          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Try Native SMS</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => retrySyncNow(true)}
                          disabled={!isOnline || isSyncing}
                          className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                          <span>{isSyncing ? 'Syncing...' : 'Retry Transmit'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDispatchStatus('idle')}
                        className="text-[11px] text-stone-400 hover:text-white underline cursor-pointer block text-center w-full"
                      >
                        Send another / Update GPS pin
                      </button>
                    </div>
                  )}

                  {dispatchStatus === 'success' && (
                    <div className="p-3.5 rounded-xl bg-[#0d1c16] border border-emerald-500/50 space-y-2.5">
                      <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Smart SOS Dispatched via WhatsApp, Native SMS &amp; Rescue Grid!</span>
                      </div>

                      {coords && (
                        <div className="text-xs space-y-1 font-mono text-stone-300 bg-black/40 p-2.5 rounded-lg border border-white/5">
                          <div className="flex items-center justify-between">
                            <span>GPS: {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}</span>
                            {gpsAccuracy && <span className="text-[10px] text-emerald-400">±{gpsAccuracy}m</span>}
                          </div>
                          <a
                            href={`https://www.google.com/maps?q=${coords.lat},${coords.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] text-sky-400 hover:underline flex items-center gap-1"
                          >
                            <Navigation className="w-3 h-3 shrink-0" />
                            <span>View live pin on Google Maps</span>
                          </a>
                        </div>
                      )}

                      <div className="space-y-2">
                        <a
                          href={currentSmsUrl}
                          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span>Launch Native Phone Messages (sms: protocol)</span>
                        </a>

                        <div className="grid grid-cols-2 gap-2">
                          <a
                            href={currentWhatsAppUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>

                          <a
                            href={`tel:${getCleanPhoneForUrl(activeDestinationPhone || '999')}`}
                            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Direct Call</span>
                          </a>
                        </div>

                        <div className="flex gap-2">
                          {canShare && (
                            <button
                              type="button"
                              onClick={handleNativeShare}
                              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-stone-200 text-xs font-semibold transition-colors cursor-pointer border border-white/10"
                            >
                              <Share2 className="w-3.5 h-3.5 text-sky-400" />
                              <span>Native Share</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleCopyPayload}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-stone-200 text-xs font-semibold transition-colors cursor-pointer border border-white/10"
                          >
                            {copiedPayload ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="text-emerald-400 font-bold">Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-stone-300" />
                                <span>Copy Message</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDispatchStatus('idle')}
                        className="text-[11px] text-stone-400 hover:text-white underline cursor-pointer block text-center w-full pt-0.5"
                      >
                        Recalibrate GPS coordinates &amp; re-send
                      </button>
                    </div>
                  )}

                  {/* Select Emergency Type Pills */}
                  <div className="space-y-2 pt-0.5">
                    <div className="text-xs font-bold text-white">
                      {language === 'bm' ? 'Pilih Jenis Kecemasan' : 'Select Emergency Type'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          {
                            id: 'medical' as const,
                            labelEn: 'Medical',
                            labelBm: 'Perubatan',
                            icon: <HeartPulse className="w-3.5 h-3.5 text-rose-300" />,
                          },
                          {
                            id: 'stranded_lost' as const,
                            labelEn: 'Lost / Stranded',
                            labelBm: 'Tersesat',
                            icon: <Mountain className="w-3.5 h-3.5 text-amber-300" />,
                          },
                          {
                            id: 'accident_landslide' as const,
                            labelEn: 'Accident / Landslide',
                            labelBm: 'Kemalangan / Tanah Runtuh',
                            icon: <CarFront className="w-3.5 h-3.5 text-red-300" />,
                          },
                          {
                            id: 'critical' as const,
                            labelEn: 'Other Urgent Help',
                            labelBm: 'Bantuan Segera Lain',
                            icon: <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />,
                          },
                        ]
                      ).map((opt) => {
                        const active = sosType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSosType(opt.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? 'bg-red-500/30 border-red-400 text-white shadow-sm'
                                : 'bg-black/35 border-white/15 text-stone-200 hover:border-white/30'
                            }`}
                          >
                            {opt.icon}
                            <span>{language === 'bm' ? opt.labelBm : opt.labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* 2. In Case of Emergency (ICE) Contact Card */}
                <section
                  aria-label="In Case of Emergency Contacts"
                  className="p-3.5 rounded-2xl bg-[#0d1c16] border border-white/10 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="no-mobile-clamp text-xs font-bold text-white">
                      {language === 'bm'
                        ? 'Kenalan Kecemasan (ICE)'
                        : 'In Case of Emergency (ICE) Contact'}
                    </h4>
                    <button
                      type="button"
                      onClick={openIceEditor}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-300 hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3 text-stone-400" />
                      <span>{language === 'bm' ? 'Sunting' : 'Edit'}</span>
                    </button>
                  </div>

                  <div className="rounded-xl overflow-hidden border border-white/10 divide-y divide-white/10 bg-[#12241d]">
                    {/* ICE 1 Row */}
                    <button
                      type="button"
                      onClick={() => setSelectedTarget('primary')}
                      className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        selectedTarget === 'primary'
                          ? 'bg-emerald-500/10 text-white'
                          : 'text-stone-300 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <User className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="truncate font-semibold">
                          ICE 1: {emergencyCard.primaryContact?.name || 'Primary Contact'}{' '}
                          <span className="font-mono text-stone-300">
                            ({emergencyCard.designatedSosNumber || emergencyCard.primaryContact?.phone || 'Not set'})
                          </span>
                        </span>
                      </div>
                      {selectedTarget === 'primary' && (
                        <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                          Active
                        </span>
                      )}
                    </button>

                    {/* ICE 2 Row */}
                    <button
                      type="button"
                      onClick={() => {
                        if (emergencyCard.secondaryContact?.phone) {
                          setSelectedTarget('secondary');
                        } else {
                          openIceEditor();
                        }
                      }}
                      className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        selectedTarget === 'secondary'
                          ? 'bg-emerald-500/10 text-white'
                          : 'text-stone-300 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <User className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="truncate">
                          {emergencyCard.secondaryContact?.phone ? (
                            <>
                              <span className="font-semibold">
                                ICE 2: {emergencyCard.secondaryContact.name || 'Backup Contact'}
                              </span>{' '}
                              <span className="font-mono text-stone-300">
                                ({emergencyCard.secondaryContact.phone})
                              </span>
                            </>
                          ) : (
                            <span className="text-stone-400">
                              ICE 2: Backup Contact (Tap to Add)
                            </span>
                          )}
                        </span>
                      </div>
                      {selectedTarget === 'secondary' && (
                        <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                          Active
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Compact Medical Snapshot Line */}
                  {(emergencyCard.bloodType ||
                    emergencyCard.severeAllergies ||
                    emergencyCard.chronicConditions) && (
                    <div className="text-[10px] text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                      <span>
                        Cardholder: <strong className="text-stone-200">{emergencyCard.fullLegalName}</strong>
                      </span>
                      <span className="text-red-300 font-semibold">
                        Blood: {emergencyCard.bloodType || 'Unknown'}
                      </span>
                      {emergencyCard.severeAllergies && (
                        <span className="text-rose-300 truncate max-w-full">
                          Allergies: {emergencyCard.severeAllergies}
                        </span>
                      )}
                    </div>
                  )}
                </section>

                {/* 3. OFFICIAL EMERGENCY HOTLINES (24/7) */}
                <section aria-label="Official Emergency Hotlines" className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-200">
                      {language === 'bm'
                        ? 'TALIAN KECEMASAN RASMI (24/7)'
                        : 'OFFICIAL EMERGENCY HOTLINES (24/7)'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-stone-300">
                      <Phone className="w-2.5 h-2.5 text-emerald-400" />
                      <span>{language === 'bm' ? 'Tekan untuk Panggil' : 'Tap to Call Instantly'}</span>
                    </span>
                  </div>

                  <div className="space-y-2">
                    {EMERGENCY_HOTLINES.map((hotline) => {
                      const style = getHotlineStyle(hotline.category);
                      return (
                        <div
                          key={hotline.id}
                          className={`p-3 rounded-2xl border transition-colors flex items-center justify-between gap-2.5 ${style.card}`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${style.iconWrap}`}
                            >
                              {style.icon}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h4 className="no-mobile-clamp font-bold text-sm text-white truncate">
                                {language === 'bm' ? hotline.nameBm : hotline.name}
                              </h4>
                              <p className="text-[11px] text-stone-300/90 truncate mt-0.5">
                                {language === 'bm' ? hotline.descriptionBm : hotline.description}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handleCopy(hotline.id, hotline.number, e)}
                              className="p-2 rounded-lg bg-black/25 hover:bg-black/45 border border-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer"
                              title={`Copy ${hotline.number}`}
                              aria-label={`Copy ${hotline.number}`}
                            >
                              {copiedId === hotline.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <a
                              href={`tel:${hotline.tel}`}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs shadow-md transition-all active:scale-95 ${style.cta}`}
                            >
                              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                              <span>{language === 'bm' ? style.ctaLabelBm : style.ctaLabel}</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Foreigner Government Hospital Fee Reference */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-foreigner-medical-charges'))}
                  className="w-full p-3 rounded-2xl bg-[#0d1c16] hover:bg-[#13261f] border border-white/10 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
                      <Hospital className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {language === 'bm'
                          ? 'Caj Rawatan Bukan Warganegara (Hospital Kerajaan)'
                          : "Government Hospitals' Charges for Foreigners"}
                      </div>
                      <div className="text-[10px] text-stone-400 truncate">
                        Fees Act (Medical) 1951 · Schedule FA, FB, FC &amp; Cardiology
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-bold shrink-0">
                    {language === 'bm' ? 'Lihat Caj' : 'View Fees'}
                  </span>
                </button>

                {/* Highlands Guidance Tip Box */}
                <div className="p-3 rounded-2xl bg-[#0d1c16] border border-white/10 flex items-start gap-2.5 text-[11px] text-stone-300 leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    {language === 'bm'
                      ? 'Tip: Di kawasan tiada isyarat, cuba bergerak ke kawasan lapang atau terus ke balai polis atau balai bomba berhampiran.'
                      : 'Tip: In areas with zero signal, try moving to an open ridge or head to the nearest police station or fire post.'}
                  </span>
                </div>

                {/* Bottom Close Button */}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-full py-3 rounded-xl bg-[#10201a] hover:bg-[#162c24] border border-white/15 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {language === 'bm' ? 'Tutup Panel Kecemasan' : 'Close Emergency Panel'}
                </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
