import React, { useEffect, useState } from 'react';
import {
  BatteryLow,
  BatteryWarning,
  Check,
  Copy,
  Flashlight,
  Map as MapIcon,
  MessageSquare,
  Power,
  ShieldAlert,
} from 'lucide-react';

interface SurvivalModeOledViewProps {
  active: boolean;
  stage: 'normal' | 'warning' | 'critical';
  batteryLevel: number | null;
  isCharging: boolean | null;
  torchWarning: boolean;
  trailName: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  distanceKm: number;
  elapsedMinutes: number;
  smsUrl: string;
  isOffline: boolean;
  lang: 'en' | 'ms';
  onTriggerSos: () => void;
  onTurnOffOverride: () => void;
  onTempShowMap30s: () => void;
}

export const SurvivalModeOledView: React.FC<SurvivalModeOledViewProps> = ({
  active,
  stage,
  batteryLevel,
  isCharging,
  torchWarning,
  trailName,
  lat,
  lng,
  accuracy,
  distanceKm,
  elapsedMinutes,
  smsUrl,
  isOffline,
  lang,
  onTriggerSos,
  onTurnOffOverride,
  onTempShowMap30s,
}) => {
  const isBm = lang === 'ms';
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  if (!active) return null;

  const isCritical = stage === 'critical' || (batteryLevel !== null && batteryLevel <= 10);
  const coordText =
    Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
      ? `${lat.toFixed(6)}, ${lng.toFixed(6)}`
      : isBm
      ? 'Tiada GPS'
      : 'No GPS Fix';

  const hours = Math.floor(elapsedMinutes / 60);
  const mins = elapsedMinutes % 60;
  const elapsedLabel = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  const handleCopyCoords = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(coordText)
      .then(() => setCopied(true))
      .catch(() => {});
  };

  // True Black #000000 OLED surface — zero animations, zero blurs, zero map tiles
  return (
    <div
      className="fixed inset-0 z-[1150] flex flex-col justify-between bg-[#000000] px-5 py-6 text-white"
      role="region"
      aria-label={isBm ? 'Mod Penjimatan Bateri Survival' : 'Battery Survival Mode'}
    >
      {/* Top Status */}
      <div className="mx-auto flex w-full max-w-md flex-col gap-3">
        <div className="flex items-center justify-between border border-zinc-800 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            {isCritical ? (
              <BatteryWarning className="h-5 w-5 text-red-500" />
            ) : (
              <BatteryLow className="h-5 w-5 text-amber-400" />
            )}
            <div>
              <div
                className={`text-xs font-black uppercase tracking-wider ${
                  isCritical ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                {isCritical
                  ? isBm
                    ? 'BATERI KRITIKAL — PENJIMATAN OLED'
                    : 'CRITICAL BATTERY — OLED SURVIVAL'
                  : isBm
                  ? 'MOD SURVIVAL BATERI AKTIF'
                  : 'BATTERY SURVIVAL MODE'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {trailName} ·{' '}
                {isBm ? 'GPS dikemas kini setiap 3 min' : 'GPS throttled to every 3 min'}
              </div>
            </div>
          </div>
          <span
            className={`font-mono text-2xl font-black tabular-nums ${
              isCritical ? 'text-red-400' : 'text-amber-300'
            }`}
          >
            {batteryLevel !== null ? `${batteryLevel}%` : '—'}
            {isCharging ? '+' : ''}
          </span>
        </div>

        {torchWarning && (
          <div className="flex items-center gap-2 border border-amber-500/60 bg-zinc-950 px-3 py-2 text-xs text-amber-300">
            <Flashlight className="h-4 w-4 shrink-0" />
            <span>
              {isBm
                ? 'Lampu suluh aktif di bawah 20% bateri — matikan untuk jimat kuasa.'
                : 'Flashlight/torch is on below 20% — turn it off to conserve battery.'}
            </span>
          </div>
        )}
      </div>

      {/* Essential Telemetry Only */}
      <div className="mx-auto my-4 flex w-full max-w-md flex-col gap-4">
        <div className="border border-zinc-800 bg-zinc-950 p-4">
          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>{isBm ? 'Koordinat GPS Terkini (DD)' : 'Latest GPS (DD)'}</span>
            {typeof accuracy === 'number' && Number.isFinite(accuracy) && (
              <span className="font-mono text-zinc-300">±{Math.round(accuracy)}m</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-lg font-bold tracking-tight text-emerald-400">
              {coordText}
            </span>
            <button
              type="button"
              onClick={handleCopyCoords}
              className="flex shrink-0 items-center gap-1 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? (isBm ? 'Disalin' : 'Copied') : isBm ? 'Salin' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="border border-zinc-800 bg-zinc-950 p-3.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {isBm ? 'Jarak' : 'Distance'}
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-white">
              {distanceKm.toFixed(2)} km
            </div>
          </div>
          <div className="border border-zinc-800 bg-zinc-950 p-3.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {isBm ? 'Masa Berlalu' : 'Elapsed'}
            </div>
            <div className="mt-1 font-mono text-2xl font-black text-white">
              {elapsedLabel}
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="mx-auto flex w-full max-w-md flex-col gap-2.5">
        <button
          type="button"
          onClick={onTriggerSos}
          className="flex min-h-[58px] w-full items-center justify-center gap-2 border border-red-500 bg-red-700 px-4 py-3.5 text-base font-black uppercase tracking-wide text-white"
        >
          <ShieldAlert className="h-6 w-6" />
          <span>{isBm ? 'HANTAR SOS KECEMASAN' : 'TRIGGER EMERGENCY SOS'}</span>
        </button>

        <a
          href={smsUrl}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-bold text-amber-200"
        >
          <MessageSquare className="h-4 w-4" />
          <span>
            {isOffline
              ? isBm
                ? 'Luar Talian — Hantar SMS GPS'
                : 'Offline — Send Pre-Filled GPS SMS'
              : isBm
              ? 'Sandaran SMS GPS'
              : 'SMS GPS Fallback'}
          </span>
        </a>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onTempShowMap30s}
            className="flex items-center justify-center gap-1.5 border border-zinc-700 bg-black px-3 py-2.5 text-xs font-semibold text-zinc-200"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>{isBm ? 'Peta (30s)' : 'Show Map (30s)'}</span>
          </button>
          <button
            type="button"
            onClick={onTurnOffOverride}
            className="flex items-center justify-center gap-1.5 border border-zinc-700 bg-black px-3 py-2.5 text-xs font-semibold text-zinc-300"
          >
            <Power className="h-3.5 w-3.5" />
            <span>{isBm ? 'Tutup (Power Bank)' : 'Turn Off'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
