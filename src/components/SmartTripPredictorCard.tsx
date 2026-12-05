import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  Sparkles,
  TrendingUp,
  Users,
  Hotel,
  Utensils,
  Ticket,
} from 'lucide-react';
import {
  Language,
  Place,
  Township,
  TripCapsule,
  TripTravelTier,
} from '../types';
import { UserProfile, firebaseService } from '../services/firebase';
import {
  computeTripDays,
  fetchPlaceSpendingAverages,
  loadCachedPlaceAverages,
  loadTripsLocal,
  PlaceSpendingAverageEntry,
  upsertTripCapsule,
} from '../services/tripJournalService';

interface SmartTripPredictorCardProps {
  language: Language;
  currentUser: UserProfile | null;
  places?: Place[];
  onApplyTripToJournal: (trip: TripCapsule) => void;
}

const PREDICTOR_TOWNSHIPS: Township[] = [
  'Brinchang',
  'Tanah Rata',
  'Kea Farm',
  'Ringlet',
  'Tringkap',
  'Kampung Raja',
];

const TIERS: { id: TripTravelTier; labelEn: string; labelBm: string }[] = [
  { id: 'Budget', labelEn: 'Budget', labelBm: 'Bajet' },
  { id: 'Family', labelEn: 'Family', labelBm: 'Keluarga' },
  { id: 'Leisure', labelEn: 'Leisure', labelBm: 'Santai' },
];

export const SmartTripPredictorCard: React.FC<SmartTripPredictorCardProps> = ({
  language,
  currentUser,
  places = [],
  onApplyTripToJournal,
}) => {
  const isBm = language === 'bm';
  const [days, setDays] = useState<number>(2);
  const [paxCount, setPaxCount] = useState<number>(2);
  const [travelTier, setTravelTier] = useState<TripTravelTier>('Family');
  const [township, setTownship] = useState<Township>('Brinchang');
  const [tripTitle, setTripTitle] = useState<string>('My Highland Trip');
  const [placeAverages, setPlaceAverages] = useState<Record<string, PlaceSpendingAverageEntry>>(() =>
    loadCachedPlaceAverages()
  );
  const [savingTrip, setSavingTrip] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Sync with user's active trip journal if present
  useEffect(() => {
    try {
      const existing = loadTripsLocal(currentUser?.uid);
      const active =
        existing.find(
          (t) =>
            t.status === 'active' &&
            !t.title?.toLowerCase().includes('family escape') &&
            !t.title?.toLowerCase().includes('2d1n family escape')
        ) ||
        existing.find(
          (t) =>
            !t.title?.toLowerCase().includes('family escape') &&
            !t.title?.toLowerCase().includes('2d1n family escape')
        );
      if (active) {
        if (active.paxCount && active.paxCount > 0) setPaxCount(active.paxCount);
        if (active.title) setTripTitle(active.title);
        if (active.township) setTownship(active.township as Township);
        if (active.travelTier) setTravelTier(active.travelTier);
        const computed = computeTripDays(active.startDate, active.endDate);
        if (computed > 0) setDays(Math.min(4, computed));
      }
    } catch {}
  }, [currentUser?.uid]);

  useEffect(() => {
    let mounted = true;
    fetchPlaceSpendingAverages().then((data) => {
      if (mounted && Object.keys(data).length > 0) {
        setPlaceAverages(data);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const computedAverages = useMemo(() => {
    const entries = Object.values(placeAverages);
    const accomEntries = entries.filter((e) => e.category === 'Accommodation');
    const foodEntries = entries.filter((e) => e.category === 'Food & Dining');
    const attractionEntries = entries.filter((e) => e.category === 'Attraction');

    const avgAccom =
      accomEntries.length > 0
        ? Math.round(accomEntries.reduce((acc, e) => acc + e.averageSpend, 0) / accomEntries.length)
        : 180;
    const avgMeal =
      foodEntries.length > 0
        ? Math.round(foodEntries.reduce((acc, e) => acc + e.averageSpend, 0) / foodEntries.length)
        : 45;
    const avgAttraction =
      attractionEntries.length > 0
        ? Math.round(attractionEntries.reduce((acc, e) => acc + e.averageSpend, 0) / attractionEntries.length)
        : 30;

    const topVisited = [...entries].sort((a, b) => b.visitCount - a.visitCount).slice(0, 4);

    return { avgAccom, avgMeal, avgAttraction, topVisited };
  }, [placeAverages]);

  const estimatedTotalRm = useMemo(() => {
    const tierMultiplier = travelTier === 'Budget' ? 0.8 : travelTier === 'Leisure' ? 1.3 : 1.0;
    const accomTotal = computedAverages.avgAccom * Math.max(1, days - 1);
    const mealTotal = computedAverages.avgMeal * days * paxCount;
    const attractionTotal = computedAverages.avgAttraction * Math.min(days * 2, 6) * paxCount;
    return Math.round((accomTotal + mealTotal + attractionTotal) * tierMultiplier);
  }, [days, paxCount, travelTier, computedAverages]);

  const handlePlanMyTrip = async () => {
    if (savingTrip) return;
    setSavingTrip(true);
    try {
      const start = new Date();
      const end = new Date(start.getTime() + (days - 1) * 86_400_000);
      const newTrip: TripCapsule = {
        id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        uid: currentUser?.uid,
        title: tripTitle.trim() || `${days}D${days - 1}N ${travelTier} Trip — ${township}`,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        paxCount,
        travelTier,
        township,
        status: 'active',
        stops: [],
        expenses: [],
        stampsEarnedIds: [],
        predictedBudgetMinRm: Math.round(estimatedTotalRm * 0.85),
        predictedBudgetMaxRm: Math.round(estimatedTotalRm * 1.15),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await upsertTripCapsule(newTrip, currentUser?.uid);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2600);
      onApplyTripToJournal(newTrip);
    } finally {
      setSavingTrip(false);
    }
  };

  return (
    <section
      aria-label={isBm ? 'Peramal Bajet & Pilihan Popular' : 'Estimated Trip Budget & Popular Picks'}
      className="w-full rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-stone-900/95 via-slate-950/95 to-emerald-950/35 p-4 sm:p-6 shadow-2xl space-y-4"
    >
      {/* Top Headline */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider">
              <TrendingUp className="w-3 h-3" />
              <span>{isBm ? 'Purata Komuniti & Peramal Kos 2026' : 'Community Averages & 2026 Cost Predictor'}</span>
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-heading font-extrabold text-white leading-tight">
            {isBm
              ? 'Anggaran Bajet Trip & Pilihan Popular'
              : 'Estimated Trip Budget & Popular Picks'}
          </h3>
          <p className="text-sm sm:text-base font-bold text-amber-300 tabular-nums">
            {isBm ? 'Angg. Jumlah: ' : 'Est. Total Spend: '}RM {estimatedTotalRm}
            <span className="text-xs font-mono text-stone-300 ml-2">
              (~RM {Math.round(estimatedTotalRm / Math.max(1, paxCount))}/{isBm ? 'orang' : 'pax'})
            </span>
          </p>
        </div>

        <button
          type="button"
          disabled={savingTrip}
          onClick={handlePlanMyTrip}
          className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer shrink-0 transition-colors"
        >
          {savedFeedback ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>{isBm ? 'Trip Dicipta!' : 'Trip Created!'}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>{isBm ? 'Plan My Trip (Mula Merancang)' : 'Plan My Trip'}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* Averages & Benchmarks Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <Hotel className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-mono text-stone-400">{isBm ? 'Purata Penginapan' : 'Avg. Stay'}</div>
            <div className="text-sm font-extrabold text-white">RM {computedAverages.avgAccom} / {isBm ? 'malam' : 'night'}</div>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-mono text-stone-400">{isBm ? 'Purata Makanan / Steamboat' : 'Avg. Meal'}</div>
            <div className="text-sm font-extrabold text-white">RM {computedAverages.avgMeal} / {isBm ? 'hidangan' : 'meal'}</div>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[10px] uppercase font-mono text-stone-400">{isBm ? 'Purata Tarikan' : 'Avg. Attraction'}</div>
            <div className="text-sm font-extrabold text-white">RM {computedAverages.avgAttraction} / {isBm ? 'pax' : 'pax'}</div>
          </div>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Trip Title */}
        <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3 space-y-1.5">
          <label htmlFor="predictor-trip-title" className="text-[11px] font-mono uppercase text-stone-400 block">
            {isBm ? 'Tajuk Trip' : 'Trip Title'}
          </label>
          <input
            id="predictor-trip-title"
            type="text"
            value={tripTitle}
            onChange={(e) => setTripTitle(e.target.value)}
            placeholder="e.g. Family Highland Vacation"
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-stone-900 border border-white/15 text-xs font-bold text-white outline-none focus:border-emerald-400"
          />
        </div>

        {/* Duration */}
        <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3 space-y-2">
          <div className="text-[11px] font-mono uppercase text-stone-400 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isBm ? 'Tempoh Percutian' : 'Duration'}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`min-h-[36px] rounded-xl text-xs font-bold font-mono cursor-pointer border transition-colors ${
                  days === d
                    ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : 'bg-stone-900 border-white/10 text-stone-300 hover:border-white/25'
                }`}
              >
                {d === 1 ? '1D' : `${d}D${d - 1}N`}
              </button>
            ))}
          </div>
        </div>

        {/* Pax Count */}
        <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3 space-y-2">
          <div className="text-[11px] font-mono uppercase text-stone-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>{isBm ? 'Bilangan Ahli (Pax)' : 'Group Size (Pax)'}</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {[1, 2, 3, 4, 6].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPaxCount(p)}
                className={`min-h-[36px] rounded-xl text-xs font-bold font-mono tabular-nums cursor-pointer border transition-colors ${
                  paxCount === p
                    ? 'bg-sky-500 text-stone-950 border-sky-400'
                    : 'bg-stone-900 border-white/10 text-stone-300 hover:border-white/25'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Travel Tier */}
        <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3 space-y-2">
          <div className="text-[11px] font-mono uppercase text-stone-400">
            {isBm ? 'Gaya Perjalanan' : 'Travel Tier'}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => setTravelTier(tier.id)}
                className={`min-h-[36px] rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                  travelTier === tier.id
                    ? 'bg-amber-500 text-stone-950 border-amber-400'
                    : 'bg-stone-900 border-white/10 text-stone-300 hover:border-white/25'
                }`}
              >
                {isBm ? tier.labelBm : tier.labelEn}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top Visited Places Highlights */}
      {computedAverages.topVisited.length > 0 && (
        <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-2">
          <div className="text-xs font-bold text-stone-200 flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isBm ? 'Tempat Paling Kerap Dilawati & Purata Belanja' : 'Top Visited Places & Average Spend'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {computedAverages.topVisited.map((item) => (
              <div key={item.placeName} className="p-2.5 rounded-xl bg-stone-900 border border-white/5 space-y-1">
                <div className="text-xs font-bold text-white truncate">{item.placeName}</div>
                <div className="flex justify-between text-[11px] font-mono text-stone-400">
                  <span>{item.township}</span>
                  <span className="text-emerald-300 font-bold">Avg. RM {item.averageSpend}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
