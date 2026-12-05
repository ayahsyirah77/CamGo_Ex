import { openDB, IDBPDatabase } from 'idb';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  addDoc,
  average,
  collection,
  count,
  getAggregateFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { HighlandExpenseCategory, TripCapsule, TripExpense, TripStop } from '../types';

export type CitizenshipTier = 'mykad' | 'non_citizen' | 'mixed';
export type GroupType = 'solo' | 'couple' | 'family' | 'group';
export type BudgetTier = 'budget' | 'mid_range' | 'premium';

export interface TripBenchmarkRecord {
  paxCount: number;
  nights: number;
  days: number;
  citizenshipTier: CitizenshipTier;
  groupType: GroupType;
  budgetTier: BudgetTier;
  totals: {
    food: number;
    attractions: number;
    stays: number;
    transport: number;
    overall: number;
  };
  perPaxPerDay: number;
  selectedDirectoryIds: {
    food: string[];
    attractions: string[];
    stays: string[];
  };
  ocrVerifiedCount: number;
  createdAt?: unknown;
}

export interface CrowdsourcedAveragesResult {
  sampleSize: number;
  isLiveCloud: boolean;
  avgPerPaxPerDay: number;
  avgFood: number;
  avgAttractions: number;
  avgStays: number;
  avgTransport: number;
  updatedAt: number;
}

export interface DirectoryCatalogItem {
  id: string;
  name: string;
  category: 'stays' | 'food' | 'attractions';
  township?: string;
  pricePerUnit?: number; // stays: per night/room, food: per meal per pax, attractions: adult citizen fallback
  adultCitizenRm?: number;
  adultNonCitizenRm?: number;
  childCitizenRm?: number;
  childNonCitizenRm?: number;
  seniorCitizenRm?: number;
  seniorNonCitizenRm?: number;
  isFreeEntry?: boolean;
  subLabel?: string;
}

export interface RecommendedSpotItem {
  id: string;
  name: string;
  category: 'stays' | 'food' | 'attractions';
  township: string;
  estimatedGroupCostRm: number;
  unitNote: string;
  isFreeEntry: boolean;
  popularityHits: number;
  subLabel?: string;
}

export interface BudgetRecommendationResult {
  targetBudgetRM: number;
  paxCount: number;
  nights: number;
  days: number;
  citizenshipTier: CitizenshipTier;
  budgetTier: BudgetTier;
  isOfflineEstimate: boolean;
  sampleSize: number;
  allocation: {
    staysTargetRm: number;
    foodTargetRm: number;
    attractionsTargetRm: number;
    transportReserveRm: number;
  };
  stays: RecommendedSpotItem[];
  food: RecommendedSpotItem[];
  attractions: RecommendedSpotItem[];
  estimatedTotalRm: number;
  remainingBufferRm: number;
}

const OFFLINE_SYNC_DB = 'camgo_offline_sync_db';
const OFFLINE_SYNC_STORE = 'pending_trip_benchmarks';
const LOCAL_BENCHMARK_CACHE_KEY = 'camgo_trip_benchmarks_cache_v1';
const LOCAL_AVG_TTL_MS = 24 * 60 * 60 * 1000;

const BASELINE_PER_PAX_DAY: Record<BudgetTier, {
  perPaxPerDay: number;
  foodRatio: number;
  attractionsRatio: number;
  staysRatio: number;
  transportRatio: number;
}> = {
  budget: {
    perPaxPerDay: 105,
    foodRatio: 0.34,
    attractionsRatio: 0.16,
    staysRatio: 0.36,
    transportRatio: 0.14,
  },
  mid_range: {
    perPaxPerDay: 195,
    foodRatio: 0.28,
    attractionsRatio: 0.18,
    staysRatio: 0.41,
    transportRatio: 0.13,
  },
  premium: {
    perPaxPerDay: 360,
    foodRatio: 0.24,
    attractionsRatio: 0.17,
    staysRatio: 0.48,
    transportRatio: 0.11,
  },
};

function slugifyId(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function deriveGroupType(paxCount: number): GroupType {
  if (paxCount <= 1) return 'solo';
  if (paxCount === 2) return 'couple';
  if (paxCount <= 5) return 'family';
  return 'group';
}

function deriveBudgetTier(perPaxPerDay: number): BudgetTier {
  if (perPaxPerDay < 120) return 'budget';
  if (perPaxPerDay <= 280) return 'mid_range';
  return 'premium';
}

function mapCategoryBucket(cat: HighlandExpenseCategory | string): 'food' | 'attractions' | 'stays' | 'transport' {
  if (cat === 'Accommodation') return 'stays';
  if (cat === 'Farm & Attraction Tickets') return 'attractions';
  if (cat === 'Fuel & Toll' || cat === 'Taxi & Transport') return 'transport';
  return 'food';
}

export class TripBenchmarkService {
  private offlineDbPromise: Promise<IDBPDatabase> | null = null;
  private isFlushing = false;
  private authBootstrapped = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.initSilentAnonymousAuth();
      window.addEventListener('online', () => {
        void this.flushOfflineQueue();
      });
      // Attempt flush slightly after startup if online
      window.setTimeout(() => {
        if (navigator.onLine) {
          void this.flushOfflineQueue();
        }
      }, 3500);
    }
  }

  private initSilentAnonymousAuth(): void {
    if (this.authBootstrapped || !auth) return;
    this.authBootstrapped = true;
    try {
      onAuthStateChanged(auth, async (user) => {
        if (!user && typeof navigator !== 'undefined' && navigator.onLine) {
          try {
            await signInAnonymously(auth);
          } catch (err: any) {
            // Gracefully ignore if Anonymous Auth provider is disabled in Firebase Console
            if (
              err?.code !== 'auth/admin-restricted-operation' &&
              err?.code !== 'auth/operation-not-allowed'
            ) {
              console.warn('[TripBenchmarkService] Anonymous auth deferred:', err?.message || err);
            }
          }
        }
      });
    } catch {
      // Ignore auth listener initialization issues offline
    }
  }

  private async ensureAuthSession(): Promise<boolean> {
    if (!auth) return false;
    if (auth.currentUser) return true;
    try {
      await signInAnonymously(auth);
      return Boolean(auth.currentUser);
    } catch {
      return false;
    }
  }

  private async getOfflineDb(): Promise<IDBPDatabase | null> {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
    if (!this.offlineDbPromise) {
      this.offlineDbPromise = openDB(OFFLINE_SYNC_DB, 1, {
        upgrade(database) {
          if (!database.objectStoreNames.contains(OFFLINE_SYNC_STORE)) {
            database.createObjectStore(OFFLINE_SYNC_STORE, {
              keyPath: 'queueId',
            });
          }
        },
      }).catch(() => {
        this.offlineDbPromise = null;
        return null as unknown as IDBPDatabase;
      });
    }
    return this.offlineDbPromise;
  }

  /**
   * Strips ALL personally identifiable information and produces an immutable anonymous benchmark record.
   */
  public sanitizeTripToBenchmark(rawTrip: Partial<TripCapsule> & Record<string, any>): TripBenchmarkRecord {
    const paxCount = Math.max(1, Math.min(50, Math.round(Number(rawTrip.paxCount) || 2)));
    const startMs = new Date(String(rawTrip.startDate || '')).getTime();
    const endMs = new Date(String(rawTrip.endDate || '')).getTime();
    const computedDays =
      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
        ? Math.max(1, Math.min(31, Math.round((endMs - startMs) / 86_400_000) + 1))
        : Math.max(1, Math.min(31, Number(rawTrip.days) || 2));
    const nights = Math.max(0, Math.min(30, computedDays - 1));

    const rawCitizenship = String(rawTrip.citizenshipTier || 'mykad').toLowerCase();
    const citizenshipTier: CitizenshipTier =
      rawCitizenship === 'non_citizen' || rawCitizenship === 'mixed' ? rawCitizenship : 'mykad';

    let food = 0;
    let attractions = 0;
    let stays = 0;
    let transport = 0;
    let ocrVerifiedCount = 0;

    const foodIds = new Set<string>();
    const attractionIds = new Set<string>();
    const stayIds = new Set<string>();

    const expenses: TripExpense[] = Array.isArray(rawTrip.expenses) ? rawTrip.expenses : [];
    for (const exp of expenses) {
      const amount = Math.max(0, Number(exp?.amountRm) || 0);
      const bucket = mapCategoryBucket(exp?.category || '');
      if (bucket === 'stays') {
        stays += amount;
        if (exp?.merchant) stayIds.add(slugifyId(exp.merchant));
      } else if (bucket === 'attractions') {
        attractions += amount;
        if (exp?.merchant) attractionIds.add(slugifyId(exp.merchant));
      } else if (bucket === 'transport') {
        transport += amount;
      } else {
        food += amount;
        if (exp?.merchant) foodIds.add(slugifyId(exp.merchant));
      }

      if (exp?.sourceModule === 'receipt_ocr') {
        ocrVerifiedCount += 1;
      }
    }

    const stops: TripStop[] = Array.isArray(rawTrip.stops) ? rawTrip.stops : [];
    for (const stop of stops) {
      const id = stop.placeId || slugifyId(stop.title);
      if (!id) continue;
      if (stop.category === 'Homestay') stayIds.add(id);
      else if (stop.category === 'Dining' || stop.category === 'Market') foodIds.add(id);
      else attractionIds.add(id);
    }

    const overall = Number((food + attractions + stays + transport).toFixed(2));
    const perPaxPerDay = Number((overall / (paxCount * computedDays)).toFixed(2));

    const budgetTier: BudgetTier =
      overall > 0
        ? deriveBudgetTier(perPaxPerDay)
        : rawTrip.travelTier === 'Budget'
        ? 'budget'
        : rawTrip.travelTier === 'Leisure'
        ? 'premium'
        : 'mid_range';

    return {
      paxCount,
      nights,
      days: computedDays,
      citizenshipTier,
      groupType: deriveGroupType(paxCount),
      budgetTier,
      totals: {
        food: Number(food.toFixed(2)),
        attractions: Number(attractions.toFixed(2)),
        stays: Number(stays.toFixed(2)),
        transport: Number(transport.toFixed(2)),
        overall,
      },
      perPaxPerDay,
      selectedDirectoryIds: {
        food: Array.from(foodIds).filter(Boolean).slice(0, 30),
        attractions: Array.from(attractionIds).filter(Boolean).slice(0, 30),
        stays: Array.from(stayIds).filter(Boolean).slice(0, 15),
      },
      ocrVerifiedCount,
    };
  }

  /**
   * Silently pushes anonymized snapshot to `trip_benchmarks` or queues offline in IndexedDB.
   * Never throws or blocks the user's Save action.
   */
  public async recordSavedTripSilently(rawTrip: Partial<TripCapsule> & Record<string, any>): Promise<void> {
    try {
      const payload = this.sanitizeTripToBenchmark(rawTrip);
      const isZeroAll =
        payload.totals.overall === 0 &&
        payload.selectedDirectoryIds.food.length === 0 &&
        payload.selectedDirectoryIds.attractions.length === 0 &&
        payload.selectedDirectoryIds.stays.length === 0;
      if (isZeroAll) return;

      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (!isOnline || !db) {
        await this.enqueueOfflineBenchmark(payload);
        return;
      }

      const authed = await this.ensureAuthSession();
      if (!authed) {
        await this.enqueueOfflineBenchmark(payload);
        return;
      }

      await addDoc(collection(db, 'trip_benchmarks'), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } catch {
      // If cloud write fails (signal drop in highlands, App Check, etc.), queue offline silently
      try {
        const payload = this.sanitizeTripToBenchmark(rawTrip);
        await this.enqueueOfflineBenchmark(payload);
      } catch {
        // Silent failure guaranteed
      }
    }
  }

  private async enqueueOfflineBenchmark(record: TripBenchmarkRecord): Promise<void> {
    const queueId = `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const idb = await this.getOfflineDb();
      if (idb) {
        await idb.put(OFFLINE_SYNC_STORE, { queueId, record, queuedAt: Date.now() });
      }
    } catch {
      // Fallback to localStorage queue
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('camgo_pending_benchmarks_ls');
          const arr = raw ? JSON.parse(raw) : [];
          arr.push({ queueId, record, queuedAt: Date.now() });
          localStorage.setItem('camgo_pending_benchmarks_ls', JSON.stringify(arr.slice(-30)));
        } catch {}
      }
    }
  }

  public async flushOfflineQueue(): Promise<number> {
    if (this.isFlushing || !db || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return 0;
    }
    this.isFlushing = true;
    let uploaded = 0;

    try {
      const authed = await this.ensureAuthSession();
      if (!authed) return 0;

      const idb = await this.getOfflineDb();
      if (idb) {
        const queuedItems = (await idb.getAll(OFFLINE_SYNC_STORE)) as Array<{
          queueId: string;
          record: TripBenchmarkRecord;
        }>;
        for (const item of queuedItems) {
          try {
            await addDoc(collection(db, 'trip_benchmarks'), {
              ...item.record,
              createdAt: serverTimestamp(),
            });
            await idb.delete(OFFLINE_SYNC_STORE, item.queueId);
            uploaded += 1;
          } catch {
            // Leave remaining queued items for next reconnect
            break;
          }
        }
      }

      if (typeof window !== 'undefined') {
        const lsRaw = localStorage.getItem('camgo_pending_benchmarks_ls');
        if (lsRaw) {
          const arr = JSON.parse(lsRaw) as Array<{ queueId: string; record: TripBenchmarkRecord }>;
          const remaining: typeof arr = [];
          for (const item of arr) {
            try {
              await addDoc(collection(db, 'trip_benchmarks'), {
                ...item.record,
                createdAt: serverTimestamp(),
              });
              uploaded += 1;
            } catch {
              remaining.push(item);
            }
          }
          if (remaining.length > 0) {
            localStorage.setItem('camgo_pending_benchmarks_ls', JSON.stringify(remaining));
          } else {
            localStorage.removeItem('camgo_pending_benchmarks_ls');
          }
        }
      }
    } catch {
      // silent
    } finally {
      this.isFlushing = false;
    }
    return uploaded;
  }

  private getFallbackAverages(paxCount: number, budgetTier: BudgetTier): CrowdsourcedAveragesResult {
    const base = BASELINE_PER_PAX_DAY[budgetTier] || BASELINE_PER_PAX_DAY.mid_range;
    const typicalDays = 2;
    const estTotal = base.perPaxPerDay * paxCount * typicalDays;
    return {
      sampleSize: 0,
      isLiveCloud: false,
      avgPerPaxPerDay: base.perPaxPerDay,
      avgFood: Math.round(estTotal * base.foodRatio),
      avgAttractions: Math.round(estTotal * base.attractionsRatio),
      avgStays: Math.round(estTotal * base.staysRatio),
      avgTransport: Math.round(estTotal * base.transportRatio),
      updatedAt: Date.now(),
    };
  }

  /**
   * Queries aggregate statistics from `trip_benchmarks` with 24h localStorage caching.
   */
  public async getCrowdsourcedAverages(
    paxCount: number,
    budgetTier: BudgetTier = 'mid_range'
  ): Promise<CrowdsourcedAveragesResult> {
    const cacheKey = `${LOCAL_BENCHMARK_CACHE_KEY}_${budgetTier}`;
    if (typeof window !== 'undefined') {
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as CrowdsourcedAveragesResult;
          if (parsed && Date.now() - parsed.updatedAt < LOCAL_AVG_TTL_MS && parsed.sampleSize > 0) {
            return parsed;
          }
        }
      } catch {}
    }

    const fallback = this.getFallbackAverages(paxCount, budgetTier);
    if (!db || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return fallback;
    }

    try {
      const q = query(
        collection(db, 'trip_benchmarks'),
        where('budgetTier', '==', budgetTier),
        limit(100)
      );
      const snapshot = await getAggregateFromServer(q, {
        sampleSize: count(),
        avgPerPaxPerDay: average('perPaxPerDay'),
        avgFood: average('totals.food'),
        avgAttractions: average('totals.attractions'),
        avgStays: average('totals.stays'),
        avgTransport: average('totals.transport'),
      });

      const data = snapshot.data();
      const sampleSize = Number(data.sampleSize || 0);
      if (sampleSize > 0 && Number(data.avgPerPaxPerDay) > 0) {
        const result: CrowdsourcedAveragesResult = {
          sampleSize,
          isLiveCloud: true,
          avgPerPaxPerDay: Math.round(Number(data.avgPerPaxPerDay)),
          avgFood: Math.round(Number(data.avgFood) || fallback.avgFood),
          avgAttractions: Math.round(Number(data.avgAttractions) || fallback.avgAttractions),
          avgStays: Math.round(Number(data.avgStays) || fallback.avgStays),
          avgTransport: Math.round(Number(data.avgTransport) || fallback.avgTransport),
          updatedAt: Date.now(),
        };
        if (typeof window !== 'undefined') {
          localStorage.setItem(cacheKey, JSON.stringify(result));
        }
        return result;
      }
    } catch {
      // Fallback gracefully when offline or rules/index unready
    }

    return fallback;
  }

  /**
   * Budget-Aware AI Trip & Spot Recommender backed by crowdsourced trip_benchmarks popularity + rates.
   */
  public async recommendTripByBudget(params: {
    targetBudgetRM: number;
    paxCount: number;
    nights: number;
    days: number;
    citizenshipTier: CitizenshipTier;
    catalog: DirectoryCatalogItem[];
  }): Promise<BudgetRecommendationResult> {
    const targetBudgetRM = Math.max(50, Math.round(params.targetBudgetRM || 500));
    const paxCount = Math.max(1, Math.min(30, Math.round(params.paxCount || 2)));
    const nights = Math.max(0, Math.min(14, Math.round(params.nights)));
    const days = Math.max(1, Math.min(15, Math.round(params.days || nights + 1)));
    const citizenshipTier = params.citizenshipTier || 'mykad';
    const perPaxPerDayTarget = targetBudgetRM / (paxCount * days);
    const budgetTier = deriveBudgetTier(perPaxPerDayTarget);

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : false;
    let isOfflineEstimate = !isOnline || !db;
    let sampleSize = 0;
    const popularityMap = new Map<string, number>();

    if (!isOfflineEstimate && db) {
      try {
        const q = query(
          collection(db, 'trip_benchmarks'),
          orderBy('createdAt', 'desc'),
          limit(50)
        );
        const snap = await getDocs(q);
        sampleSize = snap.size;
        snap.forEach((docSnap) => {
          const data = docSnap.data() as TripBenchmarkRecord;
          const ids = [
            ...(data.selectedDirectoryIds?.stays || []),
            ...(data.selectedDirectoryIds?.food || []),
            ...(data.selectedDirectoryIds?.attractions || []),
          ];
          ids.forEach((id) => {
            if (id) popularityMap.set(id, (popularityMap.get(id) || 0) + 1);
          });
        });
      } catch {
        isOfflineEstimate = true;
      }
    }

    // Budget category envelope allocation
    const staysPct = nights === 0 ? 0 : budgetTier === 'budget' ? 0.38 : budgetTier === 'premium' ? 0.45 : 0.42;
    const foodPct = nights === 0 ? 0.48 : 0.28;
    const attractionsPct = nights === 0 ? 0.34 : 0.18;
    const transportPct = Math.max(0.08, 1 - staysPct - foodPct - attractionsPct);

    const staysTargetRm = Math.round(targetBudgetRM * staysPct);
    const foodTargetRm = Math.round(targetBudgetRM * foodPct);
    const attractionsTargetRm = Math.round(targetBudgetRM * attractionsPct);
    const transportReserveRm = Math.round(targetBudgetRM * transportPct);

    const getPopularity = (item: DirectoryCatalogItem) =>
      popularityMap.get(item.id) || popularityMap.get(slugifyId(item.name)) || 0;

    // 1. Recommend Stays (within nightly allocation * nights * rooms)
    const staysPool = params.catalog.filter((c) => c.category === 'stays');
    const roomsNeeded = Math.max(1, Math.ceil(paxCount / 4));
    const maxNightlyBudget = nights > 0 ? staysTargetRm / nights : 0;

    const scoredStays = staysPool
      .map((s) => {
        const nightRate = Math.max(60, Number(s.pricePerUnit) || 180) * roomsNeeded;
        const totalStayCost = nightRate * nights;
        const pop = getPopularity(s);
        const fitDiff = Math.abs(nightRate - maxNightlyBudget);
        const affordable = nightRate <= maxNightlyBudget * 1.15;
        return { item: s, nightRate, totalStayCost, pop, fitDiff, affordable };
      })
      .sort((a, b) => {
        if (a.affordable !== b.affordable) return a.affordable ? -1 : 1;
        if (b.pop !== a.pop) return b.pop - a.pop;
        return a.fitDiff - b.fitDiff;
      });

    const stays: RecommendedSpotItem[] = [];
    if (nights > 0 && scoredStays.length > 0) {
      const topStay = scoredStays[0];
      stays.push({
        id: topStay.item.id,
        name: topStay.item.name,
        category: 'stays',
        township: topStay.item.township || 'Brinchang',
        estimatedGroupCostRm: Math.round(topStay.totalStayCost),
        unitNote: `${nights} night(s) × ${roomsNeeded} unit(s) @ ~RM ${Math.round(topStay.nightRate / roomsNeeded)}/night`,
        isFreeEntry: false,
        popularityHits: topStay.pop,
        subLabel: topStay.item.subLabel,
      });
    }

    // 2. Recommend Food & Dining spots (matching meal spend per pax across days)
    const foodPool = params.catalog.filter((c) => c.category === 'food');
    const targetMealSlots = Math.min(6, Math.max(2, days * 2));
    const perMealGroupBudget = foodTargetRm / targetMealSlots;

    const scoredFood = foodPool
      .map((f) => {
        const perPaxRate = Math.max(12, Number(f.pricePerUnit) || 32);
        const groupMealCost = Math.round(perPaxRate * paxCount * 0.85); // shared table / steamboat scaling
        const pop = getPopularity(f);
        const diff = Math.abs(groupMealCost - perMealGroupBudget);
        return { item: f, groupMealCost, pop, diff };
      })
      .sort((a, b) => {
        const aWithin = a.groupMealCost <= perMealGroupBudget * 1.35;
        const bWithin = b.groupMealCost <= perMealGroupBudget * 1.35;
        if (aWithin !== bWithin) return aWithin ? -1 : 1;
        if (b.pop !== a.pop) return b.pop - a.pop;
        return a.diff - b.diff;
      });

    const food: RecommendedSpotItem[] = [];
    let runningFoodRm = 0;
    for (const candidate of scoredFood) {
      if (food.length >= targetMealSlots) break;
      if (food.length === 0 || runningFoodRm + candidate.groupMealCost <= foodTargetRm * 1.15) {
        food.push({
          id: candidate.item.id,
          name: candidate.item.name,
          category: 'food',
          township: candidate.item.township || 'Tanah Rata',
          estimatedGroupCostRm: candidate.groupMealCost,
          unitNote: `~RM ${Math.round(candidate.groupMealCost / paxCount)}/pax × ${paxCount} pax`,
          isFreeEntry: false,
          popularityHits: candidate.pop,
          subLabel: candidate.item.subLabel,
        });
        runningFoodRm += candidate.groupMealCost;
      }
    }

    // 3. Recommend Attractions & Farms (respecting citizen/non-citizen pricing + free spots)
    const attrPool = params.catalog.filter((c) => c.category === 'attractions');
    const calcAttrCost = (item: DirectoryCatalogItem) => {
      if (item.isFreeEntry) return 0;
      const rate =
        citizenshipTier === 'non_citizen'
          ? item.adultNonCitizenRm ?? item.adultCitizenRm ?? item.pricePerUnit ?? 0
          : citizenshipTier === 'mixed'
          ? ((item.adultCitizenRm ?? item.pricePerUnit ?? 0) + (item.adultNonCitizenRm ?? item.pricePerUnit ?? 0)) / 2
          : item.adultCitizenRm ?? item.pricePerUnit ?? 0;
      return Math.round(rate * paxCount);
    };

    const paidAttractions = attrPool
      .map((a) => ({ item: a, cost: calcAttrCost(a), pop: getPopularity(a) }))
      .filter((x) => x.cost > 0)
      .sort((a, b) => {
        if (b.pop !== a.pop) return b.pop - a.pop;
        return a.cost - b.cost;
      });

    const freeAttractions = attrPool
      .map((a) => ({ item: a, cost: calcAttrCost(a), pop: getPopularity(a) }))
      .filter((x) => x.cost === 0)
      .sort((a, b) => b.pop - a.pop);

    const attractions: RecommendedSpotItem[] = [];
    let runningAttrRm = 0;
    const maxAttrSpots = Math.min(8, Math.max(3, days * 2 + 1));

    for (const candidate of paidAttractions) {
      if (attractions.length >= Math.max(2, maxAttrSpots - 2)) break;
      if (runningAttrRm + candidate.cost <= attractionsTargetRm * 1.1) {
        attractions.push({
          id: candidate.item.id,
          name: candidate.item.name,
          category: 'attractions',
          township: candidate.item.township || 'Kea Farm',
          estimatedGroupCostRm: candidate.cost,
          unitNote:
            citizenshipTier === 'non_citizen'
              ? `Non-Citizen rate × ${paxCount} pax`
              : `MyKad rate × ${paxCount} pax`,
          isFreeEntry: false,
          popularityHits: candidate.pop,
          subLabel: candidate.item.subLabel,
        });
        runningAttrRm += candidate.cost;
      }
    }

    // Pad remaining slots with iconic Free-Entry Highland spots
    for (const freeSpot of freeAttractions) {
      if (attractions.length >= maxAttrSpots) break;
      attractions.push({
        id: freeSpot.item.id,
        name: freeSpot.item.name,
        category: 'attractions',
        township: freeSpot.item.township || 'Brinchang',
        estimatedGroupCostRm: 0,
        unitNote: 'Free Entry · Scenic / Farm Walk',
        isFreeEntry: true,
        popularityHits: freeSpot.pop,
        subLabel: freeSpot.item.subLabel,
      });
    }

    const staysTotal = stays.reduce((s, x) => s + x.estimatedGroupCostRm, 0);
    const foodTotal = food.reduce((s, x) => s + x.estimatedGroupCostRm, 0);
    const attrTotal = attractions.reduce((s, x) => s + x.estimatedGroupCostRm, 0);
    const estimatedTotalRm = Math.round(staysTotal + foodTotal + attrTotal + transportReserveRm);
    const remainingBufferRm = Math.round(targetBudgetRM - estimatedTotalRm);

    return {
      targetBudgetRM,
      paxCount,
      nights,
      days,
      citizenshipTier,
      budgetTier,
      isOfflineEstimate,
      sampleSize,
      allocation: {
        staysTargetRm,
        foodTargetRm,
        attractionsTargetRm,
        transportReserveRm,
      },
      stays,
      food,
      attractions,
      estimatedTotalRm,
      remainingBufferRm,
    };
  }
}

export const tripBenchmarkService = new TripBenchmarkService();
