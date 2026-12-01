import React from 'react';
import { BatteryWarning, ShieldAlert } from 'lucide-react';
import { EmergencyCard, Language } from '../types';
import { TrailSafetySession } from '../services/trailSafetyService';
import { haversineMeters } from '../utils/trailSafetyMath';

interface SurvivalModeOverlayProps {
  isOpen: boolean;
  language: Language;
  currentGps: {
    lat: number;
    lng: number;
    altitude: number;
    accuracy: number;
    hasRealFix: boolean;
  };
  trailheadCoords: [number, number];
  trailName: string;
  batteryPercent: number | null;
  breadcrumbsCount: number;
  lastFixAt: number | null;
  emergencyCard: EmergencyCard;
  activeSession: TrailSafetySession | null;
  sosActive: boolean;
  sosDispatching: boolean;
  onTriggerSos: () => void;
  onExitSurvivalMode: () => void;
}

function formatDms(lat: number, lng: number): string {
  const toDms = (val: number, posChar: string, negChar: string) => {
    const abs = Math.abs(val);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = ((minFloat - min) * 60).toFixed(1);
    return `${deg}°${String(min).padStart(2, '0')}'${sec}"${val >= 0 ? posChar : negChar}`;
  };
  return `${toDms(lat, 'N', 'S')}  ${toDms(lng, 'E', 'W')}`;
}

export const SurvivalModeOverlay: React.FC<SurvivalModeOverlayProps> = ({
  isOpen,
  language,
  currentGps,
  trailheadCoords,
  trailName,
  batteryPercent,
  breadcrumbsCount,
  lastFixAt,
  emergencyCard,
  activeSession,
  sosActive,
  sosDispatching,
  onTriggerSos,
  onExitSurvivalMode,
}) => {
  if (!isOpen) return null;

  const isBm = language === 'bm';
  const distToTrailheadM = Math.round(
    haversineMeters(
      currentGps.lat,
      currentGps.lng,
      trailheadCoords[0],
      trailheadCoords[1]
    )
  );
  const distLabel =
    distToTrailheadM >= 1000
      ? `${(distToTrailheadM / 1000).toFixed(2)} km`
      : `${distToTrailheadM} m`;

  const bloodType =
    emergencyCard.bloodType && emergencyCard.bloodType !== 'Unknown'
      ? emergencyCard.bloodType
      : isBm
      ? 'Tidak Dinyatakan'
      : 'Unspecified';
  const allergies = emergencyCard.severeAllergies?.trim() || (isBm ? 'Tiada rekod' : 'None listed');
  const conditions = emergencyCard.chronicConditions?.trim() || (isBm ? 'Tiada rekod' : 'None listed');
  const meds = emergencyCard.currentMedications?.trim() || (isBm ? 'Tiada' : 'None');
  const iceName =
    activeSession?.emergencyContactName ||
    emergencyCard.primaryContact?.name ||
    'ICE Contact';
  const icePhone =
    activeSession?.emergencyContact ||
    emergencyCard.designatedSosNumber ||
    emergencyCard.primaryContact?.phone ||
    '999';

  const lastPollText = lastFixAt
    ? new Date(lastFixAt).toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : isBm
    ? 'Menunggu'
    : 'Polling';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Mod Penyelamat Kotak Hitam' : 'Black Box Survival Mode'}
      className="fixed inset-0 z-[275] bg-[#000000] text-white flex flex-col justify-between p-4 sm:p-6 overflow-y-auto select-none"
    >
      {/* Top OLED Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between border-b border-white/20 pb-3">
          <div className="flex items-center gap-2 text-amber-400">
            <BatteryWarning className="w-5 h-5 shrink-0" />
            <span className="text-xs font-mono font-black uppercase tracking-wider">
              {isBm ? 'MOD KOTAK HITAM OLED' : 'BLACK BOX SURVIVAL MODE'}
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
            {batteryPercent !== null ? `${batteryPercent}%` : 'LOW PWR'} · 90s GPS
          </span>
        </div>

        <div className="text-xs font-mono text-stone-400 truncate">
          {trailName} · {breadcrumbsCount} {isBm ? 'jejak disimpan' : 'breadcrumbs saved'}
        </div>

        {/* High-Contrast GPS Coordinates */}
        <div className="border border-white/25 p-4 space-y-2">
          <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
            {isBm ? 'KOORDINAT GPS (DECIMAL & DMS)' : 'GPS COORDINATES (DECIMAL & DMS)'}
          </div>
          <div className="text-2xl sm:text-3xl font-mono font-black text-white tabular-nums tracking-tight break-all">
            {currentGps.lat.toFixed(6)}, {currentGps.lng.toFixed(6)}
          </div>
          <div className="text-sm font-mono font-bold text-amber-300 tabular-nums">
            {formatDms(currentGps.lat, currentGps.lng)}
          </div>
          <div className="text-[11px] font-mono text-stone-400 tabular-nums pt-1">
            {isBm ? 'Ketepatan' : 'Accuracy'}: ±{currentGps.accuracy}m ·{' '}
            {isBm ? 'Kemaskini' : 'Last Poll'}: {lastPollText}
          </div>
        </div>

        {/* Elevation & Distance to Trailhead */}
        <div className="grid grid-cols-2 gap-3">
          <div className="border border-white/25 p-3.5">
            <div className="text-[10px] font-mono uppercase text-amber-400">
              {isBm ? 'ALTITUD' : 'ELEVATION'}
            </div>
            <div className="text-2xl font-mono font-black text-white tabular-nums mt-1">
              {currentGps.altitude}m
            </div>
            <div className="text-[10px] font-mono text-stone-400">ASL</div>
          </div>

          <div className="border border-white/25 p-3.5">
            <div className="text-[10px] font-mono uppercase text-amber-400">
              {isBm ? 'KE PINTU MASUK' : 'TO TRAILHEAD'}
            </div>
            <div className="text-2xl font-mono font-black text-white tabular-nums mt-1">
              {distLabel}
            </div>
            <div className="text-[10px] font-mono text-stone-400">
              {isBm ? 'Garis Lurus' : 'Direct Distance'}
            </div>
          </div>
        </div>

        {/* Trail Safety Passport Blood & Medical Summary */}
        <div className="border border-amber-400/50 p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-1.5">
            <span className="text-[10px] font-mono uppercase font-black text-amber-400">
              {isBm ? 'PASPORT KESELAMATAN PERUBATAN' : 'SAFETY PASSPORT · MEDICAL'}
            </span>
            <span className="text-sm font-mono font-black text-white">
              {isBm ? 'DARAH' : 'BLOOD'}: {bloodType}
            </span>
          </div>
          <div className="text-xs font-mono text-white">
            <span className="text-stone-400">{isBm ? 'Nama:' : 'Hiker:'}</span>{' '}
            {activeSession?.hikerName || emergencyCard.fullLegalName || 'Highland Hiker'}
          </div>
          <div className="text-xs font-mono text-amber-200">
            <span className="text-stone-400">{isBm ? 'Alahan:' : 'Allergies:'}</span> {allergies}
          </div>
          <div className="text-xs font-mono text-white">
            <span className="text-stone-400">{isBm ? 'Keadaan:' : 'Conditions:'}</span> {conditions}
          </div>
          <div className="text-xs font-mono text-stone-300">
            <span className="text-stone-400">{isBm ? 'Ubat:' : 'Medications:'}</span> {meds}
          </div>
          <div className="text-xs font-mono text-amber-300 pt-1 border-t border-white/15">
            ICE: {iceName} ({icePhone})
          </div>
        </div>
      </div>

      {/* Bottom Primary Controls: Large SOS & Exit Survival Mode */}
      <div className="space-y-2.5 pt-4">
        <button
          type="button"
          onClick={onTriggerSos}
          disabled={sosDispatching}
          className={`w-full min-h-[56px] px-4 py-3.5 font-mono font-black text-base uppercase tracking-wider flex items-center justify-center gap-2.5 border-2 cursor-pointer ${
            sosActive || sosDispatching
              ? 'bg-red-700 border-red-400 text-white'
              : 'bg-red-600 hover:bg-red-500 border-red-400 text-white'
          }`}
        >
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>
            {sosDispatching
              ? isBm
                ? 'MENGHANTAR SOS...'
                : 'DISPATCHING SOS...'
              : sosActive
              ? isBm
                ? 'SOS AKTIF · HANTAR SEMULA'
                : 'SOS ACTIVE · RESEND'
              : isBm
              ? 'HANTAR AMARAN SOS'
              : 'TRIGGER EMERGENCY SOS'}
          </span>
        </button>

        <button
          type="button"
          onClick={onExitSurvivalMode}
          className="w-full min-h-[48px] px-4 py-3 bg-black hover:bg-stone-900 border border-white/40 text-white font-mono font-bold text-xs uppercase tracking-wider cursor-pointer"
        >
          {isBm ? 'Keluar Mod Penyelamat' : 'Exit Survival Mode'}
        </button>
      </div>
    </div>
  );
};
