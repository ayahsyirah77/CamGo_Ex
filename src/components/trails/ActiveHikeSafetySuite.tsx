import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  QrCode,
  ShieldAlert,
  ThermometerSnowflake,
} from 'lucide-react';
import { TrailRoute } from '../../data/trailsData';
import { Language } from '../../types';
import { readCachedRidgeWeather } from '../../services/ridgeWeather';
import { evaluateThermalExposure } from '../../utils/exposureMonitor';
import { evaluateTrailMudRisk } from '../../utils/trailRisk';
import { PreHikeChecklistData } from '../../utils/trailExtrasDb';
import { ElevationProfileBar } from './ElevationProfileBar';
import { SafeReturnClock } from './SafeReturnClock';
import { JunctionWaypointCards } from './JunctionWaypointCards';
import { BuddyPairModal } from './BuddyPairModal';
import { PreHikeChecklistModal } from './PreHikeChecklistModal';
import { TrailConditionPin } from './TrailConditionPin';

export interface ActiveHikeSafetySuiteProps {
  trail: TrailRoute;
  sessionId: string;
  hikerName: string;
  hikeStartIso?: string | null;
  estDurationHours: number;
  elapsedRecordingSec: number;
  currentLat: number;
  currentLng: number;
  currentAltitudeM?: number | null;
  accuracyM?: number | null;
  hasRealGpsFix: boolean;
  batteryPct?: number | null;
  distanceTraveledKm?: number;
  language: Language;
  onChecklistUpdated?: (data: PreHikeChecklistData) => void;
}

export const ActiveHikeSafetySuite: React.FC<ActiveHikeSafetySuiteProps> = ({
  trail,
  sessionId,
  hikerName,
  hikeStartIso,
  estDurationHours,
  elapsedRecordingSec,
  currentLat,
  currentLng,
  currentAltitudeM,
  accuracyM,
  hasRealGpsFix,
  batteryPct,
  distanceTraveledKm = 0,
  language,
  onChecklistUpdated,
}) => {
  const isBm = language === 'bm';
  const [expanded, setExpanded] = useState(false);
  const [buddyModalOpen, setBuddyModalOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);

  const cachedWeather = useMemo(
    () => readCachedRidgeWeather(trail.id),
    [trail.id]
  );

  const mudRisk = useMemo(
    () => evaluateTrailMudRisk(cachedWeather?.precipitation24hMm ?? 0, trail.name),
    [cachedWeather?.precipitation24hMm, trail.name]
  );

  const activeDurationMinutes = Math.max(0, Math.floor(elapsedRecordingSec / 60));
  const exposure = useMemo(
    () =>
      evaluateThermalExposure({
        activeDurationMinutes,
        tempC: cachedWeather?.tempC ?? null,
        windSpeedKmh: cachedWeather?.windSpeedKmh ?? null,
        precipitationMmH: cachedWeather?.precipitationMmH ?? null,
        rainProbabilityPct: cachedWeather?.rainProbabilityPct ?? null,
      }),
    [
      activeDurationMinutes,
      cachedWeather?.tempC,
      cachedWeather?.windSpeedKmh,
      cachedWeather?.precipitationMmH,
      cachedWeather?.rainProbabilityPct,
    ]
  );

  const progressPct =
    trail.distanceKm > 0 && distanceTraveledKm > 0
      ? Math.min(100, Math.round((distanceTraveledKm / trail.distanceKm) * 100))
      : null;

  const exposureTone =
    exposure.level === 'critical'
      ? 'bg-rose-950/70 border-rose-400/60 text-rose-100'
      : exposure.level === 'elevated'
      ? 'bg-amber-950/65 border-amber-400/60 text-amber-100'
      : 'bg-[#091814] border-[#1a3a31] text-emerald-100';

  return (
    <div className="space-y-2">
      {/* Compact Top Pill Strip — zero mobile clutter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="h-8 px-2.5 rounded-full bg-[#0c1f1a] hover:bg-[#102923] border border-[#1d3f35] text-[10.5px] font-bold text-emerald-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <span>{isBm ? 'Kit Keselamatan Aktif' : 'Trail Safety Suite'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {/* 24h Mud / Landslide Risk Pill */}
        <span
          className={`h-8 px-2.5 rounded-full border text-[10px] font-mono font-black inline-flex items-center gap-1.5 ${mudRisk.badgeClasses}`}
          title={isBm ? mudRisk.adviceBm : mudRisk.adviceEn}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${mudRisk.dotColorClass}`} />
          <span>
            {isBm ? mudRisk.shortLabelBm : mudRisk.shortLabelEn} · {mudRisk.rawRainfallMm}mm
          </span>
        </span>

        {/* Buddy QR Pair Trigger */}
        <button
          type="button"
          onClick={() => setBuddyModalOpen(true)}
          className="h-8 px-2.5 rounded-full bg-[#0c1f1a] hover:bg-[#102923] border border-teal-500/40 text-[10.5px] font-bold text-teal-200 inline-flex items-center gap-1 cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5 text-teal-400" />
          <span>{isBm ? 'Rakan QR' : 'Buddy QR'}</span>
        </button>

        {/* Gear & Permit Checklist Trigger */}
        <button
          type="button"
          onClick={() => setChecklistOpen(true)}
          className="h-8 px-2.5 rounded-full bg-[#0c1f1a] hover:bg-[#102923] border border-emerald-500/35 text-[10.5px] font-bold text-emerald-200 inline-flex items-center gap-1 cursor-pointer"
        >
          <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>{isBm ? 'Gear' : 'Checklist'}</span>
        </button>
      </div>

      {/* Non-intrusive 45-min Thermal Exposure Reminder (always visible when triggered) */}
      {exposure.shouldRemindShell && (
        <div className="px-3 py-2 rounded-xl bg-sky-950/75 border border-sky-400/60 text-sky-100 text-[11px] flex items-start gap-2">
          <ThermometerSnowflake className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
          <div className="min-w-0 leading-snug">
            <span className="font-black">
              {isBm ? exposure.labelBm : exposure.labelEn} ({exposure.effectiveChillC}°C):{' '}
            </span>
            <span>{isBm ? exposure.reminderBm : exposure.reminderEn}</span>
          </div>
        </div>
      )}

      {/* Always-compact Elevation Profile & Safe Return Clock when expanded */}
      {expanded && (
        <div className="space-y-2 animate-in fade-in duration-150">
          <ElevationProfileBar
            trail={trail}
            currentAltitudeM={currentAltitudeM}
            progressPct={progressPct}
            language={language}
            compact
          />

          <SafeReturnClock
            hikeStartIso={hikeStartIso}
            estDurationHours={estDurationHours}
            language={language}
          />

          {/* Subtle Thermal & Hypothermia Exposure Gauge */}
          <div className={`rounded-xl border px-3 py-2 space-y-1 ${exposureTone}`}>
            <div className="flex items-center justify-between text-[10px]">
              <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{isBm ? 'Indeks Pendedahan Sejuk' : 'Thermal Exposure Gauge'}</span>
              </span>
              <span className="font-mono font-bold">
                {isBm ? exposure.labelBm : exposure.labelEn} · {exposure.effectiveChillC}°C
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  exposure.level === 'critical'
                    ? 'bg-rose-500'
                    : exposure.level === 'elevated'
                    ? 'bg-amber-400'
                    : exposure.level === 'moderate'
                    ? 'bg-sky-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${exposure.score}%` }}
              />
            </div>
            <div className="text-[10px] opacity-80 leading-snug">
              {isBm ? exposure.reminderBm : exposure.reminderEn}
            </div>
          </div>

          <JunctionWaypointCards
            selectedTrailId={trail.id}
            currentLat={currentLat}
            currentLng={currentLng}
            hasRealGpsFix={hasRealGpsFix}
            language={language}
          />
        </div>
      )}

      {/* Always show Junction Waypoint Card automatically if within 150m even while collapsed */}
      {!expanded && (
        <JunctionWaypointCards
          selectedTrailId={trail.id}
          currentLat={currentLat}
          currentLng={currentLng}
          hasRealGpsFix={hasRealGpsFix}
          language={language}
        />
      )}

      {/* Floating One-Tap Trail Condition Pin */}
      <TrailConditionPin
        trailId={trail.id}
        trailName={trail.name}
        sessionId={sessionId}
        currentLat={currentLat}
        currentLng={currentLng}
        accuracyM={accuracyM}
        language={language}
      />

      {/* Modals */}
      <BuddyPairModal
        isOpen={buddyModalOpen}
        onClose={() => setBuddyModalOpen(false)}
        sessionId={sessionId}
        displayName={hikerName}
        trailId={trail.id}
        currentLat={currentLat}
        currentLng={currentLng}
        hasRealGpsFix={hasRealGpsFix}
        language={language}
      />

      <PreHikeChecklistModal
        isOpen={checklistOpen}
        onClose={() => setChecklistOpen(false)}
        onComplete={(data) => onChecklistUpdated?.(data)}
        sessionKey={sessionId}
        initialBatteryPct={batteryPct}
        language={language}
      />
    </div>
  );
};
