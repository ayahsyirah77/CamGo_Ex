import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Save,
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
  recordPlaceSpendingAverage,
} from '../services/tripJournalService';
import { firebaseService } from '../services/firebase';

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
  const [tripTitle, setTripTitle] = useState('My Highland Trip');
  const [tripStartDate, setTripStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tripEndDate, setTripEndDate] = useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  );
  const [tripPax, setTripPax] = useState<number>(4);
  const [tripTier, setTripTier] = useState<TripTravelTier>('Family');
  const [tripTownship, setTripTownship] = useState<Township>('Brinchang');
  const [showArchived, setShowArchived] = useState(false);

  // Day-by-Day 3-Category Item Adder states (Attraction, Accommodation, Food & Dining, Fuel, Other)
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [itemCategory, setItemCategory] = useState<'Attraction' | 'Accommodation' | 'Food & Dining' | 'Fuel' | 'Other'>('Attraction');
  const [selectedItemName, setSelectedItemName] = useState<string>('');
  const [customItemName, setCustomItemName] = useState<string>('');
  const [itemPriceRm, setItemPriceRm] = useState<number>(30);
  const [savingBottom, setSavingBottom] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const farmTickets = useMemo(() => firebaseService.getFarmTickets(), []);
  const accommodations = useMemo(() => firebaseService.getAccommodationListings(), []);
  const popularDining = [
    'BOH Sungei Palas Café',
    'Cameron Valley Tea House',
    'Highland Steamboat Garden',
    'Kea Farm Local Food Court',
    'Brinchang Night Market Food Stalls',
    'Tanah Rata Kopitiam & Bakery',
  ];
  const popularFuelStations = [
    { name: 'Petronas Tanah Rata', defaultRm: 50 },
    { name: 'Shell Ringlet', defaultRm: 50 },
    { name: 'BHPetrol Ringlet', defaultRm: 50 },
    { name: 'Caltex Ringlet', defaultRm: 50 },
    { name: 'Petronas Tapah (PLUS Highway / FT59)', defaultRm: 60 },
    { name: 'Petron Simpang Pulai (FT185)', defaultRm: 60 },
    { name: 'Tapah Toll Plaza (PLUS)', defaultRm: 25 },
    { name: 'Simpang Pulai Toll Plaza (PLUS)', defaultRm: 25 },
  ];

  // Auto-clean any legacy escape trips on mount
  useEffect(() => {
    const legacy = trips.filter(
      (t) =>
        t.title?.toLowerCase().includes('family escape') ||
        t.title?.toLowerCase().includes('2d1n family escape')
    );
    if (legacy.length > 0) {
      legacy.forEach((t) => {
        deleteTripCapsule(t.id, uid);
      });
      onRefreshState();
    }
  }, [trips, uid, onRefreshState]);

  const visibleTrips = useMemo(
    () =>
      trips
        .filter(
          (t) =>
            !t.title?.toLowerCase().includes('family escape') &&
            !t.title?.toLowerCase().includes('2d1n family escape')
        )
        .filter((t) => (showArchived ? true : t.status !== 'archived')),
    [trips, showArchived]
  );

  const activeTrip = useMemo(() => {
    if (selectedTripId) {
      const found = trips.find(
        (t) =>
          t.id === selectedTripId &&
          !t.title?.toLowerCase().includes('family escape') &&
          !t.title?.toLowerCase().includes('2d1n family escape')
      );
      if (found) return found;
    }
    return visibleTrips[0] || trips.find((t) => !t.title?.toLowerCase().includes('family escape')) || null;
  }, [trips, visibleTrips, selectedTripId]);

  const tripDaysCount = useMemo(() => {
    if (!activeTrip) return 2;
    return computeTripDays(activeTrip.startDate, activeTrip.endDate);
  }, [activeTrip]);

  // Ensure Day 1 through at least Day 7 tabs are always visible and usable
  const availableDaysCount = useMemo(() => {
    return Math.max(7, tripDaysCount);
  }, [tripDaysCount]);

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
          title: tripTitle.trim() || `My Highland Trip — ${tripTownship}`,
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
          title: tripTitle.trim() || `My Highland Trip — ${tripTownship}`,
          startDate: tripStartDate,
          endDate: tripEndDate,
          paxCount: tripPax,
          travelTier: tripTier,
          township: tripTownship,
          status: 'active',
          stops: [],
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
  };

  const handleAddItemToTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    const placeName = itemCategory === 'Other' ? customItemName.trim() : selectedItemName.trim();
    if (!placeName) return;

    const expenseCategory: HighlandExpenseCategory =
      itemCategory === 'Attraction'
        ? 'Farm & Attraction Tickets'
        : itemCategory === 'Accommodation'
        ? 'Accommodation'
        : itemCategory === 'Food & Dining'
        ? 'Food & Steamboat'
        : itemCategory === 'Fuel'
        ? 'Fuel & Toll'
        : 'Produce & Souvenirs';

    const newExpense: TripExpense = {
      id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tripId: activeTrip.id,
      title: `${placeName} (Day ${selectedDayNum})`,
      merchant: placeName,
      category: expenseCategory,
      amountRm: Number(itemPriceRm.toFixed(2)),
      date: activeTrip.startDate,
      sourceModule: 'manual',
      createdAt: new Date().toISOString(),
    };

    const newStop: TripStop = {
      id: `stop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
      title: placeName,
      township: activeTrip.township,
      dayNumber: selectedDayNum,
      slot: 'afternoon',
      category:
        itemCategory === 'Accommodation'
          ? 'Homestay'
          : itemCategory === 'Food & Dining'
          ? 'Dining'
          : itemCategory === 'Fuel'
          ? 'Attraction'
          : 'Attraction',
      isOutdoor: itemCategory === 'Attraction' || itemCategory === 'Fuel',
      lat: 4.4926,
      lng: 101.3865,
      estimatedCostRm: itemPriceRm,
      checkedInAt: null,
      checkInMethod: null,
    };

    // Ensure endDate extends if selectedDayNum exceeds current span
    let updatedEndDate = activeTrip.endDate;
    const currentSpanDays = computeTripDays(activeTrip.startDate, activeTrip.endDate);
    if (selectedDayNum > currentSpanDays) {
      const sDate = new Date(activeTrip.startDate);
      const newEnd = new Date(sDate.getTime() + (selectedDayNum - 1) * 86_400_000);
      updatedEndDate = newEnd.toISOString().slice(0, 10);
    }

    await upsertTripCapsule(
      {
        ...activeTrip,
        endDate: updatedEndDate,
        expenses: [newExpense, ...(activeTrip.expenses || [])],
        stops: [...activeTrip.stops, newStop],
        updatedAt: new Date().toISOString(),
      },
      uid
    );

    // Record to backend average engine
    await recordPlaceSpendingAverage({
      placeName,
      category: itemCategory,
      township: String(activeTrip.township),
      amountRm: itemPriceRm,
    });

    setSelectedItemName('');
    setCustomItemName('');
    setItemPriceRm(itemCategory === 'Fuel' ? 50 : 30);
    onRefreshState();
  };

  const handleSaveTripBottom = async () => {
    if (!activeTrip || savingBottom) return;
    setSavingBottom(true);
    try {
      await upsertTripCapsule(
        {
          ...activeTrip,
          updatedAt: new Date().toISOString(),
        },
        uid
      );
      setSaveSuccess(true);
      onRefreshState();
      setTimeout(() => setSaveSuccess(false), 2500);
    } finally {
      setSavingBottom(false);
    }
  };

  const handleDeleteExpense = async (expId: string) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      {
        ...activeTrip,
        expenses: activeTrip.expenses.filter((e) => e.id !== expId),
      },
      uid
    );
    onRefreshState();
  };

  const activeTripSpend = useMemo(() => {
    if (!activeTrip) return 0;
    return (activeTrip.expenses || []).reduce((acc, e) => acc + (Number(e.amountRm) || 0), 0);
  }, [activeTrip]);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{isBm ? 'Jurnal Perjalanan & Pengebilan Kos' : 'My Highland Trip Journal & Expense Calculator'}</span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              {isBm ? 'Rancang trip anda secara bebas, day-by-day.' : 'Clean, blank My Highland Trip builder with day-by-day tracking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingTripId(null);
                setTripTitle('My Highland Trip');
                setShowCreateForm(true);
              }}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Plus className="w-4 h-4" />
              <span>{isBm ? 'Cipta Trip Baharu' : 'New Trip Builder'}</span>
            </button>
          </div>
        </div>

        {/* Trip Selector Pills */}
        {visibleTrips.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {visibleTrips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
              return (
                <div key={trip.id} className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectTripId(trip.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-2 ${
                      isSelected
                        ? 'bg-emerald-500/20 border-emerald-400 text-white shadow'
                        : `${innerTileClass} text-stone-300 hover:border-white/25`
                    }`}
                  >
                    <span>{trip.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-stone-900 text-[10px] font-mono text-stone-300">
                      {trip.paxCount} Pax
                    </span>
                  </button>
                  <button
                    type="button"
                    title={isBm ? 'Padam trip ini' : 'Delete this trip'}
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (window.confirm(isBm ? `Padam trip "${trip.title}"?` : `Delete trip "${trip.title}"?`)) {
                        await deleteTripCapsule(trip.id, uid);
                        onRefreshState();
                      }
                    }}
                    className="p-2 rounded-xl border border-white/10 text-stone-400 hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-500/10 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Trip Form */}
      {showCreateForm && (
        <form onSubmit={handleSaveTripCapsule} className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-heading font-extrabold text-white">
              {isBm ? 'Bina Kapsul "My Highland Trip"' : 'Build "My Highland Trip"'}
            </h4>
            <button type="button" onClick={() => setShowCreateForm(false)} className="p-1.5 rounded-lg text-stone-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tajuk Trip' : 'Trip Title'}</label>
              <input
                type="text"
                value={tripTitle}
                onChange={(e) => setTripTitle(e.target.value)}
                placeholder="My Highland Trip"
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tarikh Mula' : 'Start Date'}</label>
              <input
                type="date"
                value={tripStartDate}
                onChange={(e) => setTripStartDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tarikh Tamat' : 'End Date'}</label>
              <input
                type="date"
                value={tripEndDate}
                min={tripStartDate}
                onChange={(e) => setTripEndDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Bilangan Pax' : 'Party Size (Pax)'}</label>
              <input
                type="number"
                min={1}
                max={30}
                value={tripPax}
                onChange={(e) => setTripPax(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreateForm(false)} className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs font-bold cursor-pointer">
              {isBm ? 'Batal' : 'Cancel'}
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer">
              {isBm ? 'Simpan & Mula' : 'Start Trip Builder'}
            </button>
          </div>
        </form>
      )}

      {/* Active Trip Workspace */}
      {!activeTrip ? (
        <div className={`rounded-3xl p-8 border text-center space-y-3 ${cardSurfaceClass}`}>
          <Compass className="w-10 h-10 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">
            {isBm ? 'Tiada trip aktif. Sila cipta trip baharu di atas.' : 'No active trip yet. Create a new trip above.'}
          </p>
        </div>
      ) : (
        <div className={`rounded-3xl p-4 sm:p-5 border space-y-5 ${cardSurfaceClass}`}>
          {/* Header & Full-Trip Expense Summary */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono text-stone-400">
                <span>{activeTrip.startDate} → {activeTrip.endDate}</span>
                <span>·</span>
                <span>{activeTrip.paxCount} {isBm ? 'Orang' : 'Pax'}</span>
              </div>
              <h4 className="text-xl font-heading font-extrabold text-white">{activeTrip.title}</h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Jumlah Kos' : 'Total Spend'}</div>
                <div className="text-sm font-extrabold text-emerald-300 font-mono">RM {activeTripSpend.toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Purata / Hari' : 'Avg / Day'}</div>
                <div className="text-sm font-extrabold text-white font-mono">RM {(activeTripSpend / Math.max(1, tripDaysCount)).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Purata / Orang' : 'Avg / Pax'}</div>
                <div className="text-sm font-extrabold text-sky-300 font-mono">RM {(activeTripSpend / Math.max(1, activeTrip.paxCount)).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => onOpenRecapModal(activeTrip)}
                  className="w-full h-full px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isBm ? 'Ringkasan' : 'Recap'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Day Selector Tabs (Day 1 through at least Day 7) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {Array.from({ length: availableDaysCount }, (_, idx) => idx + 1).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDayNum(d)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-extrabold font-mono cursor-pointer transition-colors ${
                    selectedDayNum === d
                      ? 'bg-emerald-500 text-stone-950 shadow'
                      : 'bg-stone-900 border border-white/10 text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  Day {d}
                </button>
              ))}
            </div>

            {/* Simple Dropdown + Other Selector Form */}
            <form onSubmit={handleAddItemToTrip} className={`rounded-2xl p-4 border ${innerTileClass} space-y-4`}>
              <div className="text-xs font-bold text-stone-200">
                {isBm ? `Tambah Item untuk Day ${selectedDayNum}` : `Add Item for Day ${selectedDayNum}`}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {/* Category Dropdown with Fuel added */}
                <div>
                  <label className="text-stone-400 font-bold block mb-1">{isBm ? 'Kategori' : 'Category'}</label>
                  <select
                    value={itemCategory}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setItemCategory(val);
                      setSelectedItemName('');
                      setCustomItemName('');
                      if (val === 'Fuel') {
                        setItemPriceRm(50);
                      } else if (val === 'Accommodation') {
                        setItemPriceRm(180);
                      } else if (val === 'Food & Dining') {
                        setItemPriceRm(45);
                      } else {
                        setItemPriceRm(30);
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                  >
                    <option value="Attraction">Attraction / Farm / Trail</option>
                    <option value="Accommodation">Accommodation / Stay</option>
                    <option value="Food & Dining">Food & Dining / Café</option>
                    <option value="Fuel">Fuel / Petrol & Toll</option>
                    <option value="Other">Other / Custom Name</option>
                  </select>
                </div>

                {/* Item Selection Dropdown or Custom Text */}
                <div className="sm:col-span-2">
                  <label className="text-stone-400 font-bold block mb-1">{isBm ? 'Nama Tempat / Aktiviti' : 'Place / Activity Name'}</label>
                  {itemCategory === 'Other' ? (
                    <input
                      type="text"
                      value={customItemName}
                      onChange={(e) => setCustomItemName(e.target.value)}
                      placeholder="e.g. Souvenir gift shop"
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none"
                    />
                  ) : itemCategory === 'Fuel' ? (
                    <select
                      value={selectedItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedItemName(val);
                        const found = popularFuelStations.find((s) => s.name === val);
                        if (found) {
                          setItemPriceRm(found.defaultRm);
                        } else {
                          setItemPriceRm(50);
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                    >
                      <option value="">-- {isBm ? 'Pilih Stesen Minyak / Tol' : 'Select Fuel Station / Toll'} --</option>
                      {popularFuelStations.map((station) => (
                        <option key={station.name} value={station.name}>
                          {station.name} (~RM {station.defaultRm})
                        </option>
                      ))}
                    </select>
                  ) : itemCategory === 'Attraction' ? (
                    <select
                      value={selectedItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedItemName(val);
                        const found = farmTickets.find((t) => t.attraction === val);
                        if (found) {
                          const rm = Number(found.adultPriceRm) || 30;
                          setItemPriceRm(rm);
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                    >
                      <option value="">-- {isBm ? 'Pilih Tarikan' : 'Select Attraction'} --</option>
                      {farmTickets.map((t) => (
                        <option key={t.id} value={t.attraction}>
                          {t.attraction} ({t.township})
                        </option>
                      ))}
                    </select>
                  ) : itemCategory === 'Accommodation' ? (
                    <select
                      value={selectedItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedItemName(val);
                        setItemPriceRm(180);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                    >
                      <option value="">-- {isBm ? 'Pilih Penginapan' : 'Select Accommodation'} --</option>
                      {accommodations.map((a) => (
                        <option key={a.id} value={a.propertyName}>
                          {a.propertyName} ({a.township})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      value={selectedItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedItemName(val);
                        setItemPriceRm(45);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                    >
                      <option value="">-- {isBm ? 'Pilih Tempat Makan' : 'Select Dining Spot'} --</option>
                      {popularDining.map((spot) => (
                        <option key={spot} value={spot}>
                          {spot}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Flexible Price Input (Manual Key-In + Drag Slider) */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-300">{isBm ? 'Harga / Perbelanjaan (RM)' : 'Price / Spend (RM)'}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-400 font-mono font-bold">RM</span>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      step={1}
                      value={itemPriceRm}
                      onChange={(e) => setItemPriceRm(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 px-2.5 py-1 rounded-xl bg-stone-900 border border-emerald-500/50 text-white font-mono font-extrabold text-right outline-none tabular-nums"
                    />
                  </div>
                </div>

                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={5}
                  value={Math.min(1000, itemPriceRm)}
                  onChange={(e) => setItemPriceRm(Number(e.target.value) || 0)}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-stone-500">
                  <span>RM 0 (Free)</span>
                  <span>RM 250</span>
                  <span>RM 500</span>
                  <span>RM 750</span>
                  <span>RM 1,000+</span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer shadow"
                >
                  {isBm ? '+ Tambah ke Senarai Day' : `+ Add to Day ${selectedDayNum}`}
                </button>
              </div>
            </form>

            {/* Day Items List */}
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase text-stone-400 font-bold">
                {isBm ? `Hentian & Perbelanjaan Day ${selectedDayNum}` : `Day ${selectedDayNum} Logged Items`}
              </div>

              {activeTrip.expenses.filter((e) => e.title.includes(`(Day ${selectedDayNum})`)).length === 0 ? (
                <div className={`rounded-2xl p-4 border text-center text-xs ${mutedTextClass} ${innerTileClass}`}>
                  {isBm ? `Tiada item direkodkan untuk Day ${selectedDayNum}.` : `No items logged for Day ${selectedDayNum} yet.`}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeTrip.expenses
                    .filter((e) => e.title.includes(`(Day ${selectedDayNum})`))
                    .map((exp) => (
                      <div key={exp.id} className={`rounded-2xl p-3 border ${innerTileClass} flex items-center justify-between gap-3 text-xs`}>
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-extrabold text-white truncate">{exp.merchant || exp.title}</div>
                          <div className="text-[10px] font-mono text-stone-400">{exp.category}</div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono font-bold text-emerald-300">RM {Number(exp.amountRm).toFixed(2)}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Bottom Save Action Bar */}
            <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 bg-stone-950/60 p-4 rounded-2xl border border-white/5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <Save className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-white">
                    {isBm ? 'Simpan Jurnal & Perbelanjaan Trip' : 'My Highland Trip Journal & Expense Calculator'}
                  </div>
                  <div className={`text-[11px] ${mutedTextClass}`}>
                    {isBm
                      ? 'Klik untuk menyimpan semua kemas kini hentian hari & perbelanjaan.'
                      : 'Click to securely save all daily stops, expenses, and itinerary updates.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={savingBottom}
                onClick={handleSaveTripBottom}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer transition-all"
              >
                {saveSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                    <span>{isBm ? 'Berjaya Disimpan!' : 'Saved!'}</span>
                  </>
                ) : savingBottom ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isBm ? 'Menyimpan...' : 'Saving...'}</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{isBm ? 'Simpan Trip' : 'Save'}</span>
                  </>
                )}
              </button>
            </div>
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
      const f = trips.find(
        (t) =>
          t.id === selectedTripId &&
          !t.title?.toLowerCase().includes('family escape') &&
          !t.title?.toLowerCase().includes('2d1n family escape')
      );
      if (f) return f;
    }
    return (
      trips.find(
        (t) =>
          t.status === 'active' &&
          !t.title?.toLowerCase().includes('family escape') &&
          !t.title?.toLowerCase().includes('2d1n family escape')
      ) ||
      trips.find((t) => !t.title?.toLowerCase().includes('family escape')) ||
      null
    );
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
