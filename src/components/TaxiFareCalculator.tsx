import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CarTaxiFront,
  Check,
  Clock,
  Info,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import { Language } from '../types';
import {
  TANAH_RATA_BUS_TERMINAL,
  TAXI_HOURLY_CHARTER_CONFIG,
  TAXI_POINT_TO_POINT_ROUTES,
} from '../data/busSchedules';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { firebaseService } from '../services/firebase';
import { logExternalExpenseToTrip } from '../services/tripJournalService';
import { useCamGoSync } from '../context/CamGoSyncProvider';

function estimateHaversineKm(
  a?: { lat: number; lng: number },
  b?: { lat: number; lng: number }
): number {
  if (!a || !b) return 0;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)) * 10) / 10;
}

export type TaxiCalculatorMode = 'point_to_point' | 'hourly_charter';

interface TaxiFareCalculatorProps {
  language: Language;
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onViewStandOnMap?: () => void;
}

function formatRm(amount: number, showDecimals: boolean): string {
  return showDecimals ? `RM ${amount.toFixed(2)}` : `RM ${Math.round(amount)}`;
}

function formatRange(min: number, max: number, showDecimals: boolean): string {
  if (Math.abs(min - max) < 0.005) {
    return formatRm(min, showDecimals);
  }
  return `${formatRm(min, showDecimals)} – ${formatRm(max, showDecimals)}`;
}

export const TaxiFareCalculator: React.FC<TaxiFareCalculatorProps> = ({
  language,
  isOpen = true,
  onClose,
  embedded = false,
  onViewStandOnMap,
}) => {
  const isBm = language === 'bm';
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(embedded ? true : isOpen);
  const [mode, setMode] = useState<TaxiCalculatorMode>('point_to_point');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    TAXI_POINT_TO_POINT_ROUTES[0].id
  );
  const [isRoundtrip, setIsRoundtrip] = useState<boolean>(false);
  const [hours, setHours] = useState<number>(TAXI_HOURLY_CHARTER_CONFIG.minHours);
  const [pax, setPax] = useState<1 | 2 | 3 | 4>(2);
  const [taxiLogged, setTaxiLogged] = useState<boolean>(false);
  const { trip, upsertTaxiSegment } = useCamGoSync();
  const [fromStopId, setFromStopId] = useState<string>('');
  const [toStopId, setToStopId] = useState<string>('');
  const [segmentSaved, setSegmentSaved] = useState<boolean>(false);

  const selectedRoute = useMemo(
    () =>
      TAXI_POINT_TO_POINT_ROUTES.find((r) => r.id === selectedRouteId) ||
      TAXI_POINT_TO_POINT_ROUTES[0],
    [selectedRouteId]
  );

  const fareCalculation = useMemo(() => {
    let totalMin = 0;
    let totalMax = 0;
    let tripSummaryEn = '';
    let tripSummaryBm = '';

    if (mode === 'point_to_point') {
      const multiplier =
        selectedRoute.supportsRoundtripToggle && isRoundtrip ? 2 : 1;
      totalMin = selectedRoute.minRm * multiplier;
      totalMax = selectedRoute.maxRm * multiplier;

      const legEn = selectedRoute.supportsRoundtripToggle
        ? isRoundtrip
          ? 'Roundtrip'
          : 'One-way'
        : selectedRoute.baseLabelEn;
      const legBm = selectedRoute.supportsRoundtripToggle
        ? isRoundtrip
          ? 'Pergi-balik'
          : 'Sehala'
        : selectedRoute.baseLabelBm;

      tripSummaryEn = `${selectedRoute.destinationEn} · ${legEn}`;
      tripSummaryBm = `${selectedRoute.destinationBm} · ${legBm}`;
    } else {
      totalMin = hours * TAXI_HOURLY_CHARTER_CONFIG.rateMinPerHourRm;
      totalMax = hours * TAXI_HOURLY_CHARTER_CONFIG.rateMaxPerHourRm;
      tripSummaryEn = `${hours}h Hourly Charter (RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMinPerHourRm}–RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMaxPerHourRm}/hr)`;
      tripSummaryBm = `Sewaan ${hours} Jam (RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMinPerHourRm}–RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMaxPerHourRm}/jam)`;
    }

    const perPaxMin = totalMin / pax;
    const perPaxMax = totalMax / pax;
    const hasFraction =
      Math.abs(perPaxMin - Math.round(perPaxMin)) > 0.005 ||
      Math.abs(perPaxMax - Math.round(perPaxMax)) > 0.005;

    return {
      totalMin,
      totalMax,
      perPaxMin,
      perPaxMax,
      totalText: formatRange(totalMin, totalMax, false),
      perPaxText: formatRange(perPaxMin, perPaxMax, hasFraction),
      tripSummaryEn,
      tripSummaryBm,
    };
  }, [mode, selectedRoute, isRoundtrip, hours, pax]);

  if (!embedded && !shouldRender) return null;

  const calculatorCard = (
    <section
      aria-label={isBm ? 'Kalkulator Tambang & Sewaan Teksi Tanah Rata' : 'Tanah Rata Taxi Fare & Charter Calculator'}
      className="no-mobile-clamp rounded-2xl bg-stone-900/90 border border-white/10 p-4 sm:p-5 space-y-5 shadow-xl"
    >
      {/* Tanah Rata Taxi Stand Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <CarTaxiFront className="w-5 h-5 text-amber-400" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-mono font-semibold text-amber-400 uppercase tracking-wider">
              {isBm ? 'Kalkulator Teksi Luar Talian' : 'Offline Taxi Fare & Charter Calculator'}
            </p>
            <h3 className="text-base sm:text-lg font-heading font-extrabold text-white leading-snug">
              {isBm
                ? TANAH_RATA_BUS_TERMINAL.taxiStandNameBm
                : TANAH_RATA_BUS_TERMINAL.taxiStandName}
            </h3>
            <p className="text-xs text-stone-400">
              {TANAH_RATA_BUS_TERMINAL.address} ·{' '}
              <span className="text-stone-300">
                {isBm ? 'Kadar tetap & sewaan jam tanpa meter' : 'Unmetered fixed & hourly counter rates'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onViewStandOnMap && (
            <button
              type="button"
              onClick={onViewStandOnMap}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>{isBm ? 'Lihat di Peta' : 'Pin on Map'}</span>
            </button>
          )}
          <a
            href={TANAH_RATA_BUS_TERMINAL.googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-xs font-bold text-stone-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Maps</span>
          </a>
        </div>
      </div>

      {/* Mode Toggle: Point-to-Point Trip vs. Hourly Charter */}
      <div className="space-y-2">
        <div
          role="group"
          aria-label={isBm ? 'Mod Kiraan Teksi' : 'Taxi Fare Mode'}
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-950 border border-white/10"
        >
          <button
            type="button"
            onClick={() => setMode('point_to_point')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mode === 'point_to_point'
                ? 'bg-amber-500 text-stone-950 shadow'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span>{isBm ? 'Titik-ke-Titik' : 'Point-to-Point Trip'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('hourly_charter')}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mode === 'hourly_charter'
                ? 'bg-amber-500 text-stone-950 shadow'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{isBm ? 'Sewaan Mengikut Jam' : 'Hourly Charter'}</span>
          </button>
        </div>
      </div>

      {/* Mode Body */}
      {mode === 'point_to_point' ? (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-bold text-stone-300">
              {isBm ? 'Pilih Destinasi dari Tanah Rata' : 'Select Route from Tanah Rata'}
            </span>

            {/* One-Way / Roundtrip Toggle where applicable */}
            <div className="flex items-center gap-1.5">
              {selectedRoute.supportsRoundtripToggle ? (
                <div
                  role="group"
                  aria-label={isBm ? 'Sehala atau Pergi-Balik' : 'One-way or Roundtrip'}
                  className="inline-grid grid-cols-2 p-1 rounded-xl bg-stone-950 border border-white/10"
                >
                  <button
                    type="button"
                    onClick={() => setIsRoundtrip(false)}
                    className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      !isRoundtrip
                        ? 'bg-stone-100 text-stone-950'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {isBm ? 'Sehala' : 'One-way'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRoundtrip(true)}
                    className={`min-h-[40px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                      isRoundtrip
                        ? 'bg-stone-100 text-stone-950'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {isBm ? 'Pergi-Balik (2×)' : 'Roundtrip (2×)'}
                  </button>
                </div>
              ) : (
                <span className="text-xs font-mono text-amber-300 font-semibold">
                  {isBm ? selectedRoute.baseLabelBm : selectedRoute.baseLabelEn}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TAXI_POINT_TO_POINT_ROUTES.map((route) => {
              const isSelected = route.id === selectedRoute.id;
              const previewMultiplier =
                route.supportsRoundtripToggle && isRoundtrip ? 2 : 1;
              const priceLabel = formatRange(
                route.minRm * previewMultiplier,
                route.maxRm * previewMultiplier,
                false
              );
              const subLabel = route.supportsRoundtripToggle
                ? isRoundtrip
                  ? isBm
                    ? 'Pergi-balik'
                    : 'Roundtrip'
                  : isBm
                  ? route.baseLabelBm
                  : route.baseLabelEn
                : isBm
                ? route.baseLabelBm
                : route.baseLabelEn;

              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`min-h-[60px] text-left rounded-xl p-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-amber-500/15 border-amber-400 text-white'
                      : 'bg-stone-950/80 border-white/10 hover:border-white/25 text-stone-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-snug">
                      {isBm ? route.destinationBm : route.destinationEn}
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      {subLabel}
                    </div>
                  </div>
                  <div className="text-sm font-mono font-extrabold text-amber-300 tabular-nums shrink-0">
                    {priceLabel}
                  </div>
                </button>
              );
            })}
          </div>

          <p className="text-xs text-stone-400">
            {isBm ? selectedRoute.noteBm : selectedRoute.noteEn}
          </p>
        </div>
      ) : (
        <div className="space-y-4 rounded-xl bg-stone-950/80 border border-white/10 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-white">
                {isBm ? 'Tempoh Sewaan Mengikut Jam' : 'Charter Duration (Hours)'}
              </h4>
              <p className="text-xs text-stone-400 mt-0.5 tabular-nums">
                {isBm
                  ? `Minimum 3 jam · RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMinPerHourRm} – RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMaxPerHourRm} / jam`
                  : `3-hour minimum · RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMinPerHourRm} – RM ${TAXI_HOURLY_CHARTER_CONFIG.rateMaxPerHourRm} / hour`}
              </p>
            </div>

            {/* Stepper Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setHours((prev) =>
                    Math.max(TAXI_HOURLY_CHARTER_CONFIG.minHours, prev - 1)
                  )
                }
                disabled={hours <= TAXI_HOURLY_CHARTER_CONFIG.minHours}
                aria-label={isBm ? 'Kurangkan jam' : 'Decrease hours'}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 border border-white/10 flex items-center justify-center text-white cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <div className="min-w-[72px] text-center font-mono text-lg font-extrabold text-amber-300 tabular-nums">
                {hours}h
              </div>
              <button
                type="button"
                onClick={() =>
                  setHours((prev) =>
                    Math.min(TAXI_HOURLY_CHARTER_CONFIG.maxHours, prev + 1)
                  )
                }
                disabled={hours >= TAXI_HOURLY_CHARTER_CONFIG.maxHours}
                aria-label={isBm ? 'Tambah jam' : 'Increase hours'}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 border border-white/10 flex items-center justify-center text-white cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Slider */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={TAXI_HOURLY_CHARTER_CONFIG.minHours}
              max={TAXI_HOURLY_CHARTER_CONFIG.maxHours}
              step={1}
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              aria-label={isBm ? 'Peluncur tempoh jam sewaan' : 'Hourly charter duration slider'}
              className="w-full accent-amber-400 cursor-pointer h-2 bg-stone-800 rounded-lg"
            />
            <div className="flex justify-between text-[11px] font-mono text-stone-400 tabular-nums">
              <span>3h (RM 75–90)</span>
              <span>4h (RM 100–120)</span>
              <span>6h (RM 150–180)</span>
              <span>8h (RM 200–240)</span>
            </div>
          </div>
        </div>
      )}

      {/* Passenger Split (1 | 2 | 3 | 4 Pax) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-bold text-stone-300 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-amber-400" />
            <span>{isBm ? 'Pembahagian Penumpang (Setiap Kereta)' : 'Passenger Split (Per Car)'}</span>
          </span>
          <span className="text-[11px] text-stone-400">
            {isBm
              ? '5+ pengembara perlukan 2 teksi atau sewaan MPV'
              : '5+ travelers need 2 taxis or an MPV charter'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Passenger Split">
          {([1, 2, 3, 4] as const).map((count) => {
            const active = pax === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => setPax(count)}
                className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-bold font-mono tabular-nums cursor-pointer transition-colors ${
                  active
                    ? 'bg-stone-100 text-stone-950 border-stone-100 shadow'
                    : 'bg-stone-950 text-stone-300 border-white/10 hover:border-white/25'
                }`}
              >
                {count} Pax
              </button>
            );
          })}
        </div>
      </div>

      {/* Summary Fare Box */}
      <div className="rounded-2xl bg-stone-950 border border-amber-500/35 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
        <div>
          <p className="text-[11px] font-mono text-stone-400 uppercase tracking-wider">
            {isBm ? 'Anggaran Jumlah Tambang (Kereta)' : 'Total Estimated Fare (Per Car)'}
          </p>
          <p className="text-2xl font-heading font-extrabold text-amber-300 tabular-nums mt-0.5">
            {fareCalculation.totalText}
          </p>
          <p className="text-xs text-stone-400 mt-1">
            {isBm ? fareCalculation.tripSummaryBm : fareCalculation.tripSummaryEn}
          </p>
        </div>

        <div className="sm:text-right sm:border-l sm:border-white/10 sm:pl-4">
          <p className="text-[11px] font-mono text-stone-400 uppercase tracking-wider">
            {isBm ? `Kos Seorang (${pax} Pax)` : `Cost Per Person (${pax} Pax)`}
          </p>
          <p className="text-2xl font-heading font-extrabold text-emerald-300 tabular-nums mt-0.5">
            {fareCalculation.perPaxText}
          </p>
          <p className="text-[11px] text-stone-400 mt-1">
            {isBm
              ? 'Dibahagi sama rata untuk 1 kereta (maks. 4 pax)'
              : 'Split evenly across 1 standard taxi (max 4 pax)'}
          </p>
        </div>

        <div className="sm:col-span-2 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-stone-400">
            {isBm
              ? 'Log terus anggaran tambang ini ke Jurnal Perjalanan anda.'
              : 'Track this ride cost directly inside your Trip Journal.'}
          </span>
          <button
            type="button"
            onClick={async () => {
              const midpoint = Math.round((fareCalculation.totalMin + fareCalculation.totalMax) / 2);
              const user = firebaseService.getCurrentUser();
              await logExternalExpenseToTrip({
                uid: user?.uid,
                title: isBm ? fareCalculation.tripSummaryBm : fareCalculation.tripSummaryEn,
                merchant: 'Tanah Rata Freesia Taxi',
                category: 'Taxi & Transport',
                amountRm: midpoint,
                notes: `${pax} Pax split (~${fareCalculation.perPaxText}/pax)`,
                sourceModule: 'taxi',
              }).catch(() => {});
              setTaxiLogged(true);
              window.setTimeout(() => setTaxiLogged(false), 2400);
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              taxiLogged
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-stone-950'
            }`}
          >
            {taxiLogged ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{isBm ? 'Dilogar ke Trip!' : 'Logged to Trip!'}</span>
              </>
            ) : (
              <>
                <Receipt className="w-3.5 h-3.5" />
                <span>+ Log to Trip Expense (RM {Math.round((fareCalculation.totalMin + fareCalculation.totalMax) / 2)})</span>
              </>
            )}
          </button>
        </div>

        {/* Synced Stop-to-Stop Taxi Segment Saver */}
        <div className="sm:col-span-2 pt-3 border-t border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-emerald-300">
              {isBm ? 'Segerakkan ke Segmen Teksi Trip' : 'Save Stop-to-Stop Segment to Synced Trip'}
            </span>
            <span className="font-mono text-stone-400">
              {isBm ? 'Jumlah Teksi:' : 'Synced Taxi Total:'}{' '}
              <strong className="text-amber-300">RM {trip.budget.taxiTotalMyr.toFixed(2)}</strong>
            </span>
          </div>
          {trip.stops.length >= 2 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={fromStopId || trip.stops[0]?.id || ''}
                onChange={(e) => setFromStopId(e.target.value)}
                aria-label="Origin itinerary stop"
                className="px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
              >
                {trip.stops.map((s) => (
                  <option key={`from-${s.id}`} value={s.id}>
                    {isBm ? 'Dari:' : 'From:'} {s.name}
                  </option>
                ))}
              </select>
              <select
                value={toStopId || trip.stops[1]?.id || trip.stops[0]?.id || ''}
                onChange={(e) => setToStopId(e.target.value)}
                aria-label="Destination itinerary stop"
                className="px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
              >
                {trip.stops.map((s) => (
                  <option key={`to-${s.id}`} value={s.id}>
                    {isBm ? 'Ke:' : 'To:'} {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const origin = trip.stops.find((s) => s.id === (fromStopId || trip.stops[0]?.id));
                  const dest = trip.stops.find(
                    (s) => s.id === (toStopId || trip.stops[1]?.id || trip.stops[0]?.id)
                  );
                  if (!origin || !dest || origin.id === dest.id) return;
                  const midpoint = Math.round((fareCalculation.totalMin + fareCalculation.totalMax) / 2);
                  upsertTaxiSegment({
                    fromStopId: origin.id,
                    toStopId: dest.id,
                    fromName: origin.name,
                    toName: dest.name,
                    estimatedFareMyr: midpoint,
                    distanceKm: estimateHaversineKm(origin.coords, dest.coords),
                  });
                  setSegmentSaved(true);
                  window.setTimeout(() => setSegmentSaved(false), 2200);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  segmentSaved
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200'
                }`}
              >
                <Check className={`w-3.5 h-3.5 ${segmentSaved ? 'opacity-100' : 'opacity-60'}`} />
                <span>
                  {segmentSaved
                    ? isBm
                      ? 'Segmen Disimpan!'
                      : 'Segment Saved!'
                    : isBm
                      ? 'Simpan Segmen'
                      : 'Save Segment'}
                </span>
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-stone-400">
              {isBm
                ? 'Tambah sekurang-kurangnya 2 hentian ke itinerari terselaras untuk memautkan tambang antara hentian.'
                : 'Add at least 2 stops to your synced itinerary to link stop-to-stop taxi fares.'}
            </p>
          )}
        </div>
      </div>

      {/* Exact Footer Note */}
      <div className="flex items-start gap-2 text-xs text-stone-400 leading-relaxed pt-1">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          {isBm
            ? 'Anggaran sahaja (tunai MYR, tanpa meter). Sahkan kadar tetap atau kadar jam yang tepat di kaunter teksi Terminal Freesia sebelum menaiki kenderaan.'
            : 'Estimate only (cash MYR, unmetered). Confirm exact fixed or hourly rate at the Terminal Freesia taxi counter before boarding.'}
        </span>
      </div>
    </section>
  );

  if (embedded) {
    return calculatorCard;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Kalkulator Tambang & Sewaan Teksi' : 'Taxi Fare & Charter Calculator'}
      className={`fixed inset-0 z-[136] flex flex-col bg-slate-950 text-stone-100 no-mobile-clamp overflow-hidden ${surfaceAnimClass}`}
    >
      <FullPageModalBackdrop modalId="taxi" />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      <header className="no-mobile-clamp shrink-0 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <CarTaxiFront className="w-5 h-5 text-amber-400" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
              {isBm ? 'Kalkulator Tambang Teksi' : 'Taxi Fare Calculator'}
            </h2>
            <p className="text-[11px] sm:text-xs text-stone-400 leading-snug whitespace-normal break-words mt-0.5">
              {isBm
                ? TANAH_RATA_BUS_TERMINAL.taxiStandNameBm
                : TANAH_RATA_BUS_TERMINAL.taxiStandName}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isBm ? 'Tutup Kalkulator Teksi' : 'Close Taxi Calculator'}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto mobile-fluid-scroll px-3.5 sm:px-6 py-4 sm:py-6 max-w-4xl w-full mx-auto">
        {calculatorCard}
      </div>
      </div>
    </div>
  );
};
