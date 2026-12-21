import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  BudgetComparison,
  ItineraryStop,
  TaxiSegment,
  TripState,
} from '../types/camgoSync';
import { getPartyTotalPax, recalculateBudget } from '../lib/camgoSyncLogic';
import { useCamGoSync } from '../context/CamGoSyncProvider';

export const SHARED_ITINERARIES_CACHE_KEY = 'camgo_shared_itineraries_cache_v1';

function roundDiff(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function generateCloneStopId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `stop_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `stop_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

function generateCloneTaxiId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `taxi_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `taxi_${Date.now().toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

function readSharedCache(): TripState[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SHARED_ITINERARIES_CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TripState[]) : [];
  } catch {
    return [];
  }
}

function writeSharedCache(list: TripState[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHARED_ITINERARIES_CACHE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function useSharedItineraries() {
  const { trip: activeTrip, replaceTrip } = useCamGoSync();
  const [sharedTrips, setSharedTrips] = useState<TripState[]>(() => readSharedCache());
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCompareIds, setSelectedCompareIds] = useState<string[]>([]);

  const fetchSharedItineraries = useCallback(async () => {
    if (!db) return;
    setLoading(true);
    setError(null);
    try {
      const q = query(
        collection(db, 'shared_itineraries'),
        orderBy('updatedAt', 'desc'),
        limit(25)
      );
      const snap = await getDocs(q);
      const loaded: TripState[] = snap.docs
        .map((docSnap) => {
          const data = docSnap.data() as TripState;
          if (!data || !data.tripId) return null;
          const stops = Array.isArray(data.stops) ? data.stops : [];
          const taxiSegments = Array.isArray(data.taxiSegments) ? data.taxiSegments : [];
          const party = data.party || {
            citizenship: 'mykad',
            adults: 2,
            children: 0,
            seniors: 0,
          };
          return {
            ...data,
            tripId: docSnap.id || data.tripId,
            stops,
            taxiSegments,
            party,
            stamps: Array.isArray(data.stamps) ? data.stamps : [],
            budget: recalculateBudget(stops, party, taxiSegments),
          } as TripState;
        })
        .filter((item): item is TripState => item !== null);

      setSharedTrips(loaded);
      writeSharedCache(loaded);
    } catch (err) {
      const cached = readSharedCache();
      if (cached.length > 0) {
        setSharedTrips(cached);
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh shared itineraries. Showing cached copies.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSharedItineraries();
  }, [fetchSharedItineraries]);

  const toggleCompare = useCallback((tripId: string) => {
    setSelectedCompareIds((prev) => {
      if (prev.includes(tripId)) {
        return prev.filter((id) => id !== tripId);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, tripId];
    });
  }, []);

  const clearCompare = useCallback(() => {
    setSelectedCompareIds([]);
  }, []);

  const selectedSharedTrips = useMemo(
    () => sharedTrips.filter((t) => selectedCompareIds.includes(t.tripId)),
    [sharedTrips, selectedCompareIds]
  );

  const comparisons = useMemo<BudgetComparison[]>(() => {
    const activeBudget = activeTrip.budget;
    const partySizeActive = getPartyTotalPax(activeTrip.party);

    return selectedSharedTrips.map((target) => {
      const partySizeTarget = getPartyTotalPax(target.party);
      return {
        targetTripId: target.tripId,
        targetTitle: target.title,
        ticketDiffMyr: roundDiff(target.budget.ticketTotalMyr - activeBudget.ticketTotalMyr),
        taxiDiffMyr: roundDiff(target.budget.taxiTotalMyr - activeBudget.taxiTotalMyr),
        grandTotalDiffMyr: roundDiff(target.budget.grandTotalMyr - activeBudget.grandTotalMyr),
        stopCountDiff: target.stops.length - activeTrip.stops.length,
        partySizeTarget,
        partySizeActive,
      };
    });
  }, [selectedSharedTrips, activeTrip]);

  const cloneIntoActiveTrip = useCallback(
    (source: TripState, options?: { keepMyParty?: boolean }) => {
      const keepMyParty = options?.keepMyParty !== false;
      const stopIdMap = new Map<string, string>();

      // Generate fresh stop IDs and reset visit/stamp/alert fields
      const clonedStops: ItineraryStop[] = source.stops.map((stop, idx) => {
        const freshId = generateCloneStopId(idx);
        stopIdMap.set(stop.id, freshId);
        const cloned: ItineraryStop = {
          id: freshId,
          directoryId: stop.directoryId,
          name: stop.name,
          category: stop.category,
          route: stop.route,
          coords: { ...stop.coords },
          day: stop.day,
          order: idx,
          ...(stop.scheduledTime ? { scheduledTime: stop.scheduledTime } : {}),
          hasEntranceFee: stop.hasEntranceFee,
          ...(stop.pricing ? { pricing: stop.pricing } : {}),
          visited: false,
          stampAwarded: false,
          affectedAlertIds: [],
        };
        return cloned;
      });

      // Remap taxi segment origin/destination IDs to the newly generated stop IDs
      const clonedTaxiSegments: TaxiSegment[] = source.taxiSegments
        .map((seg, idx) => {
          const newFrom = stopIdMap.get(seg.fromStopId);
          const newTo = stopIdMap.get(seg.toStopId);
          if (!newFrom || !newTo) return null;
          return {
            id: generateCloneTaxiId(idx),
            fromStopId: newFrom,
            toStopId: newTo,
            fromName: seg.fromName,
            toName: seg.toName,
            estimatedFareMyr: seg.estimatedFareMyr,
            distanceKm: seg.distanceKm,
          } as TaxiSegment;
        })
        .filter((seg): seg is TaxiSegment => seg !== null);

      const nextParty = keepMyParty ? { ...activeTrip.party } : { ...source.party };

      // Atomic single-write replacement preserving active tripId and recalculating budget once
      replaceTrip({
        title: `${source.title} (Copy)`,
        party: nextParty,
        stops: clonedStops,
        taxiSegments: clonedTaxiSegments,
        stamps: [],
        isPublicReference: false,
      });
    },
    [activeTrip.party, replaceTrip]
  );

  return {
    sharedTrips,
    loading,
    error,
    selectedCompareIds,
    selectedSharedTrips,
    comparisons,
    refreshSharedItineraries: fetchSharedItineraries,
    toggleCompare,
    clearCompare,
    cloneIntoActiveTrip,
  };
}
