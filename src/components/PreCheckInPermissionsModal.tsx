import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  Bell,
  CheckCircle2,
  Database,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sun,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import type { Language } from '../types';
import {
  SKIP_PERM_INTRO_KEY,
  STRICT_SAFETY_ACCURACY_M,
} from '../utils/trailCheckInSafety';
import {
  PRECISE_LOCATION_WARN_ACCURACY_M,
} from '../utils/trailLocationService';
import {
  probeOfflineStorageHealth,
  safeLocalGet,
  safeLocalSet,
} from '../utils/safeStorage';

export type PermStatusTone = 'ready' | 'warn' | 'blocked' | 'unsupported';

export interface PreCheckInPermissionsSnapshot {
  gpsStatus: PermStatusTone;
  gpsAccuracyM: number | null;
  notifStatus: PermStatusTone;
  motionStatus: PermStatusTone;
  wakeLockStatus: PermStatusTone;
  storageStatus: PermStatusTone;
  storageNote?: string;
}

interface PreCheckInPermissionsModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
  onProceedCheckIn: (snapshot: PreCheckInPermissionsSnapshot) => void;
  initialGpsFix?: { lat: number; lng: number; accuracy: number | null } | null;
  onGpsFixAcquired?: (fix: { lat: number; lng: number; accuracy: number | null; altitude: number | null }) => void;
}

function toneBadgeClasses(tone: PermStatusTone): string {
  switch (tone) {
    case 'ready':
      return 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300';
    case 'warn':
      return 'bg-amber-950/80 border-amber-400/55 text-amber-200';
    case 'blocked':
      return 'bg-rose-950/80 border-rose-500/60 text-rose-200';
    default:
      return 'bg-stone-900 border-stone-600/50 text-stone-300';
  }
}

function toneLabel(tone: PermStatusTone, isBm: boolean): string {
  switch (tone) {
    case 'ready':
      return isBm ? 'Sedia' : 'Ready';
    case 'warn':
      return isBm ? 'Perlu Ketik / Lemah' : 'Needs Tap / Weak';
    case 'blocked':
      return isBm ? 'Disekat' : 'Blocked';
    default:
      return isBm ? 'Pilihan / Tidak Disokong' : 'Optional / Unsupported';
  }
}

function rowBorderClasses(tone: PermStatusTone): string {
  switch (tone) {
    case 'ready':
      return 'border-emerald-500/35 bg-emerald-950/20';
    case 'warn':
      return 'border-amber-400/40 bg-amber-950/20';
    case 'blocked':
      return 'border-rose-500/50 bg-rose-950/25';
    default:
      return 'border-white/10 bg-stone-900/60';
  }
}

function StatusIcon({ tone }: { tone: PermStatusTone }) {
  if (tone === 'ready') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (tone === 'warn') return <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />;
  if (tone === 'blocked') return <XCircle className="w-4 h-4 text-rose-400 shrink-0" />;
  return <ShieldCheck className="w-4 h-4 text-stone-400 shrink-0" />;
}

/**
 * Helper used when a returning hiker checked "Don't show full tips again":
 * silently verifies whether GPS is already granted with usable accuracy.
 */
export async function checkShouldBypassPermIntroModal(): Promise<boolean> {
  if (safeLocalGet(SKIP_PERM_INTRO_KEY) !== '1') return false;
  if (typeof navigator === 'undefined' || !navigator.geolocation) return false;
  try {
    if ('permissions' in navigator && navigator.permissions?.query) {
      const st = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
      if (st.state !== 'granted') return false;
    } else {
      return false;
    }
  } catch {
    return false;
  }
  return true;
}

export const PreCheckInPermissionsModal: React.FC<PreCheckInPermissionsModalProps> = ({
  isOpen,
  language,
  onClose,
  onProceedCheckIn,
  initialGpsFix,
  onGpsFixAcquired,
}) => {
  const isBm = language === 'bm';

  const [gpsStatus, setGpsStatus] = useState<PermStatusTone>('warn');
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);

  const [notifStatus, setNotifStatus] = useState<PermStatusTone>('warn');
  const [notifBusy, setNotifBusy] = useState(false);

  const [motionStatus, setMotionStatus] = useState<PermStatusTone>('warn');
  const [motionBusy, setMotionBusy] = useState(false);

  const [wakeLockStatus, setWakeLockStatus] = useState<PermStatusTone>('unsupported');
  const [storageStatus, setStorageStatus] = useState<PermStatusTone>('warn');
  const [storageNote, setStorageNote] = useState<string | undefined>(undefined);

  const [enableAllBusy, setEnableAllBusy] = useState(false);
  const [skipIntro, setSkipIntro] = useState<boolean>(
    () => safeLocalGet(SKIP_PERM_INTRO_KEY) === '1'
  );

  // Sync passive states and probe offline storage whenever modal opens
  useEffect(() => {
    if (!isOpen) return;

    // 1. Seed GPS status if parent already has a live fix
    if (initialGpsFix && typeof initialGpsFix.accuracy === 'number') {
      const acc = Math.round(initialGpsFix.accuracy);
      setGpsAccuracyM(acc);
      setGpsStatus(
        acc <= STRICT_SAFETY_ACCURACY_M
          ? 'ready'
          : acc <= PRECISE_LOCATION_WARN_ACCURACY_M
          ? 'warn'
          : 'blocked'
      );
    } else if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unsupported');
    } else if ('permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((res) => {
          if (res.state === 'denied') setGpsStatus('blocked');
          else if (res.state === 'granted') setGpsStatus('warn'); // still prompt fresh fix
        })
        .catch(() => {});
    }

    // 2. Notification permission
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
    } else if (Notification.permission === 'granted') {
      setNotifStatus('ready');
    } else if (Notification.permission === 'denied') {
      setNotifStatus('blocked');
    } else {
      setNotifStatus('warn');
    }

    // 3. Motion & Fall Sensor
    const DME =
      typeof window !== 'undefined' ? (window as any).DeviceMotionEvent : undefined;
    if (!DME) {
      setMotionStatus('unsupported');
    } else if (typeof DME.requestPermission === 'function') {
      setMotionStatus('warn');
    } else {
      // Android / desktop Chromium auto-grants DeviceMotionEvent when present
      setMotionStatus('ready');
    }

    // 4. Screen Wake Lock capability
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      setWakeLockStatus('ready');
    } else {
      setWakeLockStatus('unsupported');
    }

    // 5. Offline Storage read/write probe (IndexedDB + localStorage)
    let cancelled = false;
    void probeOfflineStorageHealth().then((probe) => {
      if (cancelled) return;
      if (probe.localStorageOk && probe.indexedDbOk) {
        setStorageStatus('ready');
        setStorageNote(undefined);
      } else if (probe.localStorageOk || probe.indexedDbOk) {
        setStorageStatus('warn');
        setStorageNote(
          isBm
            ? 'Sebahagian storan luar talian terhad (mungkin mod Peribadi/Incognito). Simpanan memori aktif.'
            : 'Partial offline storage available (possible Private/Incognito mode). Memory backup active.'
        );
      } else {
        setStorageStatus('blocked');
        setStorageNote(
          isBm
            ? 'Mod Incognito / storan penuh dikesan. Data disimpan sementara dalam memori sahaja.'
            : 'Incognito mode or full storage detected. Data is buffered in memory only.'
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialGpsFix, isBm]);

  const requestGps = useCallback(async (): Promise<PermStatusTone> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unsupported');
      return 'unsupported';
    }
    setGpsBusy(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 10000,
        });
      });
      const acc =
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;
      setGpsAccuracyM(acc);
      onGpsFixAcquired?.({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: acc,
        altitude:
          typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
            ? Math.round(pos.coords.altitude)
            : null,
      });
      const tone: PermStatusTone =
        acc === null
          ? 'ready'
          : acc < STRICT_SAFETY_ACCURACY_M
          ? 'ready'
          : acc <= PRECISE_LOCATION_WARN_ACCURACY_M
          ? 'warn'
          : 'blocked';
      setGpsStatus(tone);
      return tone;
    } catch (err: any) {
      if (err?.code === 1) {
        setGpsStatus('blocked');
        return 'blocked';
      }
      setGpsStatus('warn');
      return 'warn';
    } finally {
      setGpsBusy(false);
    }
  }, [onGpsFixAcquired]);

  const requestNotifications = useCallback(async (): Promise<PermStatusTone> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
      return 'unsupported';
    }
    setNotifBusy(true);
    try {
      const res = await Notification.requestPermission();
      const tone: PermStatusTone =
        res === 'granted' ? 'ready' : res === 'denied' ? 'blocked' : 'warn';
      setNotifStatus(tone);
      return tone;
    } catch {
      setNotifStatus('warn');
      return 'warn';
    } finally {
      setNotifBusy(false);
    }
  }, []);

  const requestMotion = useCallback(async (): Promise<PermStatusTone> => {
    const DME =
      typeof window !== 'undefined' ? (window as any).DeviceMotionEvent : undefined;
    if (!DME) {
      setMotionStatus('unsupported');
      return 'unsupported';
    }
    if (typeof DME.requestPermission !== 'function') {
      setMotionStatus('ready');
      return 'ready';
    }
    setMotionBusy(true);
    try {
      const state = await DME.requestPermission();
      const tone: PermStatusTone =
        state === 'granted' ? 'ready' : state === 'denied' ? 'blocked' : 'warn';
      setMotionStatus(tone);
      return tone;
    } catch {
      setMotionStatus('warn');
      return 'warn';
    } finally {
      setMotionBusy(false);
    }
  }, []);

  const handleEnableAll = async () => {
    setEnableAllBusy(true);
    try {
      // Request Motion & Notifications right inside the gesture chain alongside GPS
      await requestGps();
      await requestNotifications();
      await requestMotion();
    } finally {
      setEnableAllBusy(false);
    }
  };

  const handleSkipChange = (checked: boolean) => {
    setSkipIntro(checked);
    safeLocalSet(SKIP_PERM_INTRO_KEY, checked ? '1' : '0');
  };

  // Start button unlocks once GPS permission/fix is usable (ready or warn-with-fix).
  // Hard-blocks only if GPS is completely ungranted/denied without a fix.
  const isGpsGranted =
    gpsAccuracyM !== null || gpsStatus === 'ready';
  const hasOptionalWarnings =
    notifStatus !== 'ready' ||
    motionStatus !== 'ready' ||
    wakeLockStatus !== 'ready' ||
    storageStatus !== 'ready';

  const handleProceed = () => {
    // Opportunistically probe Wake Lock inside the check-in user gesture
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        (navigator as any).wakeLock
          .request('screen')
          .then((sentinel: any) => {
            setWakeLockStatus('ready');
            // Parent hook will re-acquire and own the persistent wake lock sentinel
            if (sentinel?.release) sentinel.release().catch(() => {});
          })
          .catch(() => {
            setWakeLockStatus('warn');
          });
      }
    } catch {
      // ignore unsupported wake lock
    }
    onProceedCheckIn({
      gpsStatus,
      gpsAccuracyM,
      notifStatus,
      motionStatus,
      wakeLockStatus,
      storageStatus,
      storageNote,
    });
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isBm ? 'Semakan Kebenaran & Kesediaan Pra-Daftar Masuk' : 'Pre-Check-In Permissions & Readiness'
      }
      className="fixed inset-0 z-[260] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-3xl bg-stone-950 border border-emerald-500/45 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-emerald-950 via-stone-950 to-teal-950 border-b border-emerald-500/30 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-heading font-black text-base sm:text-lg text-white leading-tight">
                {isBm
                  ? 'Kesediaan & Kebenaran Pra-Mendaki'
                  : 'Pre-Check-In Safety Readiness'}
              </h2>
              <p className="text-[11.5px] text-emerald-100/75 mt-0.5 leading-snug">
                {isBm
                  ? 'Aktifkan sensor & kebenaran penting sebelum memulakan jejak langsung.'
                  : 'Enable required sensors and alerts before your live trail beacon starts.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBm ? 'Tutup' : 'Close'}
            className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Rows */}
        <div className="p-3.5 sm:p-5 space-y-2.5 max-h-[65vh] overflow-y-auto">
          {/* 1. Precise GPS Location */}
          <div className={`p-3 rounded-2xl border space-y-2 ${rowBorderClasses(gpsStatus)}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                    <span>{isBm ? '1. Lokasi GPS Tepat' : '1. Precise GPS Location'}</span>
                    <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${toneBadgeClasses(gpsStatus)}`}>
                      {gpsAccuracyM !== null
                        ? `±${gpsAccuracyM}m`
                        : toneLabel(gpsStatus, isBm)}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-300 mt-0.5 leading-snug">
                    {gpsAccuracyM !== null && gpsAccuracyM > PRECISE_LOCATION_WARN_ACCURACY_M
                      ? isBm
                        ? 'Ketepatan lemah (>100m). Hidupkan "Lokasi Tepat / Precise Location" dalam tetapan telefon.'
                        : 'Weak accuracy (>100m). Turn ON "Precise Location" in your OS/browser settings.'
                      : gpsAccuracyM !== null && gpsAccuracyM >= STRICT_SAFETY_ACCURACY_M
                      ? isBm
                        ? 'Isyarat sederhana (35–100m). Bergerak ke kawasan terbuka untuk kunci GPS terbaik.'
                        : 'Moderate lock (35–100m). Step into open sky for tighter canopy tracking.'
                      : isBm
                      ? 'Diperlukan untuk beacon langsung & amaran terkeluar laluan.'
                      : 'Required for live beacon tracking and off-trail alerts.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={gpsBusy}
                onClick={() => void requestGps()}
                className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {gpsBusy
                  ? isBm
                    ? 'Mengesan...'
                    : 'Locating...'
                  : isBm
                  ? 'Aktifkan Lokasi'
                  : 'Enable Location'}
              </button>
            </div>
          </div>

          {/* 2. Notifications / Safety Alerts */}
          <div className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${rowBorderClasses(notifStatus)}`}>
            <div className="flex items-start gap-2 min-w-0">
              <Bell className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span>{isBm ? '2. Pemberitahuan & Amaran' : '2. Notifications / Safety Alerts'}</span>
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${toneBadgeClasses(notifStatus)}`}>
                    {toneLabel(notifStatus, isBm)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 mt-0.5 leading-snug">
                  {isBm
                    ? 'Amaran lewat pulang, peringatan daftar keluar & notifikasi kecemasan FCM.'
                    : 'Overdue warnings, check-out reminders, and urgent FCM safety alerts.'}
                </p>
              </div>
            </div>
            {notifStatus !== 'unsupported' && notifStatus !== 'ready' && (
              <button
                type="button"
                disabled={notifBusy}
                onClick={() => void requestNotifications()}
                className="min-h-[36px] px-3 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isBm ? 'Benarkan Amaran' : 'Allow Alerts'}
              </button>
            )}
          </div>

          {/* 3. Motion & Fall Sensor */}
          <div className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${rowBorderClasses(motionStatus)}`}>
            <div className="flex items-start gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span>{isBm ? '3. Sensor Gerakan & Jatuh' : '3. Motion & Fall Sensor'}</span>
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${toneBadgeClasses(motionStatus)}`}>
                    {toneLabel(motionStatus, isBm)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 mt-0.5 leading-snug">
                  {motionStatus === 'unsupported'
                    ? isBm
                      ? 'Peranti ini tidak menyokong DeviceMotion. Penjejakan GPS kekal aktif.'
                      : 'Not supported on this browser. GPS tracking continues normally.'
                    : isBm
                    ? 'Mengesan jatuh teruk / tergelincir dengan kira detik boleh dibatalkan.'
                    : 'Detects hard drops/slips with a cancellable safety countdown.'}
                </p>
              </div>
            </div>
            {motionStatus === 'warn' && (
              <button
                type="button"
                disabled={motionBusy}
                onClick={() => void requestMotion()}
                className="min-h-[36px] px-3 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-white text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isBm ? 'Aktifkan Pengesan Jatuh' : 'Enable Fall Detection'}
              </button>
            )}
          </div>

          {/* 4. Screen Wake Lock */}
          <div className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${rowBorderClasses(wakeLockStatus)}`}>
            <div className="flex items-start gap-2 min-w-0">
              <Sun className="w-4 h-4 text-yellow-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span>{isBm ? '4. Kunci Skrin Hidup (Wake Lock)' : '4. Screen Wake Lock'}</span>
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${toneBadgeClasses(wakeLockStatus)}`}>
                    {wakeLockStatus === 'ready'
                      ? isBm
                        ? 'Auto-Sedia'
                        : 'Auto-Ready'
                      : isBm
                      ? 'Manual'
                      : 'Manual'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 mt-0.5 leading-snug">
                  {isBm
                    ? 'Diaktifkan semasa daftar masuk. Biarkan CamGo dibuka semasa mendaki.'
                    : 'Requested automatically at check-in. Keep CamGo open while hiking.'}
                </p>
              </div>
            </div>
            <StatusIcon tone={wakeLockStatus} />
          </div>

          {/* 5. Offline Storage Check */}
          <div className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${rowBorderClasses(storageStatus)}`}>
            <div className="flex items-start gap-2 min-w-0">
              <Database className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span>{isBm ? '5. Storan Luar Talian (IndexedDB)' : '5. Offline Storage Check'}</span>
                  <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold ${toneBadgeClasses(storageStatus)}`}>
                    {toneLabel(storageStatus, isBm)}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 mt-0.5 leading-snug">
                  {storageNote
                    ? storageNote
                    : isBm
                    ? 'Penimbal ping luar talian sedia untuk zon tiada isyarat.'
                    : 'IndexedDB + localStorage buffer ready for dead-zone signal loss.'}
                </p>
              </div>
            </div>
            <StatusIcon tone={storageStatus} />
          </div>

          {/* 6. Quick Device Checklist */}
          <div className="p-3 rounded-2xl border border-white/10 bg-stone-900/75 space-y-1.5">
            <div className="text-[11px] font-mono font-bold uppercase text-stone-300">
              {isBm ? '6. Senarai Semak Pantas Peranti' : '6. Quick Device Checklist'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] text-stone-200">
              <div className="flex items-center gap-1.5">
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{isBm ? 'Jimat Bateri MATI' : 'Battery Saver OFF'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{isBm ? 'Mod Pesawat MATI' : 'Airplane Mode OFF'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{isBm ? 'Buka CamGo sentiasa' : 'Keep CamGo open'}</span>
              </div>
            </div>
          </div>

          {/* Returning Hiker Preference */}
          <label className="flex items-center gap-2 pt-1 cursor-pointer select-none text-[11.5px] text-stone-300">
            <input
              type="checkbox"
              checked={skipIntro}
              onChange={(e) => handleSkipChange(e.target.checked)}
              className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
            />
            <span>
              {isBm
                ? 'Jangan tunjuk tip penuh lagi (masih semak GPS & kebenaran disekat)'
                : "Don't show full tips again (still checks GPS accuracy & blocked permissions)"}
            </span>
          </label>
        </div>

        {/* Footer Controls */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-white/10 bg-stone-950 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            disabled={enableAllBusy}
            onClick={() => void handleEnableAll()}
            className="min-h-[46px] px-4 rounded-2xl bg-stone-800 hover:bg-stone-700 disabled:opacity-60 border border-emerald-500/45 text-emerald-200 font-bold text-xs sm:text-sm cursor-pointer transition-colors"
          >
            {enableAllBusy
              ? isBm
                ? 'Mengaktifkan...'
                : 'Enabling...'
              : isBm
              ? 'Aktifkan Semua'
              : 'Enable All Required'}
          </button>

          <button
            type="button"
            disabled={!isGpsGranted}
            onClick={handleProceed}
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isBm ? 'Mula Daftar Masuk Selamat' : 'Start Safe Check-In'}
            </span>
            {isGpsGranted && hasOptionalWarnings && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/60 text-amber-200 text-[9.5px] font-mono">
                {isBm ? 'AMARAN' : 'WARN'}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
