import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Bus,
  Calendar,
  CheckCircle,
  Clock,
  ExternalLink,
  Info,
  MapPin,
  Navigation,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { CamgoHazard, Language } from '../types';
import {
  ALL_BUS_ROUTE_ENTRIES,
  BUS_COMPANY_FILTERS,
  BUS_SCHEDULE_WINDOWS,
  BusCompanyFilter,
  BusRouteEntry,
  BusScheduleWindowId,
  TANAH_RATA_BUS_TERMINAL,
  getOperatorBookingUrl,
} from '../data/busSchedules';
import {
  cacheBusEntriesOffline,
  evaluateRouteDepartures,
  getDefaultBusScheduleWindow,
  getMalaysiaTimeParts,
  getNextDepartingBusFromEntries,
  getRoutesForScheduleWindow,
} from '../utils/mytBusEngine';
import { camgoHazardsService } from '../services/camgoHazardsService';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface BusScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onViewTerminalOnMap?: () => void;
}

function getCorridorStatusLabel(hazard: CamgoHazard, isBm: boolean): string {
  const cs = hazard.corridorStatus || hazard.laneState;
  if (cs === 'closed' || hazard.type === 'road_closure') {
    return isBm ? 'Laluan Ditutup' : 'Closed';
  }
  if (cs === 'diversion') {
    return isBm ? 'Lencongan Aktif (Dibuka)' : 'Diversion Open';
  }
  if (cs === 'single_lane') {
    return isBm ? '1 Lorong Dibuka' : '1-Lane Open';
  }
  if (cs === 'monitored') {
    return isBm ? 'Pemantauan Cerun' : 'Monitored';
  }
  return isBm ? 'Waspada Monsun' : 'Caution';
}

const ORIGIN_OPTIONS = [
  'All',
  'Cameron Highlands',
  'Kuala Lumpur',
  'Ipoh',
  'Penang',
  'Butterworth',
  'Jerantut',
  'Taman Negara',
];

const DESTINATION_OPTIONS = [
  'All',
  'Cameron Highlands',
  'Kuala Lumpur',
  'Ipoh',
  'Penang',
  'Butterworth',
  'Jerantut',
  'Taman Negara',
  'Bidor',
  'Tapah',
  'KLIA',
  'KLIA2',
];

export const BusScheduleModal: React.FC<BusScheduleModalProps> = ({
  isOpen,
  onClose,
  language,
  onViewTerminalOnMap,
}) => {
  const isBm = language === 'bm';
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [scheduleWindow, setScheduleWindow] = useState<BusScheduleWindowId>(() =>
    getDefaultBusScheduleWindow(new Date())
  );
  const [companyFilter, setCompanyFilter] = useState<BusCompanyFilter>('All');
  const [originFilter, setOriginFilter] = useState<string>('All');
  const [destinationFilter, setDestinationFilter] = useState<string>('All');
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [activeHazards, setActiveHazards] = useState<CamgoHazard[]>(() =>
    camgoHazardsService.getCachedActiveHazards()
  );

  useEffect(() => {
    if (!isOpen) return;
    const now = new Date();
    setNowDate(now);
    setScheduleWindow(getDefaultBusScheduleWindow(now));
    cacheBusEntriesOffline(ALL_BUS_ROUTE_ENTRIES);

    const timer = window.setInterval(() => {
      setNowDate(new Date());
    }, 30_000);

    const unsub = camgoHazardsService.subscribeActiveHazards((list) => {
      if (Array.isArray(list)) {
        setActiveHazards(list);
      }
    });

    return () => {
      window.clearInterval(timer);
      unsub();
    };
  }, [isOpen]);

  const mytNow = useMemo(() => getMalaysiaTimeParts(nowDate), [nowDate]);

  const windowRoutes = useMemo(
    () => getRoutesForScheduleWindow(scheduleWindow),
    [scheduleWindow]
  );

  const filteredRoutes = useMemo(() => {
    let list = windowRoutes;
    if (companyFilter !== 'All') {
      list = list.filter((r) => r.operators.includes(companyFilter));
    }
    if (originFilter !== 'All') {
      list = list.filter((r) => r.origin.toLowerCase() === originFilter.toLowerCase());
    }
    if (destinationFilter !== 'All') {
      list = list.filter((r) => r.destination.toLowerCase() === destinationFilter.toLowerCase());
    }
    return list;
  }, [windowRoutes, companyFilter, originFilter, destinationFilter]);

  const handleSwapDirection = () => {
    const prevOrigin = originFilter;
    setOriginFilter(destinationFilter);
    setDestinationFilter(prevOrigin);
  };

  const nextDepartureSummary = useMemo(() => {
    const fromChRoutes = filteredRoutes.filter(
      (r) => r.origin === 'Cameron Highlands'
    );
    const pool =
      fromChRoutes.length > 0
        ? fromChRoutes
        : filteredRoutes.length > 0
        ? filteredRoutes
        : windowRoutes;
    return getNextDepartingBusFromEntries(pool, nowDate);
  }, [filteredRoutes, windowRoutes, nowDate]);

  const activeHighwayAdvisories = useMemo(
    () => activeHazards.filter((h) => h && h.status !== 'cleared' && h.active !== false).slice(0, 3),
    [activeHazards]
  );

  if (!shouldRender) return null;

  const activeWindowMeta =
    BUS_SCHEDULE_WINDOWS.find((w) => w.id === scheduleWindow) ||
    BUS_SCHEDULE_WINDOWS[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Jadual & Tambang Bas Cameron Highlands' : 'Cameron Highlands Bus Schedules & Fares'}
      className={`fixed inset-0 z-[135] flex flex-col bg-slate-950 text-stone-100 no-mobile-clamp overflow-hidden ${surfaceAnimClass}`}
    >
      <FullPageModalBackdrop modalId="bus" />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="no-mobile-clamp shrink-0 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Bus className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {isBm ? 'Jadual & Tambang Bas' : 'Bus Schedules & Fares'}
              </h2>
              <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">
                MYT {mytNow.clock24h}
              </span>
              <span className="hidden sm:inline text-xs text-stone-400">·</span>
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-mono text-cyan-300">
                <WifiOff className="w-3 h-3" />
                <span>{isBm ? 'Luar Talian' : 'Offline Ready'}</span>
              </span>
            </div>
            <p className="no-mobile-clamp text-[11px] sm:text-xs text-stone-400 mt-0.5 leading-snug whitespace-normal break-words">
              {isBm ? TANAH_RATA_BUS_TERMINAL.nameBm : TANAH_RATA_BUS_TERMINAL.name} · {mytNow.dateLabelEn}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={isBm ? 'Tutup Jadual Bas' : 'Close Bus Schedules'}
          className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto mobile-fluid-scroll px-4 sm:px-6 py-4 sm:py-6 space-y-5 max-w-6xl w-full mx-auto">
        {/* Live Next Departure Banner */}
        {nextDepartureSummary && (
          <div className="no-mobile-clamp rounded-2xl bg-gradient-to-r from-emerald-950/80 via-stone-900 to-stone-900 border border-emerald-500/35 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono font-bold text-emerald-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isBm ? 'Bas Seterusnya' : 'Next Departure'} ·{' '}
                    {isBm
                      ? nextDepartureSummary.countdownBm
                      : nextDepartureSummary.countdownEn}
                  </span>
                </span>
                <span>·</span>
                <span>
                  {nextDepartureSummary.time24h} ({nextDepartureSummary.time12h})
                </span>
              </div>
              <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white leading-snug">
                {nextDepartureSummary.entry.origin} →{' '}
                <span className="text-emerald-300">
                  {nextDepartureSummary.entry.destination}
                </span>
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
                  {isBm ? 'Semua Trip:' : 'All Daily Trips:'}
                </span>
                {nextDepartureSummary.entry.departureTimes.map((t) => {
                  const isEarliestNext = t === nextDepartureSummary.time24h;
                  return (
                    <span
                      key={`banner-${t}`}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-mono tabular-nums ${
                        isEarliestNext
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 font-extrabold'
                          : 'bg-stone-950/80 border-white/10 text-stone-200'
                      }`}
                    >
                      {t}
                    </span>
                  );
                })}
              </div>
              <p className="no-mobile-clamp text-xs text-stone-300 tabular-nums">
                {nextDepartureSummary.entry.operators.join(' · ')} ·{' '}
                <span className="text-amber-300 font-bold">
                  {nextDepartureSummary.entry.priceDisplay}
                </span>
              </p>
            </div>

            {onViewTerminalOnMap && (
              <button
                type="button"
                onClick={onViewTerminalOnMap}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{isBm ? 'Terminal Freesia di Peta' : 'Terminal Freesia on Map'}</span>
              </button>
            )}
          </div>
        )}

        {/* Schedule Window Toggle + Company Filter */}
        <div className="no-mobile-clamp space-y-3">
          {/* Schedule Window Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="group"
              aria-label={isBm ? 'Tingkap Jadual' : 'Schedule Window'}
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-900 border border-white/10 w-full sm:w-auto"
            >
              {BUS_SCHEDULE_WINDOWS.map((win) => {
                const active = scheduleWindow === win.id;
                return (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => setScheduleWindow(win.id)}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-center leading-tight">
                      {isBm ? win.labelBm : win.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-stone-400">
              {isBm ? activeWindowMeta.subtitleBm : activeWindowMeta.subtitleEn} ·{' '}
              <span className="font-mono text-stone-200 tabular-nums">
                {filteredRoutes.length} {isBm ? 'laluan' : 'routes'}
              </span>
            </div>
          </div>

          {/* Company Filter */}
          <div
            role="group"
            aria-label={isBm ? 'Penapis Syarikat Bas' : 'Bus Company Filter'}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            {BUS_COMPANY_FILTERS.map((company) => {
              const active = companyFilter === company;
              const label =
                company === 'All' ? (isBm ? 'Semua Syarikat' : 'All') : company;
              return (
                <button
                  key={company}
                  type="button"
                  onClick={() => setCompanyFilter(company)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-stone-100 text-stone-950 border-stone-100'
                      : 'bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-white/10'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Origin -> Destination & Vice Versa Filter Row */}
          <div className="rounded-2xl bg-stone-900/90 border border-white/10 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold text-stone-300">
              <span>{isBm ? 'Penapis Asal & Destinasi (Origin ⇄ Destination)' : 'Origin & Destination Filter (Origin ⇄ Destination)'}</span>
              {(originFilter !== 'All' || destinationFilter !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setOriginFilter('All');
                    setDestinationFilter('All');
                  }}
                  className="text-xs text-emerald-400 hover:underline cursor-pointer"
                >
                  {isBm ? 'Reset Penapis' : 'Reset Filters'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr,auto,1fr] gap-2 items-center">
              {/* Origin Select */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-stone-400 uppercase">
                  {isBm ? 'Dari (Origin)' : 'From (Origin)'}
                </label>
                <select
                  value={originFilter}
                  onChange={(e) => setOriginFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-stone-950 border border-white/15 text-xs text-white font-bold focus:outline-none focus:border-emerald-500"
                >
                  {ORIGIN_OPTIONS.map((opt) => (
                    <option key={`orig-${opt}`} value={opt} className="bg-stone-900 text-white">
                      {opt === 'All' ? (isBm ? 'Semua Asal (All Origins)' : 'All Origins') : opt}
                    </option>
                  ))}
                </select>
              </div>

              {/* Swap Button */}
              <div className="flex justify-center sm:pt-5">
                <button
                  type="button"
                  onClick={handleSwapDirection}
                  className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-emerald-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  title="Swap Origin and Destination"
                  aria-label="Swap Origin and Destination"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  <span className="text-xs sm:hidden font-bold">{isBm ? 'Tukar Arah' : 'Swap'}</span>
                </button>
              </div>

              {/* Destination Select */}
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-stone-400 uppercase">
                  {isBm ? 'Ke (Destination)' : 'To (Destination)'}
                </label>
                <select
                  value={destinationFilter}
                  onChange={(e) => setDestinationFilter(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-stone-950 border border-white/15 text-xs text-white font-bold focus:outline-none focus:border-emerald-500"
                >
                  {DESTINATION_OPTIONS.map((opt) => (
                    <option key={`dest-${opt}`} value={opt} className="bg-stone-900 text-white">
                      {opt === 'All' ? (isBm ? 'Semua Destinasi (All Destinations)' : 'All Destinations') : opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Bus Route Cards: Full-Width Stacked Origin -> Destination, All Wrapped Departure Times, Ticket Price & Operator Badge */}
        <div className="no-mobile-clamp grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredRoutes.map((route: BusRouteEntry) => {
            const evaluated = evaluateRouteDepartures(route.departureTimes, mytNow);
            const activeOperatorLabel =
              companyFilter !== 'All'
                ? companyFilter
                : route.operators.join(' · ');

            return (
              <article
                key={route.id}
                className="no-mobile-clamp rounded-2xl bg-stone-900/85 border border-white/10 hover:border-emerald-500/35 p-4 flex flex-col justify-between gap-3.5 transition-colors shadow-lg"
              >
                {/* 1. ORIGIN -> DESTINATION (Full-width wrapping, zero truncate/ellipsis on mobile or desktop) */}
                <div className="w-full space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[10px] font-mono uppercase tracking-wider text-stone-400">
                    <span>
                      {isBm ? 'ASAL' : 'ORIGIN'} → {isBm ? 'DESTINASI' : 'DESTINATION'}
                    </span>
                    <span className="tabular-nums text-stone-400">
                      {route.departureTimes.length}{' '}
                      {route.departureTimes.length === 1
                        ? isBm
                          ? 'perjalanan'
                          : 'trip'
                        : isBm
                        ? 'perjalanan'
                        : 'trips'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 w-full">
                    <span className="no-mobile-clamp text-base font-heading font-extrabold text-white leading-snug">
                      {route.origin}
                    </span>
                    <ArrowRight className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="no-mobile-clamp text-base font-heading font-extrabold text-emerald-300 leading-snug">
                      {route.destination}
                    </span>
                  </div>
                </div>

                {/* 2. DEPARTURE TIMES (All daily trips wrapped cleanly via flex-wrap) */}
                <div className="pt-2.5 border-t border-white/10 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono uppercase tracking-wider text-stone-400">
                      {isBm ? 'WAKTU BERLEPAS (MYT)' : 'DEPARTURE TIMES (MYT)'}
                    </span>
                    {evaluated.nextSlot && (
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          evaluated.nextSlot.isBoardingSoon
                            ? 'text-amber-300'
                            : evaluated.nextSlot.isTomorrow
                            ? 'text-sky-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {isBm
                          ? evaluated.nextSlot.countdownBm
                          : evaluated.nextSlot.countdownEn}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {evaluated.slots.map((slot) => {
                      const isNext = slot.status === 'next';
                      const isDeparted = slot.status === 'departed';
                      return (
                        <span
                          key={`${route.id}-${slot.time24h}`}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums ${
                            isNext
                              ? slot.isBoardingSoon
                                ? 'bg-amber-500/25 border-amber-400 text-amber-100 font-extrabold'
                                : 'bg-emerald-500/25 border-emerald-400 text-emerald-100 font-extrabold'
                              : isDeparted
                              ? 'bg-stone-950/65 border-white/10 text-stone-300'
                              : 'bg-stone-950/90 border-white/15 text-stone-100 font-semibold'
                          }`}
                        >
                          {slot.time24h}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* 3. TICKET PRICE, COMPANY BADGE & ONLINE BOOKING LINK */}
                <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                      {isBm ? 'HARGA TIKET' : 'TICKET PRICE'}
                    </span>
                    <span className="text-base sm:text-lg font-heading font-extrabold text-amber-300 tabular-nums">
                      {route.priceDisplay}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 rounded-md bg-stone-800 border border-white/10 text-[11px] font-mono font-bold text-emerald-300">
                      {activeOperatorLabel}
                    </span>
                    <a
                      href={getOperatorBookingUrl(route.primaryOperator)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow cursor-pointer transition-colors"
                      title={`Book online with ${route.primaryOperator}`}
                    >
                      <span>{isBm ? 'Tempah Online' : 'Book Online'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Compact Travel Time Disclaimer */}
        <div className="rounded-xl bg-stone-900/70 border border-white/10 px-3.5 py-2.5 flex items-start sm:items-center gap-2 text-xs text-stone-300">
          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            {isBm
              ? 'Penafian: Masa perjalanan sebenar berbeza bergantung pada keadaan trafik, cuaca, dan pengendali bas.'
              : 'Disclaimer: Actual travel times vary depending on traffic, weather, and operator.'}
          </span>
        </div>

        {/* Live Highway Corridor Advisories Strip */}
        {activeHighwayAdvisories.length > 0 && (
          <div className="no-mobile-clamp rounded-2xl bg-stone-900/75 border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-stone-300">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{isBm ? 'Status Koridor Lebuh Raya Semasa' : 'Live Access Corridor Status'}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {activeHighwayAdvisories.map((hazard) => {
                const isClosed =
                  hazard.corridorStatus === 'closed' || hazard.type === 'road_closure';
                return (
                  <div
                    key={hazard.id}
                    className={`rounded-xl p-3 border text-xs space-y-1 ${
                      isClosed
                        ? 'bg-rose-950/35 border-rose-500/35 text-rose-200'
                        : 'bg-stone-950/80 border-white/10 text-stone-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold">
                      <span>{hazard.corridor || 'Cameron Access'}</span>
                      <span className={isClosed ? 'text-rose-300' : 'text-amber-300'}>
                        {getCorridorStatusLabel(hazard, isBm)}
                      </span>
                    </div>
                    <p className="no-mobile-clamp text-stone-300 leading-snug">
                      {isBm
                        ? hazard.titleBm || hazard.title
                        : hazard.titleEn || hazard.title}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Terminal Freesia Bus Station Card (Bus Hub Only) */}
        <div className="no-mobile-clamp rounded-2xl bg-stone-900/90 border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Hab Bas Utama Tanah Tinggi' : 'Primary Highland Bus Terminal'}</span>
            </div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white">
              {isBm ? TANAH_RATA_BUS_TERMINAL.nameBm : TANAH_RATA_BUS_TERMINAL.name}
            </h3>
            <p className="no-mobile-clamp text-xs text-stone-300">{TANAH_RATA_BUS_TERMINAL.address}</p>
            <p className="no-mobile-clamp text-xs text-stone-400 leading-relaxed">
              {isBm
                ? 'Kaunter tiket bas ekspres & kawasan menunggu bas (Unititi Express, CS Travel & Tours, Pahang Lin Siong, Perak Transit).'
                : 'Express coach ticket counters & boarding bays (Unititi Express, CS Travel & Tours, Pahang Lin Siong, Perak Transit).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onViewTerminalOnMap && (
              <button
                type="button"
                onClick={onViewTerminalOnMap}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{isBm ? 'Lihat di Peta' : 'Pin on Map'}</span>
              </button>
            )}
            <a
              href={TANAH_RATA_BUS_TERMINAL.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-xs font-bold text-stone-100 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Google Maps</span>
            </a>
            <a
              href={TANAH_RATA_BUS_TERMINAL.wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-xs font-bold text-stone-100 inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Navigation className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Waze</span>
            </a>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
