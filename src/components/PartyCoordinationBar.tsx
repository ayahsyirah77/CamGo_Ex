import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  Navigation,
  Clock,
  ShieldAlert,
  Flag,
  MapPin,
  X,
  AlertTriangle,
  WifiOff,
  Trash2,
  Crosshair,
  Radar,
} from 'lucide-react';
import { Language, BeaconMeetupPin, PartyStatusPingType } from '../types';
import { formatMeetupCountdown, formatDistance } from '../utils/beaconUtils';
import { openSafeExternalUrl } from '../utils/safeMedia';

const MEETUP_PRESETS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'BOH Tea Centre Parking', lat: 4.5173, lng: 101.4072 },
  { label: 'Brinchang Night Market Entrance', lat: 4.4961, lng: 101.3879 },
  { label: 'Kea Farm Market', lat: 4.5041, lng: 101.4069 },
  { label: 'Tanah Rata Town Square', lat: 4.4712, lng: 101.3800 },
  { label: 'Mossy Forest Trailhead', lat: 4.5242, lng: 101.3824 },
];

const SEPARATION_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: 'Off', value: null },
  { label: '200m', value: 200 },
  { label: '500m', value: 500 },
  { label: '1km', value: 1000 },
];

interface StatusPingBarProps {
  language: Language;
  activePingType?: PartyStatusPingType | null;
  pendingOfflineCount: number;
  onSendPing: (type: PartyStatusPingType) => void;
  onTriggerNeedHelp: () => void;
  onHoldSosComplete?: () => void;
}

export const PartyStatusPingBar: React.FC<StatusPingBarProps> = ({
  language,
  activePingType,
  pendingOfflineCount,
  onSendPing,
  onTriggerNeedHelp,
  onHoldSosComplete,
}) => {
  const isBm = language === 'bm';
  const [sosHoldPct, setSosHoldPct] = useState(0);
  const rafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const didCompleteHoldRef = useRef(false);

  const stopSosHold = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setSosHoldPct(0);
  };

  useEffect(() => () => stopSosHold(), []);

  const startSosHold = () => {
    stopSosHold();
    didCompleteHoldRef.current = false;
    holdStartRef.current = performance.now();
    const tick = () => {
      const pct = Math.min(100, ((performance.now() - holdStartRef.current) / 3000) * 100);
      setSosHoldPct(pct);
      if (pct >= 100) {
        stopSosHold();
        didCompleteHoldRef.current = true;
        if (onHoldSosComplete) {
          onHoldSosComplete();
        } else {
          onTriggerNeedHelp();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <div className="px-3 sm:px-5 py-1.5 bg-[#08130f]/95 border-b border-white/10 shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
      <button
        type="button"
        onClick={() => onSendPing('ok')}
        className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap border transition-all cursor-pointer shrink-0 active:scale-95 ${
          activePingType === 'ok'
            ? 'bg-emerald-500 text-stone-950 border-emerald-300 shadow-md'
            : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
        }`}
      >
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{isBm ? 'Saya OK' : "I'm OK"}</span>
      </button>

      <button
        type="button"
        onClick={() => onSendPing('heading_meetup')}
        className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap border transition-all cursor-pointer shrink-0 active:scale-95 ${
          activePingType === 'heading_meetup'
            ? 'bg-sky-500 text-stone-950 border-sky-300 shadow-md'
            : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border-sky-400/40'
        }`}
      >
        <Navigation className="w-3.5 h-3.5 shrink-0" />
        <span>{isBm ? 'Ke Titik Temu' : 'Heading to Meetup'}</span>
      </button>

      <button
        type="button"
        onClick={() => onSendPing('delayed')}
        className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 whitespace-nowrap border transition-all cursor-pointer shrink-0 active:scale-95 ${
          activePingType === 'delayed'
            ? 'bg-amber-500 text-stone-950 border-amber-300 shadow-md'
            : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/40'
        }`}
      >
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{isBm ? 'Lewat / Tunggu' : 'Delayed / Wait'}</span>
      </button>

      {/* Need Help / 3s Hold GPS SOS Trigger */}
      <button
        type="button"
        onPointerDown={startSosHold}
        onPointerUp={() => {
          const completed = didCompleteHoldRef.current;
          stopSosHold();
          if (!completed) {
            onTriggerNeedHelp();
          }
          didCompleteHoldRef.current = false;
        }}
        onPointerLeave={stopSosHold}
        onPointerCancel={stopSosHold}
        onContextMenu={(e) => e.preventDefault()}
        className="relative overflow-hidden min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap border bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-400/55 transition-all cursor-pointer shrink-0 select-none touch-none"
        title={
          isBm
            ? 'Ketik untuk buka pengesahan SOS atau tahan 3s untuk aktif terus'
            : 'Tap to open SOS confirmation sheet or hold 3s to trigger'
        }
      >
        {sosHoldPct > 0 && (
          <span
            className="absolute inset-y-0 left-0 bg-rose-500/70 pointer-events-none"
            style={{ width: `${sosHoldPct}%` }}
          />
        )}
        <ShieldAlert className="relative z-10 w-3.5 h-3.5 shrink-0 text-rose-300" />
        <span className="relative z-10">
          {sosHoldPct > 0
            ? `${Math.max(1, Math.ceil(((100 - sosHoldPct) / 100) * 3))}s SOS`
            : isBm
            ? 'Perlu Bantuan'
            : 'Need Help'}
        </span>
      </button>

      {pendingOfflineCount > 0 && (
        <span className="min-h-[28px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-mono font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
          <WifiOff className="w-3 h-3" />
          <span>{pendingOfflineCount} queued</span>
        </span>
      )}
    </div>
  );
};

interface MeetupPinFloatingCardProps {
  meetupPin: BeaconMeetupPin;
  language: Language;
  onEdit: () => void;
  onFocusPin: () => void;
}

export const MeetupPinFloatingCard: React.FC<MeetupPinFloatingCardProps> = ({
  meetupPin,
  language,
  onEdit,
  onFocusPin,
}) => {
  const isBm = language === 'bm';
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const { timeLabel, countdownLabel, isPast } = formatMeetupCountdown(meetupPin.targetTime, isBm);

  const handleNavigate = (app: 'google' | 'waze') => {
    const url =
      app === 'waze'
        ? `https://www.waze.com/ul?ll=${meetupPin.lat},${meetupPin.lng}&navigate=yes`
        : `https://www.google.com/maps/dir/?api=1&destination=${meetupPin.lat},${meetupPin.lng}`;
    openSafeExternalUrl(url);
  };

  return (
    <div className="absolute top-12 left-2.5 right-2.5 z-[400] max-w-md pointer-events-none">
      <div className="pointer-events-auto bg-stone-950/92 backdrop-blur-md border border-indigo-400/50 rounded-2xl px-3 py-2 shadow-2xl flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onFocusPin}
          className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer"
        >
          <span className="p-1.5 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 shrink-0">
            <Flag className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-extrabold text-white truncate">
              {meetupPin.label || (isBm ? 'Titik Temu' : 'Meetup Pin')}
            </div>
            <div
              className={`text-[10px] font-mono truncate ${
                isPast ? 'text-amber-300' : 'text-indigo-300'
              }`}
            >
              {isBm ? `Jumpa ${timeLabel}` : `Meet at ${timeLabel}`}
              {countdownLabel ? ` · ${countdownLabel}` : ''}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleNavigate('google')}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            title="Navigate via Google Maps"
          >
            <Navigation className="w-3 h-3" />
            <span>{isBm ? 'Navigasi' : 'Navigate'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('waze')}
            className="min-h-[34px] px-2 py-1 rounded-xl bg-sky-600/80 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer hidden xs:inline-flex items-center"
            title="Open in Waze"
          >
            Waze
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="min-h-[34px] px-2 py-1 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 text-[10px] font-semibold cursor-pointer"
            title={isBm ? 'Ubah Titik Temu' : 'Move / Edit Meetup Pin'}
          >
            {isBm ? 'Ubah' : 'Edit'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface MeetupPinEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  existingPin?: BeaconMeetupPin | null;
  myCoords: { latitude: number; longitude: number } | null;
  pendingMapCoords?: { lat: number; lng: number } | null;
  onStartPickOnMap: () => void;
  onSave: (pin: Omit<BeaconMeetupPin, 'updatedBy' | 'updatedByName' | 'updatedAt'>) => void;
  onClear?: () => void;
}

export const MeetupPinEditorModal: React.FC<MeetupPinEditorModalProps> = ({
  isOpen,
  onClose,
  language,
  existingPin,
  myCoords,
  pendingMapCoords,
  onStartPickOnMap,
  onSave,
  onClear,
}) => {
  const isBm = language === 'bm';
  const defaultTargetTime = () => {
    const d = new Date(Date.now() + 30 * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const [label, setLabel] = useState(existingPin?.label || 'BOH Tea Centre Parking');
  const [targetTime, setTargetTime] = useState(existingPin?.targetTime || defaultTargetTime());
  const [lat, setLat] = useState<number>(
    pendingMapCoords?.lat ?? existingPin?.lat ?? myCoords?.latitude ?? 4.5041
  );
  const [lng, setLng] = useState<number>(
    pendingMapCoords?.lng ?? existingPin?.lng ?? myCoords?.longitude ?? 101.4069
  );

  useEffect(() => {
    if (!isOpen) return;
    if (pendingMapCoords) {
      setLat(pendingMapCoords.lat);
      setLng(pendingMapCoords.lng);
    } else if (existingPin) {
      setLabel(existingPin.label);
      setTargetTime(existingPin.targetTime);
      setLat(existingPin.lat);
      setLng(existingPin.lng);
    } else if (myCoords) {
      setLat(myCoords.latitude);
      setLng(myCoords.longitude);
    }
  }, [isOpen, existingPin, pendingMapCoords]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[540] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-[#0f1714] border-t sm:border border-indigo-400/45 sm:rounded-3xl rounded-t-3xl p-4 sm:p-5 space-y-3.5 shadow-2xl max-h-[90dvh] overflow-y-auto text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300">
              <Flag className="w-4 h-4" />
            </span>
            <h3 className="text-base font-extrabold text-white">
              {isBm ? 'Tetapkan Titik Temu (Rally)' : 'Set Meetup Pin (Rally Point)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] rounded-full bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Label input */}
        <div className="space-y-1">
          <label className="block text-[11px] font-bold text-stone-300">
            {isBm ? 'Nama Lokasi' : 'Meetup Label'}
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. BOH Tea Centre Parking"
            className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-xs text-white focus:outline-none focus:border-indigo-400"
          />
        </div>

        {/* Quick presets */}
        <div className="space-y-1.5">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-stone-400">
            {isBm ? 'Pilihan Pantas Cameron Highlands' : 'Quick Highland Presets'}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {MEETUP_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setLabel(preset.label);
                  setLat(preset.lat);
                  setLng(preset.lng);
                }}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                  label === preset.label
                    ? 'bg-indigo-500/30 border-indigo-400 text-indigo-100'
                    : 'bg-stone-900 border-white/10 text-stone-300 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target Time */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-stone-300">
              {isBm ? 'Masa Berkumpul' : 'Target Meetup Time'}
            </label>
            <input
              type="time"
              value={targetTime}
              onChange={(e) => setTargetTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-indigo-400"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-stone-300">
              {isBm ? 'Koordinat' : 'Coordinates'}
            </label>
            <div className="px-2.5 py-2 rounded-xl bg-stone-950 border border-white/10 text-[10px] font-mono text-indigo-300 truncate">
              {lat.toFixed(4)}, {lng.toFixed(4)}
            </div>
          </div>
        </div>

        {/* Placement shortcuts */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!myCoords}
            onClick={() => {
              if (myCoords) {
                setLat(myCoords.latitude);
                setLng(myCoords.longitude);
              }
            }}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-stone-200 border border-white/10 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isBm ? 'GPS Saya' : 'Use My GPS'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onStartPickOnMap();
              onClose();
            }}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isBm ? 'Ketik di Peta' : 'Pick on Map'}</span>
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          {existingPin && onClear && (
            <button
              type="button"
              onClick={() => {
                onClear();
                onClose();
              }}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isBm ? 'Padam' : 'Remove'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onSave({
                lat,
                lng,
                label: label.trim() || 'Meetup Point',
                targetTime,
              });
              onClose();
            }}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Flag className="w-4 h-4" />
            <span>{isBm ? 'Simpan Titik Temu' : 'Drop Meetup Pin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface SeparationAlertBannerProps {
  memberName: string;
  distanceMeters: number;
  language: Language;
  onLocate: () => void;
  onDismiss: () => void;
}

export const SeparationAlertBanner: React.FC<SeparationAlertBannerProps> = ({
  memberName,
  distanceMeters,
  language,
  onLocate,
  onDismiss,
}) => {
  const isBm = language === 'bm';
  return (
    <div className="mx-3 sm:mx-5 mt-1.5 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-100 shadow-lg flex items-center justify-between gap-2 shrink-0 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="truncate font-semibold">
          {isBm
            ? `${memberName} berada ${formatDistance(distanceMeters)} dari kumpulan`
            : `${memberName} is ${formatDistance(distanceMeters)} away from the group`}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onLocate}
          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] cursor-pointer"
        >
          {isBm ? 'Kesan' : 'Locate'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss stray alert"
          className="p-1 rounded-lg hover:bg-white/10 text-amber-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface SeparationRadiusControlProps {
  value: number | null | undefined;
  isLeader: boolean;
  language: Language;
  onChange: (radiusMeters: number | null) => void;
}

export const SeparationRadiusControl: React.FC<SeparationRadiusControlProps> = ({
  value,
  isLeader,
  language,
  onChange,
}) => {
  const isBm = language === 'bm';
  const normalized = value && value > 0 ? value : null;

  return (
    <div className="p-2.5 rounded-xl bg-stone-950/80 border border-white/10 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-200">
        <Radar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>{isBm ? 'Amaran Pemisahan:' : 'Separation Alert:'}</span>
      </div>
      <div className="flex items-center gap-1">
        {SEPARATION_OPTIONS.map((opt) => {
          const active = normalized === opt.value;
          return (
            <button
              key={opt.label}
              type="button"
              disabled={!isLeader}
              onClick={() => onChange(opt.value)}
              className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                active
                  ? 'bg-amber-400 text-stone-950 border-amber-200'
                  : 'bg-stone-900 text-stone-300 border-white/10 hover:text-white'
              }`}
              title={
                !isLeader
                  ? isBm
                    ? 'Hanya ketua kumpulan boleh menukar'
                    : 'Only party leader can adjust'
                  : undefined
              }
            >
              {opt.label === 'Off' && isBm ? 'Mati' : opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
