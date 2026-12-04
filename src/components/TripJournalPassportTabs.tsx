import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Fuel,
  Hotel,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Receipt,
  RefreshCw,
  Route,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Tag,
  Ticket,
  Trash2,
  TrendingUp,
  Users,
  Utensils,
  CarTaxiFront,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CamgoHazard,
  HazardAlert,
  HighlandExpenseCategory,
  Language,
  PassportCloudState,
  PendingReceiptOcr,
  Place,
  SpendingBenchmarkEntry,
  StampCategoryBucket,
  Township,
  TrafficAlert,
  TripCapsule,
  TripExpense,
  TripStop,
  TripStopSlot,
  TripTravelTier,
  WeatherData,
} from '../types';
import {
  EXPLORER_RANKS,
  HIGHLAND_EXPENSE_CATEGORIES,
  JOURNAL_ZONES,
  PASSPORT_STAMP_CATALOG,
  STAMP_CATEGORY_BUCKETS,
  STARTER_ITINERARY_TEMPLATES,
  applyStopOptimizationSwap,
  buildRecommendedItineraryStops,
  checkInTripStop,
  compressReceiptImageForOcr,
  computeExplorerRank,
  computePredictiveBudget,
  computeTripDays,
  deleteTripCapsule,
  evaluateStopWeatherTrafficAdvisory,
  flushPendingReceiptOcrQueue,
  getPassportStampsWithStatus,
  mintPassportStamp,
  parseOrQueueReceiptImage,
  savePassportState,
  submitAnonymizedSpendingBenchmark,
  upsertTripCapsule,
} from '../services/tripJournalService';

const TOWNSHIPS_LIST: Township[] = [
  'Brinchang',
  'Tanah Rata',
  'Kea Farm',
  'Ringlet',
  'Tringkap',
  'Kampung Raja',
  'Habu',
  'Bertam Valley',
];

const EXPENSE_CATEGORY_META: Record<
  HighlandExpenseCategory,
  { barClass: string; badgeClass: string; icon: React.ReactNode }
> = {
  'Fuel & Toll': {
    barClass: 'bg-sky-500',
    badgeClass: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
    icon: <Fuel className="w-3.5 h-3.5 text-sky-400" />,
  },
  Accommodation: {
    barClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300',
    icon: <Hotel className="w-3.5 h-3.5 text-indigo-400" />,
  },
  'Food & Steamboat': {
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
    icon: <Utensils className="w-3.5 h-3.5 text-amber-400" />,
  },
  'Farm & Attraction Tickets': {
    barClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
    icon: <Ticket className="w-3.5 h-3.5 text-emerald-400" />,
  },
  'Taxi & Transport': {
    barClass: 'bg-cyan-500',
    badgeClass: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300',
    icon: <CarTaxiFront className="w-3.5 h-3.5 text-cyan-400" />,
  },
  'Produce & Souvenirs': {
    barClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
    icon: <ShoppingBag className="w-3.5 h-3.5 text-rose-400" />,
  },
};

interface SharedTabProps {
  uid?: string | null;
  language: Language;
  trips: TripCapsule[];
  selectedTripId: string | null;
  onSelectTripId: (id: string) => void;
  passportState: PassportCloudState;
  benchmarks: SpendingBenchmarkEntry[];
  pendingOcrQueue: PendingReceiptOcr[];
  onRefreshState: () => void;
  cardSurfaceClass: string;
  innerTileClass: string;
  mutedTextClass: string;
}

interface TripJournalTabProps extends SharedTabProps {
  places: Place[];
  weatherList: WeatherData[];
  trafficAlerts: TrafficAlert[];
  hazards: HazardAlert[];
  camgoHazards: CamgoHazard[];
  onOpenRecapModal: (trip: TripCapsule) => void;
  onJumpToExpenses: (tripId: string) => void;
}

export const TripJournalTabView: React.FC<TripJournalTabProps> = ({
  uid,
  language,
  trips,
  selectedTripId,
  onSelectTripId,
  passportState,
  benchmarks,
  onRefreshState,
  places,
  weatherList,
  trafficAlerts,
  hazards,
  camgoHazards,
  onOpenRecapModal,
  onJumpToExpenses,
  cardSurfaceClass,
  innerTileClass,
  mutedTextClass,
}) => {
  const isBm = language === 'bm';
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [tripTitle, setTripTitle] = useState('');
  const [tripStartDate, setTripStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tripEndDate, setTripEndDate] = useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  );
  const [tripPax, setTripPax] = useState<number>(4);
  const [tripTier, setTripTier] = useState<TripTravelTier>('Family');
  const [tripTownship, setTripTownship] = useState<Township>('Brinchang');
  const [showArchived, setShowArchived] = useState(false);

  // Add Stop inline form
  const [newStopTitle, setNewStopTitle] = useState('');
  const [newStopDay, setNewStopDay] = useState<number>(1);
  const [newStopSlot, setNewStopSlot] = useState<TripStopSlot>('morning');
  const [newStopTownship, setNewStopTownship] = useState<Township>('Brinchang');
  const [newStopOutdoor, setNewStopOutdoor] = useState<boolean>(true);
  const [selectedPresetStampId, setSelectedPresetStampId] = useState<string>('');

  const [checkingStopId, setCheckingStopId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(
    null
  );

  const visibleTrips = useMemo(
    () => trips.filter((t) => (showArchived ? true : t.status !== 'archived')),
    [trips, showArchived]
  );

  const activeTrip = useMemo(() => {
    if (selectedTripId) {
      const found = trips.find((t) => t.id === selectedTripId);
      if (found) return found;
    }
    return visibleTrips[0] || trips[0] || null;
  }, [trips, visibleTrips, selectedTripId]);

  const showNotice = (tone: 'ok' | 'warn', text: string) => {
    setStatusNotice({ tone, text });
    window.setTimeout(() => setStatusNotice(null), 5000);
  };

  const openCreateForm = () => {
    setEditingTripId(null);
    setTripTitle('');
    setTripStartDate(new Date().toISOString().slice(0, 10));
    setTripEndDate(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
    setTripPax(4);
    setTripTier('Family');
    setTripTownship('Brinchang');
    setShowCreateForm(true);
  };

  const openEditForm = (trip: TripCapsule) => {
    setEditingTripId(trip.id);
    setTripTitle(trip.title);
    setTripStartDate(trip.startDate);
    setTripEndDate(trip.endDate);
    setTripPax(trip.paxCount);
    setTripTier(trip.travelTier);
    setTripTownship(
      (TOWNSHIPS_LIST.includes(trip.township as Township)
        ? trip.township
        : 'Brinchang') as Township
    );
    setShowCreateForm(true);
  };

  const handleSaveTripCapsule = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = computeTripDays(tripStartDate, tripEndDate);
    const pred = computePredictiveBudget({
      days,
      paxCount: tripPax,
      travelTier: tripTier,
      township: tripTownship,
      userTrips: trips,
      communityBenchmarks: benchmarks,
    });

    const existing = editingTripId ? trips.find((t) => t.id === editingTripId) : null;
    const capsule: TripCapsule = existing
      ? {
          ...existing,
          title: tripTitle.trim() || `${days}D ${tripTier} — ${tripTownship}`,
          startDate: tripStartDate,
          endDate: tripEndDate,
          paxCount: tripPax,
          travelTier: tripTier,
          township: tripTownship,
          predictedBudgetMinRm: pred.minRm,
          predictedBudgetMaxRm: pred.maxRm,
          updatedAt: new Date().toISOString(),
        }
      : {
          id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          uid: uid || undefined,
          title: tripTitle.trim() || `${days}D ${tripTier} — ${tripTownship}`,
          startDate: tripStartDate,
          endDate: tripEndDate,
          paxCount: tripPax,
          travelTier: tripTier,
          township: tripTownship,
          status: 'active',
          stops: buildRecommendedItineraryStops({
            days,
            township: tripTownship,
            travelTier: tripTier,
            places,
          }),
          expenses: [],
          stampsEarnedIds: [],
          predictedBudgetMinRm: pred.minRm,
          predictedBudgetMaxRm: pred.maxRm,
          shareAnonymizedBenchmark: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

    await upsertTripCapsule(capsule, uid);
    onSelectTripId(capsule.id);
    onRefreshState();
    setShowCreateForm(false);
    showNotice(
      'ok',
      existing
        ? isBm
          ? 'Kapsul perjalanan dikemas kini.'
          : 'Trip capsule updated.'
        : isBm
        ? 'Kapsul perjalanan baharu dicipta dengan hentian pintar!'
        : 'New trip capsule created with weather-smart stops!'
    );
  };

  const handleApplyStarterTemplate = async (templateId: string) => {
    const tpl = STARTER_ITINERARY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const today = new Date().toISOString().slice(0, 10);
    const pred = computePredictiveBudget({
      days: tpl.days,
      paxCount: 2,
      travelTier: tpl.tier,
      township: tpl.township,
      userTrips: trips,
      communityBenchmarks: benchmarks,
    });
    const newTrip: TripCapsule = {
      id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      uid: uid || undefined,
      title: isBm ? tpl.titleBm : tpl.titleEn,
      startDate: today,
      endDate: today,
      paxCount: 2,
      travelTier: tpl.tier,
      township: tpl.township,
      status: 'active',
      stops: tpl.stops.map((st, idx) => ({
        ...st,
        id: `stop-tpl-${Date.now().toString(36)}-${idx}`,
        checkedInAt: null,
        checkInMethod: null,
      })),
      expenses: [],
      stampsEarnedIds: [],
      predictedBudgetMinRm: pred.minRm,
      predictedBudgetMaxRm: pred.maxRm,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await upsertTripCapsule(newTrip, uid);
    onSelectTripId(newTrip.id);
    onRefreshState();
    showNotice(
      'ok',
      isBm ? `Templat "${tpl.titleBm}" ditambah!` : `Loaded starter template "${tpl.titleEn}"!`
    );
  };

  const handleAddStopToActiveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;

    const catalogStamp = selectedPresetStampId
      ? PASSPORT_STAMP_CATALOG.find((s) => s.id === selectedPresetStampId)
      : null;

    const title = catalogStamp ? catalogStamp.title : newStopTitle.trim();
    if (!title) return;

    const slotTimeMap: Record<TripStopSlot, string> = {
      morning: '08:45 AM',
      midday: '11:30 AM',
      afternoon: '02:30 PM',
      evening: '06:15 PM',
    };

    const newStop: TripStop = {
      id: `stop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
      title,
      township: (catalogStamp?.townshipLabel as Township) || newStopTownship,
      dayNumber: newStopDay,
      slot: newStopSlot,
      timeLabel: slotTimeMap[newStopSlot],
      category:
        catalogStamp?.bucket === 'Trails'
          ? 'Trail'
          : catalogStamp?.bucket === 'Tea Estates'
          ? 'Tea Estate'
          : 'Attraction',
      isOutdoor: newStopOutdoor,
      lat: catalogStamp?.lat ?? 4.4926,
      lng: catalogStamp?.lng ?? 101.3865,
      stampId: catalogStamp?.id,
      estimatedCostRm: 15,
      checkedInAt: null,
      checkInMethod: null,
    };

    await upsertTripCapsule(
      {
        ...activeTrip,
        stops: [...activeTrip.stops, newStop],
      },
      uid
    );
    setNewStopTitle('');
    setSelectedPresetStampId('');
    onRefreshState();
  };

  const handleStopCheckIn = async (stopId: string, mode: 'gps' | 'manual') => {
    if (!activeTrip || checkingStopId) return;
    setCheckingStopId(stopId);
    try {
      const result = await checkInTripStop({
        trip: activeTrip,
        stopId,
        mode,
        uid,
      });
      onRefreshState();
      showNotice(result.success ? 'ok' : 'warn', isBm ? result.messageBm : result.messageEn);
    } finally {
      setCheckingStopId(null);
    }
  };

  const handleSwapStop = async (
    stopId: string,
    action: 'morning_slot' | 'indoor_stop',
    indoorOpt?: ReturnType<typeof evaluateStopWeatherTrafficAdvisory> extends infer R
      ? R extends { indoorOption: infer I }
        ? I
        : undefined
      : undefined
  ) => {
    if (!activeTrip) return;
    const swapped = applyStopOptimizationSwap(activeTrip, stopId, action, indoorOpt);
    await upsertTripCapsule(swapped, uid);
    onRefreshState();
    showNotice(
      'ok',
      action === 'morning_slot'
        ? isBm
          ? 'Hentian dipindahkan ke slot pagi (08:30 AM) untuk elak hujan/sesak.'
          : 'Stop moved to 08:30 AM Morning slot to avoid rain & FT59 congestion!'
        : isBm
        ? 'Hentian ditukar kepada pilihan dalam bangunan berdekatan.'
        : 'Swapped to nearby indoor highland sanctuary!'
    );
  };

  const handleDeleteStop = async (stopId: string) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      {
        ...activeTrip,
        stops: activeTrip.stops.filter((s) => s.id !== stopId),
      },
      uid
    );
    onRefreshState();
  };

  const handleToggleTripStatus = async (
    trip: TripCapsule,
    nextStatus: TripCapsule['status']
  ) => {
    const updated: TripCapsule = { ...trip, status: nextStatus };
    await upsertTripCapsule(updated, uid);
    if (nextStatus === 'completed' && updated.shareAnonymizedBenchmark) {
      await submitAnonymizedSpendingBenchmark(updated);
    }
    onRefreshState();
    showNotice(
      'ok',
      nextStatus === 'completed'
        ? isBm
          ? 'Perjalanan ditanda selesai!'
          : 'Trip marked completed!'
        : isBm
        ? `Status perjalanan dikemas kini (${nextStatus}).`
        : `Trip status updated to ${nextStatus}.`
    );
  };

  const handleDeleteTrip = async (tripId: string) => {
    await deleteTripCapsule(tripId, uid);
    onRefreshState();
  };

  const activeTripSpend = useMemo(() => {
    if (!activeTrip) return 0;
    return (activeTrip.expenses || []).reduce((acc, e) => acc + (Number(e.amountRm) || 0), 0);
  }, [activeTrip]);

  return (
    <div className="space-y-4">
      {/* Top Action Strip */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                {isBm
                  ? 'Jurnal Perjalanan & Pengurusan Jadual'
                  : 'Highland Trip Capsules & Smart Itinerary'}
              </span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              {isBm
                ? 'Rancang jadual luar talian, daftar masuk GPS 150m & kumpul cop pasport.'
                : 'Offline-first trip planner with 150m GPS check-in, stamp minting & FT59/weather auto-swaps.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-900 border border-white/10 text-xs font-bold text-stone-300 hover:text-white cursor-pointer flex items-center gap-1.5"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{showArchived ? (isBm ? 'Sorok Arkib' : 'Hide Archived') : isBm ? 'Lihat Arkib' : 'Archived'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Plus className="w-4 h-4" />
              <span>{isBm ? 'Cipta Trip Baharu' : 'New Trip Capsule'}</span>
            </button>
          </div>
        </div>

        {/* Starter 1-Day Templates (Valley Newcomer Perk unlocked immediately) */}
        <div className={`rounded-2xl p-3 border ${innerTileClass} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}>
          <div className="text-xs">
            <span className="font-bold text-emerald-300 mr-1.5">
              Valley Newcomer Perk:
            </span>
            <span className="text-stone-300">
              {isBm ? 'Templat Jadual 1-Hari Segera' : 'One-Tap 1-Day Highland Templates'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {STARTER_ITINERARY_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyStarterTemplate(tpl.id)}
                className="min-h-[34px] px-3 py-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-bold cursor-pointer transition-colors"
              >
                + {isBm ? tpl.titleBm : tpl.titleEn}
              </button>
            ))}
          </div>
        </div>

        {/* Trip Selector Pills */}
        {visibleTrips.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {visibleTrips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => onSelectTripId(trip.id)}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-2 ${
                    isSelected
                      ? 'bg-emerald-500/20 border-emerald-400 text-white shadow'
                      : `${innerTileClass} text-stone-300 hover:border-white/25`
                  }`}
                >
                  <span>{trip.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-stone-900 text-[10px] font-mono text-stone-300">
                    {trip.status}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {statusNotice && (
        <div
          className={`rounded-2xl px-4 py-3 border text-xs font-bold flex items-center gap-2 ${
            statusNotice.tone === 'ok'
              ? 'bg-emerald-950/80 border-emerald-500/45 text-emerald-200'
              : 'bg-amber-950/80 border-amber-500/45 text-amber-200'
          }`}
        >
          {statusNotice.tone === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>{statusNotice.text}</span>
        </div>
      )}

      {/* Create / Edit Trip Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSaveTripCapsule}
          className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-heading font-extrabold text-white">
              {editingTripId
                ? isBm
                  ? 'Sunting Kapsul Perjalanan'
                  : 'Edit Trip Capsule'
                : isBm
                ? 'Cipta Kapsul Perjalanan Baharu'
                : 'Create New Trip Capsule'}
            </h4>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="p-1.5 rounded-lg text-stone-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Tajuk Perjalanan' : 'Trip Title'}
              </label>
              <input
                type="text"
                value={tripTitle}
                onChange={(e) => setTripTitle(e.target.value)}
                placeholder="e.g. Family Mossy & Tea Escape"
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Tarikh Mula' : 'Start Date'}
              </label>
              <input
                type="date"
                value={tripStartDate}
                onChange={(e) => setTripStartDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Tarikh Tamat' : 'End Date'}
              </label>
              <input
                type="date"
                value={tripEndDate}
                min={tripStartDate}
                onChange={(e) => setTripEndDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Bilangan Pax' : 'Pax Count'}
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={tripPax}
                onChange={(e) => setTripPax(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Gaya Perjalanan' : 'Travel Tier'}
              </label>
              <select
                value={tripTier}
                onChange={(e) => setTripTier(e.target.value as TripTravelTier)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              >
                <option value="Budget">Budget</option>
                <option value="Family">Family</option>
                <option value="Leisure">Leisure</option>
              </select>
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">
                {isBm ? 'Pekan Utama' : 'Primary Township'}
              </label>
              <select
                value={tripTownship}
                onChange={(e) => setTripTownship(e.target.value as Township)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              >
                {TOWNSHIPS_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs font-bold cursor-pointer"
            >
              {isBm ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer"
            >
              {editingTripId ? (isBm ? 'Simpan' : 'Save Changes') : isBm ? 'Cipta Kapsul' : 'Create Capsule'}
            </button>
          </div>
        </form>
      )}

      {/* Active Trip Workspace */}
      {!activeTrip ? (
        <div className={`rounded-3xl p-8 border text-center space-y-3 ${cardSurfaceClass}`}>
          <Compass className="w-10 h-10 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">
            {isBm ? 'Belum ada kapsul perjalanan aktif.' : 'No active Highland Trip Capsule yet.'}
          </p>
          <p className={`text-xs max-w-md mx-auto ${mutedTextClass}`}>
            {isBm
              ? 'Cipta perjalanan baharu atau pilih templat 1-hari di atas untuk mula merancang, menjejak kos & mengumpul cop pasport.'
              : 'Create a trip capsule or apply one of the instant 1-Day templates above to start GPS check-ins, expense logging & stamp collection.'}
          </p>
        </div>
      ) : (
        <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
          {/* Capsule Summary Header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold uppercase">
                  {activeTrip.status}
                </span>
                <span className="text-xs font-mono text-stone-400">
                  {activeTrip.startDate} → {activeTrip.endDate} · {activeTrip.township} ·{' '}
                  {activeTrip.paxCount} Pax ({activeTrip.travelTier})
                </span>
              </div>
              <h4 className="text-lg font-heading font-extrabold text-white">
                {activeTrip.title}
              </h4>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-emerald-300 font-bold">
                  {isBm ? 'Perbelanjaan: ' : 'Spent: '}RM {activeTripSpend.toFixed(2)}
                </span>
                <span className="text-stone-400">
                  (RM {(activeTripSpend / Math.max(1, activeTrip.paxCount)).toFixed(2)}/pax)
                </span>
                {activeTrip.predictedBudgetMinRm && (
                  <span className="text-amber-300">
                    {isBm ? 'Angg. Bajet: ' : 'Est. Budget: '}RM {activeTrip.predictedBudgetMinRm}–RM{' '}
                    {activeTrip.predictedBudgetMaxRm}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onJumpToExpenses(activeTrip.id)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{isBm ? 'Rekod Kos' : 'Log Expense'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenRecapModal(activeTrip)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isBm ? 'Kad Ringkasan' : 'Share Trip Recap'}</span>
              </button>
              <button
                type="button"
                onClick={() => openEditForm(activeTrip)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold cursor-pointer"
              >
                {isBm ? 'Sunting' : 'Edit'}
              </button>
              {activeTrip.status !== 'completed' && (
                <button
                  type="button"
                  onClick={() => handleToggleTripStatus(activeTrip, 'completed')}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer"
                >
                  {isBm ? 'Tamat & Simpan' : 'Complete Trip'}
                </button>
              )}
              {activeTrip.status !== 'archived' && (
                <button
                  type="button"
                  onClick={() => handleToggleTripStatus(activeTrip, 'archived')}
                  aria-label="Archive trip"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-400 hover:text-white text-xs cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteTrip(activeTrip.id)}
                aria-label="Delete trip"
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-rose-950/60 border border-white/10 text-stone-400 hover:text-rose-300 text-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Privacy-Safe Benchmark Opt-In */}
          <label className={`rounded-2xl px-3.5 py-2.5 border ${innerTileClass} flex items-center justify-between gap-3 cursor-pointer text-xs`}>
            <div className="space-y-0.5">
              <div className="font-bold text-stone-200">
                {isBm
                  ? 'Kongsi Purata Perbelanjaan Tanpa Nama (Tanpa Data Peribadi)'
                  : 'Opt-in: Share Anonymized Trip Total to Community Cost Predictor'}
              </div>
              <div className={`text-[11px] ${mutedTextClass}`}>
                {isBm
                  ? 'Hanya jumlah RM, pekan & tempoh dikongsi — tiada nama, e-mel atau nota disimpan.'
                  : 'Zero PII: only township, days, pax, tier & category totals are saved for community averages.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(activeTrip.shareAnonymizedBenchmark)}
              onChange={async (e) => {
                const next = { ...activeTrip, shareAnonymizedBenchmark: e.target.checked };
                await upsertTripCapsule(next, uid);
                if (e.target.checked && next.expenses.length > 0) {
                  await submitAnonymizedSpendingBenchmark(next);
                }
                onRefreshState();
              }}
              className="w-4 h-4 accent-emerald-500 cursor-pointer shrink-0"
            />
          </label>

          {/* Ordered Stops List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-mono uppercase tracking-wider text-stone-400 font-bold">
                {isBm ? 'Jadual Hentian & Daftar Masuk' : 'Ordered Itinerary Stops & Check-In'} (
                {activeTrip.stops.filter((s) => Boolean(s.checkedInAt)).length}/
                {activeTrip.stops.length})
              </h5>
            </div>

            {activeTrip.stops.length === 0 ? (
              <div className={`rounded-2xl p-5 border text-center text-xs ${mutedTextClass} ${innerTileClass}`}>
                {isBm
                  ? 'Tiada hentian lagi. Tambah lokasi di bawah.'
                  : 'No stops yet. Add your first highland destination below.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeTrip.stops.map((stop) => {
                  const advisory = evaluateStopWeatherTrafficAdvisory({
                    stop,
                    weatherList,
                    trafficAlerts,
                    hazards,
                    camgoHazards,
                  });
                  const checkedIn = Boolean(stop.checkedInAt);
                  const isChecking = checkingStopId === stop.id;

                  return (
                    <div
                      key={stop.id}
                      className={`rounded-2xl p-3.5 border space-y-2.5 ${
                        checkedIn
                          ? 'bg-emerald-950/35 border-emerald-500/45'
                          : innerTileClass
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                            <span className="px-2 py-0.5 rounded bg-stone-900 border border-white/10 text-amber-300 font-bold">
                              Day {stop.dayNumber} · {stop.timeLabel}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-stone-900 text-stone-300">
                              {stop.township}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-stone-900 text-emerald-300">
                              {stop.isOutdoor ? 'Outdoor' : 'Indoor'} · {stop.category}
                            </span>
                            {checkedIn && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold flex items-center gap-1">
                                <Check className="w-3 h-3" />
                                {stop.checkInMethod === 'gps_proximity'
                                  ? 'GPS Verified'
                                  : stop.checkInMethod === 'ar_marker'
                                  ? 'AR Marker'
                                  : stop.checkInMethod === 'trail_checkin'
                                  ? 'Trail Check-In'
                                  : 'Checked In'}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-extrabold text-white">{stop.title}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {!checkedIn && (
                            <>
                              <button
                                type="button"
                                disabled={isChecking}
                                onClick={() => handleStopCheckIn(stop.id, 'gps')}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                {isChecking ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Navigation className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isBm ? 'Daftar Masuk & Cop' : 'Check-In & Collect Stamp'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={isChecking}
                                onClick={() => handleStopCheckIn(stop.id, 'manual')}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-[11px] font-semibold cursor-pointer"
                              >
                                {isBm ? 'Manual' : 'Manual'}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteStop(stop.id)}
                            aria-label="Remove stop"
                            className="min-h-[36px] min-w-[36px] rounded-xl bg-stone-900 hover:bg-rose-950/60 border border-white/10 text-stone-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Weather & Traffic-Aware Reordering Chip */}
                      {advisory && (
                        <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2 text-xs text-amber-200 font-semibold">
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <span>{isBm ? advisory.chipBm : advisory.chipEn}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSwapStop(stop.id, 'morning_slot')}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-extrabold cursor-pointer"
                            >
                              {isBm ? 'Tukar ke Pagi' : 'Move to Morning'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSwapStop(stop.id, 'indoor_stop', advisory.indoorOption)
                              }
                              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-amber-400/40 text-amber-200 text-[11px] font-bold cursor-pointer"
                            >
                              {isBm
                                ? `Tukar: ${advisory.indoorOption.title}`
                                : `Swap: ${advisory.indoorOption.title}`}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add Stop Form */}
            <form
              onSubmit={handleAddStopToActiveTrip}
              className={`rounded-2xl p-3.5 border ${innerTileClass} space-y-2.5`}
            >
              <div className="text-xs font-bold text-stone-300">
                {isBm ? '+ Tambah Hentian ke Jadual' : '+ Add Stop to Itinerary'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
                <select
                  value={selectedPresetStampId}
                  onChange={(e) => setSelectedPresetStampId(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-white outline-none"
                >
                  <option value="">
                    {isBm ? '-- Pilih Lokasi Pasport (Pilihan) --' : '-- Pick Passport Attraction (Optional) --'}
                  </option>
                  {PASSPORT_STAMP_CATALOG.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.title} ({st.townshipLabel})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newStopTitle}
                  onChange={(e) => setNewStopTitle(e.target.value)}
                  disabled={Boolean(selectedPresetStampId)}
                  placeholder={isBm ? 'Atau taip nama tempat...' : 'Or type custom stop...'}
                  className="px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-white outline-none disabled:opacity-50"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={newStopDay}
                    onChange={(e) => setNewStopDay(Number(e.target.value) || 1)}
                    className="px-2 py-2 rounded-xl bg-stone-900 border border-white/10 text-white outline-none"
                  >
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>
                        Day {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newStopSlot}
                    onChange={(e) => setNewStopSlot(e.target.value as TripStopSlot)}
                    className="px-2 py-2 rounded-xl bg-stone-900 border border-white/10 text-white outline-none"
                  >
                    <option value="morning">Morning</option>
                    <option value="midday">Midday</option>
                    <option value="afternoon">Afternoon</option>
                    <option value="evening">Evening</option>
                  </select>
                </div>
                <select
                  value={newStopTownship}
                  onChange={(e) => setNewStopTownship(e.target.value as Township)}
                  disabled={Boolean(selectedPresetStampId)}
                  className="px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-white outline-none disabled:opacity-50"
                >
                  {TOWNSHIPS_LIST.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-stone-300 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={newStopOutdoor}
                      onChange={(e) => setNewStopOutdoor(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span>Outdoor</span>
                  </label>
                  <button
                    type="submit"
                    className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                  >
                    {isBm ? 'Tambah' : 'Add Stop'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Expense Tracker, Receipt OCR & Predictive Budget Tab
// ============================================================================

export const ExpensePredictorTabView: React.FC<SharedTabProps> = ({
  uid,
  language,
  trips,
  selectedTripId,
  onSelectTripId,
  passportState,
  benchmarks,
  pendingOcrQueue,
  onRefreshState,
  cardSurfaceClass,
  innerTileClass,
  mutedTextClass,
}) => {
  const isBm = language === 'bm';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeTrip = useMemo(() => {
    if (selectedTripId) {
      const f = trips.find((t) => t.id === selectedTripId);
      if (f) return f;
    }
    return trips.find((t) => t.status === 'active') || trips[0] || null;
  }, [trips, selectedTripId]);

  const customTagsUnlocked = passportState.totalCollected >= 3; // Tea Trail Wanderer perk

  const [expTitle, setExpTitle] = useState('');
  const [expMerchant, setExpMerchant] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] =
    useState<HighlandExpenseCategory>('Food & Steamboat');
  const [expTag, setExpTag] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string>('');

  const prediction = useMemo(() => {
    const days = activeTrip ? computeTripDays(activeTrip.startDate, activeTrip.endDate) : 2;
    return computePredictiveBudget({
      days,
      paxCount: activeTrip?.paxCount || 4,
      travelTier: activeTrip?.travelTier || 'Family',
      township: activeTrip?.township || 'Brinchang',
      userTrips: trips,
      communityBenchmarks: benchmarks,
    });
  }, [activeTrip, trips, benchmarks]);

  const categoryTotals = useMemo(() => {
    const map: Record<HighlandExpenseCategory, number> = {
      'Fuel & Toll': 0,
      Accommodation: 0,
      'Food & Steamboat': 0,
      'Farm & Attraction Tickets': 0,
      'Taxi & Transport': 0,
      'Produce & Souvenirs': 0,
    };
    let grand = 0;
    for (const exp of activeTrip?.expenses || []) {
      const v = Math.max(0, Number(exp.amountRm) || 0);
      if (map[exp.category] !== undefined) map[exp.category] += v;
      grand += v;
    }
    return { map, grand };
  }, [activeTrip?.expenses]);

  const handleAddManualExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(expAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;

    let targetTrip = activeTrip;
    const nowIso = new Date().toISOString();
    if (!targetTrip) {
      const today = nowIso.slice(0, 10);
      targetTrip = {
        id: `trip-${Date.now().toString(36)}`,
        uid: uid || undefined,
        title: 'My Cameron Highlands Trip',
        startDate: today,
        endDate: today,
        paxCount: 2,
        travelTier: 'Family',
        township: 'Brinchang',
        status: 'active',
        stops: [],
        expenses: [],
        stampsEarnedIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const newExpense: TripExpense = {
      id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tripId: targetTrip.id,
      title: expTitle.trim() || expMerchant.trim() || expCategory,
      merchant: expMerchant.trim() || undefined,
      category: expCategory,
      amountRm: Number(amount.toFixed(2)),
      date: nowIso.slice(0, 10),
      customTag: customTagsUnlocked && expTag.trim() ? expTag.trim() : undefined,
      sourceModule: 'manual',
      createdAt: nowIso,
    };

    await upsertTripCapsule(
      {
        ...targetTrip,
        expenses: [newExpense, ...(targetTrip.expenses || [])],
      },
      uid
    );
    onSelectTripId(targetTrip.id);
    setExpTitle('');
    setExpMerchant('');
    setExpAmount('');
    setExpTag('');
    onRefreshState();
  };

  const handleReceiptCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setOcrLoading(true);
    setOcrNotice('');
    try {
      const { base64DataUrl, mimeType } = await compressReceiptImageForOcr(file);
      const result = await parseOrQueueReceiptImage({
        tripId: activeTrip?.id || 'default-active',
        imageBase64: base64DataUrl,
        mimeType,
        uid,
      });

      if (result.queuedOffline) {
        setOcrNotice(
          isBm
            ? 'Tiada sambungan — gambar resit disimpan dalam baris gilir IndexedDB dan akan diproses automatik apabila dalam talian.'
            : 'Offline detected — receipt snapped and queued in IndexedDB. It will auto-parse on reconnect!'
        );
        onRefreshState();
        return;
      }

      if (result.errorMessage) {
        setOcrNotice(result.errorMessage);
        return;
      }

      if (result.merchant) setExpMerchant(result.merchant);
      if (result.itemSummary) setExpTitle(result.itemSummary);
      if (result.amountRm && result.amountRm > 0) setExpAmount(result.amountRm.toFixed(2));
      if (result.category) setExpCategory(result.category);

      setOcrNotice(
        `AI Receipt Scan: ${result.merchant || 'Merchant'} · RM ${(result.amountRm || 0).toFixed(2)} (${result.category}) — Review & click Log Expense!`
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFlushQueue = async () => {
    setFlushingQueue(true);
    try {
      const doneCount = await flushPendingReceiptOcrQueue(uid);
      onRefreshState();
      setOcrNotice(
        doneCount > 0
          ? `Processed ${doneCount} queued offline receipt(s)!`
          : 'No queued receipts could be parsed right now.'
      );
    } finally {
      setFlushingQueue(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      {
        ...activeTrip,
        expenses: activeTrip.expenses.filter((x) => x.id !== expenseId),
      },
      uid
    );
    onRefreshState();
  };

  return (
    <div className="space-y-4">
      {/* Predictive vs Actual Budget Overview */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-400 shrink-0" />
              <span>
                {isBm
                  ? 'Penjejak Perbelanjaan, OCR Resit & Peramal Bajet'
                  : 'Smart Expense Predictor & Offline Receipt OCR'}
              </span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              {prediction.confidenceLabel} ·{' '}
              {activeTrip ? activeTrip.title : '2026 Highland Benchmark'}
            </p>
          </div>

          {trips.length > 0 && (
            <select
              value={activeTrip?.id || ''}
              onChange={(e) => onSelectTripId(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-950 border border-white/15 text-xs font-bold text-white outline-none"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.paxCount} Pax)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Jumlah Dibelanja' : 'Logged Spend'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-white tabular-nums mt-1">
              RM {categoryTotals.grand.toFixed(2)}
            </div>
          </div>

          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Pecahan Seorang' : 'Split Per Person'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-emerald-300 tabular-nums mt-1">
              RM {(categoryTotals.grand / Math.max(1, activeTrip?.paxCount || 2)).toFixed(2)}
            </div>
          </div>

          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Sasaran Anggaran' : 'Predicted Range'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-amber-300 tabular-nums mt-1">
              RM {prediction.minRm}–{prediction.maxRm}
            </div>
          </div>
        </div>

        {/* 6 Category Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {HIGHLAND_EXPENSE_CATEGORIES.map((cat) => {
            const actual = categoryTotals.map[cat] || 0;
            const est = Math.max(1, prediction.byCategory[cat] || 50);
            const pct = Math.min(100, Math.round((actual / est) * 100));
            const meta = EXPENSE_CATEGORY_META[cat];
            return (
              <div key={cat} className={`rounded-2xl p-3 border ${innerTileClass} space-y-2`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-stone-200 truncate">
                    {meta.icon}
                    <span className="truncate">{cat}</span>
                  </span>
                  <span className="font-mono font-bold text-white tabular-nums shrink-0">
                    RM {actual.toFixed(2)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-800 overflow-hidden">
                  <div className={`h-full ${meta.barClass}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="text-[10px] font-mono text-stone-400 flex justify-between tabular-nums">
                  <span>Est. RM {prediction.byCategory[cat] || 0}</span>
                  <span>{pct}% of est</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Receipt Snap OCR & Manual Entry */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-heading font-extrabold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-emerald-400" />
              <span>
                {isBm
                  ? 'Imbas Resit / Tag Harga (AI OCR Luar Talian)'
                  : 'Receipt & Price-Tag Snap (Gemini Flash OCR)'}
              </span>
            </h4>
            <p className={`text-xs ${mutedTextClass}`}>
              {isBm
                ? 'Ambil gambar resit untuk mengekstrak kedai, jumlah RM & kategori secara automatik.'
                : 'Works offline too: snaps are queued in IndexedDB and parsed automatically on signal return.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingOcrQueue.length > 0 && (
              <button
                type="button"
                disabled={flushingQueue}
                onClick={handleFlushQueue}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {flushingQueue ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{pendingOcrQueue.length} Queued Offline · Sync Now</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptCapture}
              className="hidden"
            />
            <button
              type="button"
              disabled={ocrLoading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              {ocrLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{ocrLoading ? 'Scanning...' : isBm ? 'Imbas Resit' : 'Snap Receipt / Tag'}</span>
            </button>
          </div>
        </div>

        {ocrNotice && (
          <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-200 flex items-center gap-2">
            {pendingOcrQueue.length > 0 ? (
              <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{ocrNotice}</span>
          </div>
        )}

        <form onSubmit={handleAddManualExpense} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <input
            type="text"
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder={isBm ? 'Item / Catatan' : 'Item (e.g. Steamboat Dinner)'}
            className="lg:col-span-2 px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
          />
          <input
            type="text"
            value={expMerchant}
            onChange={(e) => setExpMerchant(e.target.value)}
            placeholder={isBm ? 'Kedai / Peniaga' : 'Merchant (Optional)'}
            className="px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
          />
          <select
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value as HighlandExpenseCategory)}
            className="px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
          >
            {HIGHLAND_EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            min="0.10"
            required
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder="RM 0.00"
            className="px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none font-mono tabular-nums focus:border-emerald-400"
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold cursor-pointer"
          >
            + {isBm ? 'Rekod RM' : 'Log Expense'}
          </button>

          {/* Tea Trail Wanderer (3+ Stamps) Custom Expense Tags */}
          <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center gap-2 pt-1">
            {customTagsUnlocked ? (
              <>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Tea Trail Wanderer Tag:</span>
                </span>
                <input
                  type="text"
                  value={expTag}
                  onChange={(e) => setExpTag(e.target.value)}
                  placeholder="e.g. #shared-fuel, #family-snack"
                  className="px-2.5 py-1 rounded-lg bg-stone-950 border border-amber-500/35 text-xs text-white outline-none"
                />
                {['#shared-pool', '#kids', '#snacks'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setExpTag(preset)}
                    className="px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-[10px] font-mono text-stone-300 hover:text-amber-200 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-400">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>
                  Unlock 3 Passport Stamps (Tea Trail Wanderer) to unlock custom expense category tags ({passportState.totalCollected}/3).
                </span>
              </span>
            )}
          </div>
        </form>
      </div>

      {/* Expense Ledger List */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-3 ${cardSurfaceClass}`}>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-heading font-extrabold text-white">
            {isBm ? 'Senarai Rekod Perbelanjaan' : 'Trip Expense Ledger'} (
            {activeTrip?.expenses?.length || 0})
          </h4>
        </div>

        {!activeTrip || activeTrip.expenses.length === 0 ? (
          <p className={`text-xs py-4 text-center ${mutedTextClass}`}>
            {isBm
              ? 'Belum ada rekod perbelanjaan. Imbas resit, log dari Tiket Ladang / Teksi, atau tambah di atas.'
              : 'No expenses logged yet. Snap a receipt, auto-log from Farm Tickets / Taxi Calculator, or enter above.'}
          </p>
        ) : (
          <div className="space-y-2">
            {activeTrip.expenses.map((exp) => {
              const meta = EXPENSE_CATEGORY_META[exp.category];
              return (
                <div
                  key={exp.id}
                  className={`rounded-2xl px-3.5 py-2.5 border ${innerTileClass} flex items-center justify-between gap-3`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{exp.category}</span>
                      </span>
                      {exp.sourceModule && exp.sourceModule !== 'manual' && (
                        <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-emerald-300 uppercase">
                          {exp.sourceModule}
                        </span>
                      )}
                      {exp.customTag && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-mono text-amber-300">
                          {exp.customTag}
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white truncate">
                      {exp.title}
                      {exp.merchant && exp.merchant !== exp.title ? ` · ${exp.merchant}` : ''}
                    </div>
                    <div className="text-[10px] font-mono text-stone-400">{exp.date}</div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-mono font-extrabold text-emerald-300 tabular-nums">
                      RM {Number(exp.amountRm).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id)}
                      aria-label="Delete expense"
                      className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Gamified Digital Passport, Ranks & Perks Tab
// ============================================================================

export const PassportRanksTabView: React.FC<
  SharedTabProps & { onOpenRecapOrLatest?: () => void }
> = ({
  uid,
  language,
  passportState,
  onRefreshState,
  onOpenRecapOrLatest,
  cardSurfaceClass,
  innerTileClass,
  mutedTextClass,
}) => {
  const isBm = language === 'bm';
  const [zoneFilter, setZoneFilter] = useState<string>('All');
  const [bucketFilter, setBucketFilter] = useState<'All' | StampCategoryBucket>('All');
  const [stampToast, setStampToast] = useState<string>('');

  const stamps = useMemo(() => getPassportStampsWithStatus(passportState), [passportState]);
  const rank = useMemo(
    () => computeExplorerRank(passportState.totalCollected),
    [passportState.totalCollected]
  );

  const nextRank = useMemo(() => {
    const idx = EXPLORER_RANKS.findIndex((r) => r.id === rank.id);
    return idx >= 0 && idx < EXPLORER_RANKS.length - 1 ? EXPLORER_RANKS[idx + 1] : null;
  }, [rank.id]);

  const progressPct = useMemo(() => {
    if (!nextRank) return 100;
    const span = nextRank.minStamps - rank.minStamps;
    const done = passportState.totalCollected - rank.minStamps;
    return Math.min(100, Math.max(5, Math.round((done / Math.max(1, span)) * 100)));
  }, [passportState.totalCollected, rank.minStamps, nextRank]);

  const filteredStamps = useMemo(() => {
    return stamps.filter((st) => {
      if (zoneFilter !== 'All' && st.zone !== zoneFilter) return false;
      if (bucketFilter !== 'All' && st.bucket !== bucketFilter) return false;
      return true;
    });
  }, [stamps, zoneFilter, bucketFilter]);

  const handleToggleStamp = async (stampId: string) => {
    const outcome = await mintPassportStamp(stampId, 'passport_tap', uid, true);
    onRefreshState();
    if (outcome.newlyUnlocked) {
      setStampToast(
        outcome.rankedUp
          ? `Rank Up! ${outcome.newRank.titleEn} unlocked (${outcome.stampTitle})!`
          : `Collected stamp: ${outcome.stampTitle}`
      );
      window.setTimeout(() => setStampToast(''), 4000);
    }
  };

  const handleToggleMistyTheme = async () => {
    if (!passportState.mossyThemeUnlocked) return;
    await savePassportState(
      {
        ...passportState,
        mossyThemeEnabled: !passportState.mossyThemeEnabled,
        updatedAt: Date.now(),
      },
      uid
    );
    onRefreshState();
  };

  const isLegend = rank.id === 'cameron_legend';
  const isRanger = passportState.totalCollected >= 13;
  const isMossy = passportState.totalCollected >= 7;

  return (
    <div className="space-y-4">
      {/* Rank & Progress Card */}
      <div
        className={`rounded-3xl p-4 sm:p-6 border space-y-4 ${
          isLegend
            ? 'bg-gradient-to-br from-[#161005] via-stone-950 to-emerald-950/45 border-amber-400/60 shadow-xl'
            : cardSurfaceClass
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
                isLegend
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
              }`}
            >
              {isLegend ? <Crown className="w-7 h-7" /> : <Award className="w-7 h-7" />}
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                {isBm ? 'Pangkat Penjelajah Semasa' : 'Current Explorer Rank'}
              </div>
              <h3 className="text-xl font-heading font-extrabold text-white">
                {isBm ? rank.titleBm : rank.titleEn}
              </h3>
              <p className="text-xs text-emerald-300 mt-0.5">
                {isBm ? rank.perkBm : rank.perkEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isMossy && (
              <button
                type="button"
                onClick={handleToggleMistyTheme}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  passportState.mossyThemeEnabled
                    ? 'bg-emerald-500 text-stone-950 border-emerald-300'
                    : 'bg-stone-900 border-emerald-500/40 text-emerald-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {passportState.mossyThemeEnabled ? 'Misty Fern Theme ON' : 'Enable Misty Fern Accent'}
                </span>
              </button>
            )}
            {isRanger && (
              <span className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-300" />
                <span>Verified Community Reporter Active</span>
              </span>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-white font-bold">
              {passportState.totalCollected}/{PASSPORT_STAMP_CATALOG.length}{' '}
              {isBm ? 'Cop Dikumpul' : 'Stamps Collected'}
            </span>
            <span className="text-stone-400">
              {nextRank
                ? `${nextRank.minStamps - passportState.totalCollected} more → ${nextRank.titleEn}`
                : 'Maximum Legend Tier Achieved!'}
            </span>
          </div>
          <div className="h-3 rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                isLegend ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 5 Tier Roadmap */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {EXPLORER_RANKS.map((tier) => {
            const unlocked = passportState.totalCollected >= tier.minStamps;
            return (
              <div
                key={tier.id}
                className={`rounded-2xl p-2.5 border text-xs space-y-1 ${
                  unlocked
                    ? 'bg-emerald-950/45 border-emerald-500/40'
                    : `${innerTileClass} opacity-65`
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-amber-300 font-bold">{tier.minStamps}+ Stamps</span>
                  {unlocked ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Lock className="w-3 h-3 text-stone-500" />
                  )}
                </div>
                <div className="font-bold text-white leading-tight">
                  {isBm ? tier.titleBm : tier.titleEn}
                </div>
                <div className="text-[10px] text-stone-400 leading-snug">
                  {isBm ? tier.perkBm : tier.perkEn}
                </div>
              </div>
            );
          })}
        </div>

        {/* Legend Completion Certificate */}
        {isLegend && (
          <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-emerald-500/15 border border-amber-400 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-mono font-extrabold text-amber-300 uppercase">
                Township Completion Certificate · Royal Gold Edition
              </div>
              <div className="text-sm font-bold text-white">
                All Highland Rank Tiers Mastered ({passportState.totalCollected} Stamps)
              </div>
            </div>
            {onOpenRecapOrLatest && (
              <button
                type="button"
                onClick={onOpenRecapOrLatest}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold cursor-pointer shrink-0"
              >
                Open Royal Gold Recap Card
              </button>
            )}
          </div>
        )}
      </div>

      {stampToast && (
        <div className="rounded-2xl bg-emerald-950/85 border border-emerald-400/50 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{stampToast}</span>
        </div>
      )}

      {/* Passport Stamp Filters & Interactive Grid */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="space-y-2.5">
          {/* Zone Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['All', ...JOURNAL_ZONES] as const).map((zone) => {
              const active = zoneFilter === zone;
              return (
                <button
                  key={zone}
                  type="button"
                  onClick={() => setZoneFilter(zone)}
                  className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                      : `${innerTileClass} text-stone-300 hover:border-white/25`
                  }`}
                >
                  {zone}
                </button>
              );
            })}
          </div>

          {/* Category Bucket Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', ...STAMP_CATEGORY_BUCKETS] as const).map((bucket) => {
              const active = bucketFilter === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => setBucketFilter(bucket)}
                  className={`px-3 py-1 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${
                    active
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-stone-900 border-white/10 text-stone-400 hover:text-white'
                  }`}
                >
                  {bucket}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {filteredStamps.map((st) => {
            const earned = Boolean(st.collectedAt);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleToggleStamp(st.id)}
                className={`rounded-2xl p-3 border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[100px] ${
                  earned
                    ? 'bg-gradient-to-br from-emerald-950/75 to-teal-950/50 border-emerald-400/60 shadow'
                    : `${innerTileClass} opacity-80 hover:opacity-100`
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-mono uppercase text-stone-400 truncate">
                    {st.bucket}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                      earned
                        ? 'bg-emerald-500 border-emerald-300 text-stone-950'
                        : 'border-white/20 text-stone-500'
                    }`}
                  >
                    {earned ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <MapPin className="w-3 h-3" />}
                  </span>
                </div>

                <div className="mt-2 space-y-0.5">
                  <div className="text-xs font-extrabold text-white leading-tight">
                    {isBm ? st.titleBm : st.title}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold">
                    {st.townshipLabel}
                  </div>
                  {earned && st.collectedAt && (
                    <div className="text-[9px] font-mono text-stone-400">
                      {new Date(st.collectedAt).toLocaleDateString('en-MY')} ·{' '}
                      {st.collectedVia || 'stamp'}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
