import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldAlert,
  MessageSquare,
  Phone,
  PhoneCall,
  ExternalLink,
  Battery,
  MapPin,
  Check,
  WifiOff,
  Radio,
  Pencil,
} from 'lucide-react';
import { Language } from '../types';
import { buildPartyOfflineSmsUrl } from '../utils/beaconUtils';
import { beaconService } from '../services/beaconService';
import { openSafeExternalUrl } from '../utils/safeMedia';

interface PartyHoldSosSheetProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  sessionCode?: string | null;
  userName: string;
  myCoords: {
    latitude: number;
    longitude: number;
    accuracy: number;
  } | null;
  batteryLevel: number | null;
  onBroadcastNeedHelp: () => Promise<{ synced: boolean; queued: boolean }>;
  /** Start directly in active SOS mode (e.g., after completing a hold gesture) */
  initialTriggered?: boolean;
}

const HOLD_DURATION_MS = 3000;

export const PartyHoldSosSheet: React.FC<PartyHoldSosSheetProps> = ({
  isOpen,
  onClose,
  language,
  sessionCode,
  userName,
  myCoords,
  batteryLevel,
  onBroadcastNeedHelp,
  initialTriggered = false,
}) => {
  const isBm = language === 'bm';
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [triggered, setTriggered] = useState(initialTriggered);
  const [broadcastResult, setBroadcastResult] = useState<{ synced: boolean; queued: boolean } | null>(null);
  const [holdHint, setHoldHint] = useState(false);
  const [emergencyContact, setEmergencyContact] = useState<string>('');
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [sosTimestampIso, setSosTimestampIso] = useState<string>(() => new Date().toISOString());

  const rafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const completedByHoldRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setEmergencyContact(beaconService.getPartyEmergencyContact());
    setTriggered(initialTriggered);
    setHoldProgress(0);
    setIsHolding(false);
    setHoldHint(false);
    setBroadcastResult(null);
    setSosTimestampIso(new Date().toISOString());
    if (initialTriggered) {
      void onBroadcastNeedHelp().then(setBroadcastResult);
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isOpen, initialTriggered]);

  const stopHold = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsHolding(false);
    setHoldProgress(0);
  };

  const triggerSosNow = async () => {
    stopHold();
    completedByHoldRef.current = true;
    const nowIso = new Date().toISOString();
    setSosTimestampIso(nowIso);
    setTriggered(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([120, 80, 180]);
      }
    } catch {}
    const res = await onBroadcastNeedHelp();
    setBroadcastResult(res);
  };

  const startHold = () => {
    if (triggered) return;
    stopHold();
    completedByHoldRef.current = false;
    setHoldHint(false);
    setIsHolding(true);
    holdStartRef.current = performance.now();

    const tick = () => {
      const elapsed = performance.now() - holdStartRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        void triggerSosNow();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleSaveContact = (val: string) => {
    setEmergencyContact(val);
    beaconService.savePartyEmergencyContact(val);
  };

  if (!isOpen) return null;

  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const cleanEmergency = emergencyContact.replace(/[^\d+]/g, '');
  const smsRecipient = cleanEmergency || '999';

  const smsUrl = buildPartyOfflineSmsUrl({
    recipientPhone: smsRecipient,
    userName: userName || (isBm ? 'Ahli CamGo' : 'CamGo Member'),
    lat: myCoords?.latitude ?? null,
    lng: myCoords?.longitude ?? null,
    accuracy: myCoords?.accuracy ?? null,
    batteryLevel,
    sessionCode,
    timestampIso: sosTimestampIso,
  });

  const mapsLink = myCoords
    ? `https://maps.google.com/?q=${myCoords.latitude.toFixed(6)},${myCoords.longitude.toFixed(6)}`
    : null;

  const waMessage = [
    `🚨 CAMGO PARTY SOS ALERT 🚨`,
    `Name: ${userName || 'CamGo Member'}`,
    sessionCode ? `Party Code: ${sessionCode}` : null,
    myCoords
      ? `GPS: ${myCoords.latitude.toFixed(6)}, ${myCoords.longitude.toFixed(6)} (±${Math.round(
          myCoords.accuracy
        )}m)`
      : 'GPS: Unavailable',
    mapsLink ? `Map: ${mapsLink}` : null,
    batteryLevel != null ? `Battery: ${Math.round(batteryLevel)}%` : null,
    `Time: ${new Date(sosTimestampIso).toLocaleString()}`,
  ]
    .filter(Boolean)
    .join('\n');

  const waClean = cleanEmergency.startsWith('0')
    ? `60${cleanEmergency.slice(1).replace(/\D/g, '')}`
    : cleanEmergency.replace(/\D/g, '');
  const whatsappUrl = waClean
    ? `https://wa.me/${waClean}?text=${encodeURIComponent(waMessage)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(waMessage)}`;

  const ringRadius = 56;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (holdProgress / 100) * ringCircumference;
  const remainingSec = Math.max(0, Math.ceil(((100 - holdProgress) / 100) * 3));

  return (
    <div
      className="fixed inset-0 z-[550] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Emergency GPS SOS"
      onClick={(e) => {
        e.stopPropagation();
        stopHold();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-[#0f1714] border-t sm:border border-rose-500/45 sm:rounded-3xl rounded-t-3xl p-4 sm:p-5 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2.5 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-400 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                {triggered
                  ? isBm
                    ? 'SOS Kecemasan Aktif'
                    : 'Emergency SOS Active'
                  : isBm
                  ? 'Sahkan GPS SOS'
                  : 'Confirm GPS SOS'}
              </h3>
              <p className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                {triggered
                  ? isBm
                    ? 'Pilih saluran kecemasan pantas di bawah.'
                    : 'Use any channel below — SMS works without mobile data.'
                  : isBm
                  ? 'Tekan & tahan 3 saat untuk mengelakkan pencetus tidak sengaja.'
                  : 'Press & hold for 3 seconds to prevent accidental triggers.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopHold();
              onClose();
            }}
            aria-label="Close SOS"
            className="min-h-[40px] min-w-[40px] rounded-full bg-stone-800/90 hover:bg-stone-700 text-stone-200 border border-white/10 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Location & Battery Snapshot */}
        <div className="p-3 rounded-2xl bg-black/45 border border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex items-center gap-2 min-w-0 text-stone-200">
            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            {myCoords ? (
              <span className="truncate">
                {myCoords.latitude.toFixed(5)}, {myCoords.longitude.toFixed(5)} (±
                {Math.round(myCoords.accuracy)}m)
              </span>
            ) : (
              <span className="text-amber-300 truncate">
                {isBm ? 'GPS tidak tersedia lagi' : 'Waiting for GPS fix...'}
              </span>
            )}
          </div>
          {batteryLevel != null && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border shrink-0 ${
                batteryLevel < 20
                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                  : 'bg-stone-800 text-stone-200 border-white/10'
              }`}
            >
              <Battery className="w-3 h-3" />
              {Math.round(batteryLevel)}%
            </span>
          )}
        </div>

        {/* 3-Second Press-and-Hold Ring */}
        {!triggered && (
          <div className="flex flex-col items-center justify-center py-2 space-y-3">
            <div className="relative w-36 h-36 flex items-center justify-center select-none touch-none">
              <svg className="w-36 h-36 -rotate-90" viewBox="0 0 132 132">
                <circle
                  cx="66"
                  cy="66"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(244,63,94,0.22)"
                  strokeWidth="8"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={ringRadius}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <button
                type="button"
                onPointerDown={startHold}
                onPointerUp={() => {
                  if (!completedByHoldRef.current && isHolding) {
                    setHoldHint(true);
                  }
                  stopHold();
                }}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
                onContextMenu={(e) => e.preventDefault()}
                className="absolute w-24 h-24 rounded-full bg-gradient-to-br from-rose-500 to-red-700 hover:brightness-110 active:scale-95 text-white font-black shadow-[0_0_28px_rgba(244,63,94,0.45)] border-2 border-rose-200/50 flex flex-col items-center justify-center cursor-pointer transition-transform select-none touch-none"
              >
                <Radio className={`w-5 h-5 mb-0.5 ${isHolding ? 'animate-ping' : ''}`} />
                <span className="text-sm tracking-wide">
                  {isHolding ? `${remainingSec}s` : 'HOLD'}
                </span>
                <span className="text-[9px] font-mono opacity-90">
                  {isHolding ? (isBm ? 'TERUSKAN' : 'KEEP HOLD') : 'GPS SOS'}
                </span>
              </button>
            </div>

            {/* Linear Hold Progress Bar */}
            <div className="w-full max-w-[240px] h-2 rounded-full bg-stone-800 overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-amber-400 via-rose-500 to-red-600 transition-none"
                style={{ width: `${holdProgress}%` }}
              />
            </div>

            {holdHint && (
              <p className="text-xs font-semibold text-amber-300 text-center">
                {isBm
                  ? 'Tahan butang selama 3 saat penuh untuk mengaktifkan SOS.'
                  : 'Keep holding for the full 3 seconds to trigger SOS.'}
              </p>
            )}
          </div>
        )}

        {/* Broadcast confirmation after SOS trigger */}
        {triggered && (
          <div
            className={`p-3 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
              broadcastResult?.queued || isOffline
                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200'
                : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
            }`}
          >
            {broadcastResult?.queued || isOffline ? (
              <WifiOff className="w-4 h-4 shrink-0" />
            ) : (
              <Check className="w-4 h-4 shrink-0" />
            )}
            <span>
              {broadcastResult?.queued || isOffline
                ? isBm
                  ? 'Status "Perlu Bantuan" disimpan luar talian — akan dihantar apabila ada isyarat.'
                  : '"Need Help" queued locally — will auto-sync to your party when online.'
                : isBm
                ? 'Status "Perlu Bantuan" telah disiarkan kepada kumpulan.'
                : '"Need Help" alert broadcasted to your party room.'}
            </span>
          </div>
        )}

        {/* Prominent Offline SMS SOS Fallback */}
        <div className="space-y-2">
          <a
            href={smsUrl}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-950/50 transition-colors"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>
              {isBm ? 'Hantar SMS SOS Luar Talian' : 'Send Offline SMS SOS'}
            </span>
          </a>
          <p className="text-[10px] text-stone-400 text-center leading-snug">
            {isBm
              ? 'Berfungsi melalui rangkaian suara/2G walaupun tiada data internet. Menyertakan nama, koordinat, ketepatan, masa, bateri & pautan Google Maps.'
              : 'Works over basic voice/2G signal with zero mobile data. Pre-fills name, exact GPS, accuracy, timestamp, battery & Google Maps pin.'}
          </p>
        </div>

        {/* Online Party/WhatsApp Action */}
        <button
          type="button"
          onClick={() => openSafeExternalUrl(whatsappUrl)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          <span>{isBm ? 'Hantar Amaran WhatsApp' : 'Send WhatsApp SOS Alert'}</span>
        </button>

        {/* Editable Emergency Contact from Trail Safety Passport + Quick-Dial 999 */}
        <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-stone-300">
              {isBm
                ? 'Kenalan Kecemasan (Pasport Laluan)'
                : 'Emergency Contact (Trail Safety Passport)'}
            </span>
            <button
              type="button"
              onClick={() => setIsEditingContact((prev) => !prev)}
              className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>{isEditingContact ? (isBm ? 'Siap' : 'Done') : isBm ? 'Ubah' : 'Edit'}</span>
            </button>
          </div>

          {isEditingContact || !emergencyContact ? (
            <input
              type="tel"
              value={emergencyContact}
              onChange={(e) => handleSaveContact(e.target.value)}
              placeholder={isBm ? 'Cth: +60123456789' : 'e.g. +60123456789'}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-xs font-mono text-white placeholder:text-stone-500 focus:outline-none focus:border-emerald-400"
            />
          ) : (
            <div className="text-xs font-mono text-emerald-300">{emergencyContact}</div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <a
              href="tel:999"
              className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition-colors"
            >
              <PhoneCall className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Dail 999' : 'Call 999'}</span>
            </a>

            {cleanEmergency ? (
              <a
                href={`tel:${cleanEmergency}`}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 border border-white/15 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors truncate"
              >
                <Phone className="w-4 h-4 shrink-0 text-emerald-400" />
                <span className="truncate">{isBm ? 'Hubungi ICE' : 'Call ICE'}</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingContact(true)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 border border-white/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>{isBm ? 'Tambah ICE' : 'Add ICE #'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
