import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Hotel,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Sparkles,
  Ticket,
  Utensils,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import {
  Language,
  Place,
} from '../types';
import { firebaseService } from '../services/firebase';
import {
  POPULAR_FARM_TICKETS,
  parseRmPriceValue,
} from '../data/farmTicketsData';
import {
  BudgetRecommendationResult,
  CitizenshipTier,
  DirectoryCatalogItem,
  RecommendedSpotItem,
  tripBenchmarkService,
} from '../services/tripBenchmarkService';

interface SuggestTripByBudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  initialPaxCount?: number;
  initialDays?: number;
  initialCitizenshipTier?: CitizenshipTier;
  places?: Place[];
  onApplyItinerary: (payload: {
    targetBudgetRM: number;
    paxCount: number;
    days: number;
    nights: number;
    citizenshipTier: CitizenshipTier;
    selectedStays: RecommendedSpotItem[];
    selectedFood: RecommendedSpotItem[];
    selectedAttractions: RecommendedSpotItem[];
    transportReserveRm: number;
  }) => Promise<void> | void;
}

const BUDGET_PRESETS = [
  { label: 'RM 300', value: 300 },
  { label: 'RM 600', value: 600 },
  { label: 'RM 1,000', value: 1000 },
  { label: 'RM 1,500+', value: 1500 },
];

const DURATION_OPTIONS = [
  { label: '1D0N', days: 1, nights: 0 },
  { label: '2D1N', days: 2, nights: 1 },
  { label: '3D2N', days: 3, nights: 2 },
  { label: '4D3N', days: 4, nights: 3 },
];

export const SuggestTripByBudgetModal: React.FC<SuggestTripByBudgetModalProps> = ({
  isOpen,
  onClose,
  language,
  initialPaxCount = 2,
  initialDays = 2,
  initialCitizenshipTier = 'mykad',
  places = [],
  onApplyItinerary,
}) => {
  const isBm = language === 'bm';

  const [targetBudgetRM, setTargetBudgetRM] = useState<number>(800);
  const [paxCount, setPaxCount] = useState<number>(Math.max(1, initialPaxCount));
  const [days, setDays] = useState<number>(Math.max(1, Math.min(4, initialDays)));
  const [citizenshipTier, setCitizenshipTier] = useState<CitizenshipTier>(initialCitizenshipTier);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<BudgetRecommendationResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isOpen) {
      setPaxCount(Math.max(1, initialPaxCount || 2));
      setDays(Math.max(1, Math.min(4, initialDays || 2)));
      setCitizenshipTier(initialCitizenshipTier || 'mykad');
      setResult(null);
    }
  }, [isOpen, initialPaxCount, initialDays, initialCitizenshipTier]);

  const unifiedCatalog = useMemo<DirectoryCatalogItem[]>(() => {
    const map = new Map<string, DirectoryCatalogItem>();
    const allPlaces = [...(places || []), ...firebaseService.getPlaces()];
    const accoms = firebaseService.getAccommodationListings();
    const vendors = firebaseService.getVendorListings();
    const tickets = firebaseService.getFarmTickets();

    // 1. Stays & Homestays
    accoms.forEach((a) => {
      const title = (a.propertyName || a.realBusinessName || a.maskedTitle || '').trim();
      if (!title) return;
      const id = a.id || `stay-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      map.set(`stays:${title.toLowerCase()}`, {
        id,
        name: title,
        category: 'stays',
        township: a.township || 'Brinchang',
        pricePerUnit: Number(a.pricePerNight) || 190,
        subLabel: a.roomAvailabilityStatus === 'rooms_available' ? (isBm ? 'Penginapan Yang Disahkan' : 'Verified Stay') : 'Homestay',
      });
    });

    allPlaces.forEach((p) => {
      if (p.category === 'accommodation') {
        const key = `stays:${p.name.trim().toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: p.id,
            name: p.name.trim(),
            category: 'stays',
            township: p.township || 'Tanah Rata',
            pricePerUnit: /resort|lakehouse|zenith/i.test(p.name) ? 380 : 210,
            subLabel: 'Highland Stay',
          });
        }
      }
    });

    const fallbackStays = [
      { id: 'stay-father-guesthouse', name: "Father's Guesthouse", township: 'Tanah Rata', price: 115 },
      { id: 'stay-traveler-bunker', name: 'Traveler Bunker Hostel', township: 'Tanah Rata', price: 75 },
      { id: 'stay-kea-garden', name: 'Kea Garden Guest House', township: 'Kea Farm', price: 155 },
      { id: 'stay-barrington', name: 'Barrington Square Golden Hills Homestay', township: 'Brinchang', price: 210 },
      { id: 'stay-copthorne', name: 'Copthorne Hotel Cameron Highlands', township: 'Kea Farm', price: 260 },
      { id: 'stay-cameron-resort', name: 'Cameron Highlands Resort', township: 'Tanah Rata', price: 580 },
    ];
    fallbackStays.forEach((s) => {
      const key = `stays:${s.name.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          id: s.id,
          name: s.name,
          category: 'stays',
          township: s.township,
          pricePerUnit: s.price,
          subLabel: 'Homestay / Hotel',
        });
      }
    });

    // 2. Food & Beverages
    allPlaces.forEach((p) => {
      if (
        p.category === 'food' ||
        p.subCategory === 'dining' ||
        p.subCategory === 'steamboats' ||
        p.subCategory === 'cafes' ||
        p.subCategory === 'cake_shop_bakery' ||
        p.subCategory === 'tea_houses' ||
        p.subCategory === 'night_markets_street'
      ) {
        const key = `food:${p.name.trim().toLowerCase()}`;
        const lower = p.name.toLowerCase();
        const perPax = lower.includes('steamboat') ? 38 : lower.includes('pasar') ? 18 : 25;
        map.set(key, {
          id: p.id,
          name: p.name.trim(),
          category: 'food',
          township: p.township || 'Tanah Rata',
          pricePerUnit: perPax,
          subLabel: lower.includes('steamboat') ? 'Steamboat' : 'Dining & Café',
        });
      }
    });

    vendors.forEach((v) => {
      if (v.category === 'food') {
        const key = `food:${v.businessName.trim().toLowerCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            id: v.id,
            name: v.businessName.trim(),
            category: 'food',
            township: v.township || 'Brinchang',
            pricePerUnit: 28,
            subLabel: 'Local Vendor',
          });
        }
      }
    });

    const fallbackFood = [
      { id: 'food-glory78', name: 'Glory 78 Charcoal Steamboat', township: 'Brinchang', price: 38, sub: 'Steamboat' },
      { id: 'food-lords-cafe', name: "The Lord's Café (Famous Scones)", township: 'Tanah Rata', price: 15, sub: 'Café' },
      { id: 'food-abang-strawberry', name: 'Abang Strawberry & Nasi Lemak Sambal Strawberi', township: 'Tanah Rata', price: 22, sub: 'Malaysian' },
      { id: 'food-golden-hills', name: 'Tapak Bazar MDCH Kea Farm Street Food (Pasar Malam)', township: 'Kea Farm', price: 18, sub: 'Night Market' },
      { id: 'food-kumar-curry', name: 'Restoran Kumar Curry House', township: 'Tanah Rata', price: 16, sub: 'Kopitiam & Curry' },
      { id: 'food-watercress-valley', name: 'Water Cress Valley Restaurant', township: 'Tringkap', price: 32, sub: 'Steamboat' },
      { id: 'food-boh-cafe', name: 'BOH Sungei Palas Cliffside Café', township: 'Brinchang', price: 22, sub: 'Tea & Pastry' },
    ];
    fallbackFood.forEach((f) => {
      const key = `food:${f.name.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          id: f.id,
          name: f.name,
          category: 'food',
          township: f.township,
          pricePerUnit: f.price,
          subLabel: f.sub,
        });
      }
    });

    // 3. Attractions & Farms (22-Attraction Farm Tickets dataset + Directory)
    const mergedTickets = [...POPULAR_FARM_TICKETS, ...tickets];
    mergedTickets.forEach((t) => {
      const key = `attractions:${t.attraction.trim().toLowerCase()}`;
      map.set(key, {
        id: t.id,
        name: t.attraction.trim(),
        category: 'attractions',
        township: String(t.township || 'Brinchang'),
        adultCitizenRm: parseRmPriceValue(t.adultPriceCitizen),
        adultNonCitizenRm: parseRmPriceValue(t.adultPriceNonCitizen),
        childCitizenRm: parseRmPriceValue(t.childPriceCitizen),
        childNonCitizenRm: parseRmPriceValue(t.childPriceNonCitizen),
        seniorCitizenRm: parseRmPriceValue(t.seniorPriceCitizen),
        seniorNonCitizenRm: parseRmPriceValue(t.seniorPriceNonCitizen),
        isFreeEntry: Boolean(t.freeAdmission || t.isFree),
        subLabel: t.subCategory || 'Attraction',
      });
    });

    return Array.from(map.values());
  }, [places, isBm]);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const nights = Math.max(0, days - 1);
      const rec = await tripBenchmarkService.recommendTripByBudget({
        targetBudgetRM,
        paxCount,
        nights,
        days,
        citizenshipTier,
        catalog: unifiedCatalog,
      });
      const initialSelected: Record<string, boolean> = {};
      [...rec.stays, ...rec.food, ...rec.attractions].forEach((item) => {
        initialSelected[item.id] = true;
      });
      setSelectedIds(initialSelected);
      setResult(rec);
    } finally {
      setLoading(false);
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const liveSelectedTotals = useMemo(() => {
    if (!result) return { totalRm: 0, bufferRm: 0 };
    const staysSum = result.stays
      .filter((s) => selectedIds[s.id])
      .reduce((acc, s) => acc + s.estimatedGroupCostRm, 0);
    const foodSum = result.food
      .filter((f) => selectedIds[f.id])
      .reduce((acc, f) => acc + f.estimatedGroupCostRm, 0);
    const attrSum = result.attractions
      .filter((a) => selectedIds[a.id])
      .reduce((acc, a) => acc + a.estimatedGroupCostRm, 0);
    const totalRm = Math.round(staysSum + foodSum + attrSum + result.allocation.transportReserveRm);
    return {
      totalRm,
      bufferRm: Math.round(result.targetBudgetRM - totalRm),
    };
  }, [result, selectedIds]);

  const handleApply = async () => {
    if (!result || applying) return;
    setApplying(true);
    try {
      await onApplyItinerary({
        targetBudgetRM: result.targetBudgetRM,
        paxCount: result.paxCount,
        days: result.days,
        nights: result.nights,
        citizenshipTier: result.citizenshipTier,
        selectedStays: result.stays.filter((s) => selectedIds[s.id]),
        selectedFood: result.food.filter((f) => selectedIds[f.id]),
        selectedAttractions: result.attractions.filter((a) => selectedIds[a.id]),
        transportReserveRm: result.allocation.transportReserveRm,
      });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Cadang Trip Ikut Bajet' : 'Suggest Trip by Budget'}
    >
      <div className="w-full max-w-3xl max-h-[92vh] sm:rounded-3xl rounded-t-3xl bg-stone-950 border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {isBm ? 'Cadang Trip Ikut Bajet' : 'Suggest Trip by Budget'}
              </h3>
              <p className="text-[11px] sm:text-xs text-stone-400 leading-snug whitespace-normal break-words">
                {isBm
                  ? 'Gabungan penginapan, makanan & tarikan sepadan bajet anda'
                  : 'Crowdsourced Highland stays, food & 22-attraction ticket matcher'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {/* Input Panel */}
          <div className="rounded-2xl p-4 bg-stone-900/75 border border-white/10 space-y-4">
            {/* Target Budget + Presets */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-stone-200 uppercase tracking-wide">
                  {isBm ? 'Sasaran Bajet Keseluruhan (RM)' : 'Target Total Budget (RM)'}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-emerald-400">RM</span>
                  <input
                    type="number"
                    min={50}
                    max={25000}
                    step={50}
                    value={targetBudgetRM}
                    onChange={(e) => setTargetBudgetRM(Math.max(50, Number(e.target.value) || 50))}
                    className="w-28 min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-emerald-500/45 text-white font-mono font-extrabold text-right tabular-nums outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BUDGET_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setTargetBudgetRM(preset.value)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-mono font-extrabold tabular-nums cursor-pointer transition-colors ${
                      targetBudgetRM === preset.value
                        ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                        : 'bg-stone-950 border-white/10 text-stone-200 hover:border-white/25'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Pax, Duration, Citizenship */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/10">
              {/* Pax Stepper */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-stone-400 uppercase block">
                  {isBm ? 'Bilangan Pax' : 'Party Size (Pax)'}
                </span>
                <div className="flex items-center justify-between rounded-xl bg-stone-950 border border-white/15 p-1">
                  <button
                    type="button"
                    onClick={() => setPaxCount((p) => Math.max(1, p - 1))}
                    aria-label="Decrease pax"
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-mono font-extrabold text-white tabular-nums">
                    {paxCount} {paxCount === 1 ? 'Pax' : 'Pax'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaxCount((p) => Math.min(25, p + 1))}
                    aria-label="Increase pax"
                    className="min-w-[44px] min-h-[44px] rounded-lg bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Duration Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-stone-400 uppercase block">
                  {isBm ? 'Tempoh Trip' : 'Trip Duration'}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setDays(opt.days)}
                      className={`min-h-[44px] rounded-xl border text-xs font-mono font-bold cursor-pointer transition-colors ${
                        days === opt.days
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-extrabold'
                          : 'bg-stone-950 border-white/10 text-stone-300 hover:border-white/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Citizenship Tier */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-stone-400 uppercase block">
                  {isBm ? 'Kadar Tiket' : 'Ticket Tier'}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCitizenshipTier('mykad')}
                    className={`min-h-[44px] px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      citizenshipTier === 'mykad'
                        ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                        : 'bg-stone-950 border-white/10 text-stone-300 hover:border-white/25'
                    }`}
                  >
                    MyKad
                  </button>
                  <button
                    type="button"
                    onClick={() => setCitizenshipTier('non_citizen')}
                    className={`min-h-[44px] px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      citizenshipTier === 'non_citizen'
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                        : 'bg-stone-950 border-white/10 text-stone-300 hover:border-white/25'
                    }`}
                  >
                    Non-Citizen
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGenerate}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isBm ? 'Menjana Jadual Bajet...' : 'Matching Highland Spots...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{isBm ? 'Jana Jadual Bajet' : 'Generate Budget Itinerary'}</span>
                </>
              )}
            </button>
          </div>

          {/* Recommendations Output */}
          {result && (
            <div className="space-y-4">
              {/* Data Source Tag & Summary Bar */}
              <div className="rounded-2xl p-4 bg-stone-900 border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
                    {result.isOfflineEstimate ? (
                      <>
                        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>{isBm ? 'Anggaran Luar Talian' : 'Offline Estimate'}</span>
                      </>
                    ) : (
                      <>
                        <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          {result.sampleSize > 0
                            ? `Based on ${result.sampleSize} real Cameron Highlands trips`
                            : 'CamGo 2026 Highland Benchmark Model'}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="text-xs font-mono text-stone-400 tabular-nums">
                    {result.paxCount} Pax · {result.days}D{result.nights}N ·{' '}
                    {result.citizenshipTier === 'non_citizen' ? 'Non-Citizen' : 'MyKad'}
                  </span>
                </div>

                {/* Summary Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-stone-950 border border-white/10">
                    <div className="text-[10px] font-mono text-stone-400 uppercase">Target</div>
                    <div className="text-sm font-mono font-extrabold text-white tabular-nums">
                      RM {result.targetBudgetRM}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-950 border border-white/10">
                    <div className="text-[10px] font-mono text-stone-400 uppercase">Selected Est.</div>
                    <div className="text-sm font-mono font-extrabold text-emerald-300 tabular-nums">
                      RM {liveSelectedTotals.totalRm}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-950 border border-white/10">
                    <div className="text-[10px] font-mono text-stone-400 uppercase">Transport Res.</div>
                    <div className="text-sm font-mono font-extrabold text-sky-300 tabular-nums">
                      RM {result.allocation.transportReserveRm}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-950 border border-white/10">
                    <div className="text-[10px] font-mono text-stone-400 uppercase">Buffer</div>
                    <div
                      className={`text-sm font-mono font-extrabold tabular-nums ${
                        liveSelectedTotals.bufferRm >= 0 ? 'text-amber-300' : 'text-rose-400'
                      }`}
                    >
                      {liveSelectedTotals.bufferRm >= 0 ? '+' : ''}RM {liveSelectedTotals.bufferRm}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 1: Where to Stay */}
              {result.stays.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-indigo-300">
                    <Hotel className="w-4 h-4" />
                    <span>{isBm ? 'Cadangan Penginapan' : 'Where to Stay'}</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {result.stays.map((item) => {
                      const checked = Boolean(selectedIds[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleItem(item.id)}
                          className={`w-full min-h-[56px] p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                            checked
                              ? 'bg-indigo-950/35 border-indigo-400/55 text-white'
                              : 'bg-stone-900/60 border-white/10 text-stone-400'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                                checked
                                  ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                                  : 'border-white/20 text-transparent'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-extrabold truncate">{item.name}</div>
                              <div className="text-[11px] text-stone-400 flex items-center gap-1.5">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span>{item.township}</span>
                                <span>·</span>
                                <span>{item.unitNote}</span>
                              </div>
                            </div>
                          </div>
                          <span className="text-sm font-mono font-extrabold text-indigo-300 tabular-nums shrink-0">
                            RM {item.estimatedGroupCostRm}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section 2: Where to Eat */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-amber-300">
                  <Utensils className="w-4 h-4" />
                  <span>{isBm ? 'Cadangan Makan & Kafe' : 'Where to Eat'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {result.food.map((item) => {
                    const checked = Boolean(selectedIds[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleItem(item.id)}
                        className={`w-full min-h-[56px] p-3 rounded-2xl border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-amber-950/25 border-amber-400/50 text-white'
                            : 'bg-stone-900/60 border-white/10 text-stone-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                                : 'border-white/20 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-extrabold truncate">{item.name}</div>
                            <div className="text-[11px] text-stone-400 truncate">
                              {item.township} · {item.unitNote}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs sm:text-sm font-mono font-extrabold text-amber-300 tabular-nums shrink-0">
                          RM {item.estimatedGroupCostRm}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: Where to Go */}
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-emerald-300">
                  <Ticket className="w-4 h-4" />
                  <span>{isBm ? 'Cadangan Tarikan & Ladang' : 'Where to Go'}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {result.attractions.map((item) => {
                    const checked = Boolean(selectedIds[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleItem(item.id)}
                        className={`w-full min-h-[56px] p-3 rounded-2xl border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-950/30 border-emerald-400/50 text-white'
                            : 'bg-stone-900/60 border-white/10 text-stone-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                                : 'border-white/20 text-transparent'
                            }`}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-extrabold truncate">{item.name}</div>
                            <div className="text-[11px] text-stone-400 truncate">
                              {item.township} · {item.unitNote}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-mono font-extrabold tabular-nums shrink-0 ${
                            item.isFreeEntry ? 'text-emerald-300' : 'text-white'
                          }`}
                        >
                          {item.isFreeEntry ? 'Free' : `RM ${item.estimatedGroupCostRm}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        {result && (
          <div className="shrink-0 p-4 sm:px-6 border-t border-white/10 bg-stone-900/95 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-stone-300 font-mono tabular-nums">
              Estimated Group Spend: <strong className="text-emerald-300">RM {liveSelectedTotals.totalRm}</strong>
            </div>
            <button
              type="button"
              disabled={applying}
              onClick={handleApply}
              className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {applying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{isBm ? 'Guna untuk My Highland Trip' : 'Apply to My Highland Trip'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
