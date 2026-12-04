import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Language,
  Place,
  SpendingBenchmarkEntry,
  Township,
  TripCapsule,
  TripTravelTier,
} from '../types';
import { UserProfile } from '../services/firebase';
import {
  HIGHLAND_EXPENSE_CATEGORIES,
  buildRecommendedItineraryStops,
  computePredictiveBudget,
  fetchCommunitySpendingBenchmarks,
  loadCachedBenchmarks,
  loadTripsLocal,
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
  const [paxCount, setPaxCount] = useState<number>(4);
  const [travelTier, setTravelTier] = useState<TripTravelTier>('Family');
  const [township, setTownship] = useState<Township>('Brinchang');
  const [benchmarks, setBenchmarks] = useState<SpendingBenchmarkEntry[]>(() =>
    loadCachedBenchmarks()
  );
  const [userTrips, setUserTrips] = useState<TripCapsule[]>(() =>
    loadTripsLocal(currentUser?.uid)
  );
  const [savingTrip, setSavingTrip] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setUserTrips(loadTripsLocal(currentUser?.uid));
    let mounted = true;
    fetchCommunitySpendingBenchmarks().then((rows) => {
      if (mounted && rows.length > 0) {
        setBenchmarks(rows);
      }
    });

    const handleTripsUpdate = () => {
      setUserTrips(loadTripsLocal(currentUser?.uid));
    };
    window.addEventListener('camgo-trips-updated', handleTripsUpdate);
    return () => {
      mounted = false;
      window.removeEventListener('camgo-trips-updated', handleTripsUpdate);
    };
  }, [currentUser?.uid]);

  const prediction = useMemo(
    () =>
      computePredictiveBudget({
        days,
        paxCount,
        travelTier,
        township,
        userTrips,
        communityBenchmarks: benchmarks,
      }),
    [days, paxCount, travelTier, township, userTrips, benchmarks]
  );

  const recommendedStops = useMemo(
    () =>
      buildRecommendedItineraryStops({
        days,
        township,
        travelTier,
        places,
      }),
    [days, township, travelTier, places]
  );

  const durationBadge = days === 1 ? '1D' : `${days}D${days - 1}N`;

  const handleSaveRecommendedTrip = async () => {
    if (savingTrip) return;
    setSavingTrip(true);
    try {
      const start = new Date();
      const end = new Date(start.getTime() + (days - 1) * 86_400_000);
      const newTrip: TripCapsule = {
        id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        uid: currentUser?.uid,
        title: `${durationBadge} ${travelTier} Escape — ${township}`,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        paxCount,
        travelTier,
        township,
        status: 'active',
        stops: recommendedStops,
        expenses: [],
        stampsEarnedIds: [],
        predictedBudgetMinRm: prediction.minRm,
        predictedBudgetMaxRm: prediction.maxRm,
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
      aria-label={isBm ? 'Peramal Kos & Jadual Pintar' : 'Smart Trip Cost Predictor'}
      className="w-full rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-stone-900/95 via-slate-950/95 to-emerald-950/35 p-4 sm:p-6 shadow-2xl space-y-4"
    >
      {/* Top Headline */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider">
              <TrendingUp className="w-3 h-3" />
              <span>{prediction.confidenceLabel}</span>
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-heading font-extrabold text-white leading-tight">
            {isBm
              ? 'Peramal Bajet & Cadangan Jadual Cameron'
              : 'Smart Trip Cost Predictor & Recommended Itinerary'}
          </h3>
          <p className="text-sm sm:text-base font-bold text-amber-300 tabular-nums">
            {durationBadge} {travelTier} {isBm ? 'ke' : 'Trip to'} {township}:{' '}
            {isBm ? 'Angg.' : 'Est.'} RM {prediction.minRm}–RM {prediction.maxRm}
            <span className="text-xs font-mono text-stone-300 ml-2">
              (~RM {prediction.perPersonMidpointRm}/{isBm ? 'orang' : 'pax'})
            </span>
          </p>
        </div>

        <button
          type="button"
          disabled={savingTrip}
          onClick={handleSaveRecommendedTrip}
          className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer shrink-0 transition-colors"
        >
          {savedFeedback ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>{isBm ? 'Disimpan ke Jurnal!' : 'Saved to Trip Journal!'}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>{isBm ? 'Guna Jadual & Simpan Trip' : 'Apply & Open in Trip Journal'}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
            {[1, 2, 4, 6, 8].map((p) => (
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

        {/* Base Township */}
        <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3 space-y-2">
          <label
            htmlFor="predictor-township"
            className="text-[11px] font-mono uppercase text-stone-400 flex items-center gap-1.5"
          >
            <MapPin className="w-3.5 h-3.5 text-rose-400" />
            <span>{isBm ? 'Pekan Utama' : 'Base Township'}</span>
          </label>
          <select
            id="predictor-township"
            value={township}
            onChange={(e) => setTownship(e.target.value as Township)}
            className="w-full min-h-[36px] px-2.5 rounded-xl bg-stone-900 border border-white/15 text-xs font-bold text-white outline-none cursor-pointer focus:border-emerald-400"
          >
            {PREDICTOR_TOWNSHIPS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Breakdown & Auto-Recommended Route */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 rounded-2xl bg-stone-950/75 border border-white/10 p-3.5 space-y-2">
          <div className="text-xs font-bold text-stone-200">
            {isBm ? 'Anggaran Pecahan 6 Kategori (2026)' : 'Predicted 6-Category Spend Breakdown'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {HIGHLAND_EXPENSE_CATEGORIES.map((cat) => (
              <div
                key={cat}
                className="rounded-xl bg-stone-900/90 border border-white/5 px-2.5 py-2 flex flex-col justify-between"
              >
                <span className="text-[10px] text-stone-400 truncate">{cat}</span>
                <span className="text-xs sm:text-sm font-mono font-extrabold text-emerald-300 tabular-nums mt-0.5">
                  RM {prediction.byCategory[cat] || 0}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-stone-950/75 border border-white/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-stone-200">
            <span>{isBm ? 'Sorotan Hentian Disyorkan' : 'Weather-Smart Recommended Stops'}</span>
            <span className="text-[10px] font-mono text-emerald-300">
              {recommendedStops.length} {isBm ? 'hentian' : 'stops'}
            </span>
          </div>
          <ul className="space-y-1.5">
            {recommendedStops.slice(0, 4).map((stop) => (
              <li
                key={stop.id}
                className="flex items-center justify-between gap-2 text-xs bg-stone-900/80 px-2.5 py-1.5 rounded-xl border border-white/5"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="text-[10px] font-mono text-amber-300 shrink-0">
                    D{stop.dayNumber} · {stop.timeLabel}
                  </span>
                  <span className="text-stone-100 font-semibold truncate">{stop.title}</span>
                </div>
                <span className="text-[10px] font-mono text-stone-400 shrink-0">
                  {stop.isOutdoor ? 'Outdoor' : 'Indoor'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
