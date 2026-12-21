import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  AlertSeverity,
  DirectoryItem,
  HighwayRoute,
  ItineraryStop,
  LiveAlert,
  PartyComposition,
  PassportStamp,
  PassportStampSource,
  SyncQueueItem,
  TaxiSegment,
  TripState,
} from '../types/camgoSync';
import {
  mapAlertsToStops,
  recalculateBudget,
} from '../lib/camgoSyncLogic';
import {
  enqueueSyncItem,
  getQueuedSyncItems,
  removeQueuedSyncItem,
} from '../lib/offlineSyncQueue';

export const ACTIVE_TRIP_STORAGE_KEY = 'camgo_active_trip_v1';

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'queued' | 'local';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createDefaultTrip(): TripState {
  const now = new Date().toISOString();
  const party: PartyComposition = {
    citizenship: 'mykad',
    adults: 2,
    children: 0,
    seniors: 0,
  };
  return {
    tripId: generateId('trip'),
    title: 'My Cameron Highlands Trip',
    isPublicReference: false,
    party,
    stops: [],
    taxiSegments: [],
    stamps: [],
    budget: recalculateBudget([], party, []),
    updatedAt: now,
  };
}

function sanitizeTripPayload(raw: unknown): TripState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.tripId !== 'string' || !obj.tripId.trim()) return null;

  const rawParty = (obj.party && typeof obj.party === 'object'
    ? obj.party
    : {}) as Partial<PartyComposition>;
  const party: PartyComposition = {
    citizenship: rawParty.citizenship === 'foreigner' ? 'foreigner' : 'mykad',
    adults: Math.max(0, Math.floor(Number(rawParty.adults ?? 2) || 0)),
    children: Math.max(0, Math.floor(Number(rawParty.children ?? 0) || 0)),
    seniors: Math.max(0, Math.floor(Number(rawParty.seniors ?? 0) || 0)),
  };

  const stops: ItineraryStop[] = Array.isArray(obj.stops)
    ? (obj.stops as ItineraryStop[]).filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string')
    : [];
  const taxiSegments: TaxiSegment[] = Array.isArray(obj.taxiSegments)
    ? (obj.taxiSegments as TaxiSegment[]).filter(
        (seg) => seg && typeof seg.id === 'string' && typeof seg.fromStopId === 'string'
      )
    : [];
  const stamps: PassportStamp[] = Array.isArray(obj.stamps)
    ? (obj.stamps as PassportStamp[]).filter((st) => st && typeof st.id === 'string')
    : [];

  return {
    tripId: obj.tripId.trim(),
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'My Cameron Highlands Trip',
    isPublicReference: Boolean(obj.isPublicReference),
    ...(typeof obj.ownerUid === 'string' && obj.ownerUid.trim()
      ? { ownerUid: obj.ownerUid.trim() }
      : {}),
    party,
    stops,
    taxiSegments,
    stamps,
    budget: recalculateBudget(stops, party, taxiSegments),
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date().toISOString(),
  };
}

function readLocalTrip(): TripState {
  if (typeof window === 'undefined') return createDefaultTrip();
  try {
    const raw = window.localStorage.getItem(ACTIVE_TRIP_STORAGE_KEY);
    if (!raw) return createDefaultTrip();
    const parsed: unknown = JSON.parse(raw);
    return sanitizeTripPayload(parsed) || createDefaultTrip();
  } catch {
    return createDefaultTrip();
  }
}

function writeLocalTrip(trip: TripState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_TRIP_STORAGE_KEY, JSON.stringify(trip));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeLiveAlert(id: string, data: Record<string, unknown>): LiveAlert {
  const rawRoute = typeof data.route === 'string' ? data.route.toUpperCase().trim() : 'LOCAL';
  const route: HighwayRoute =
    rawRoute === 'FT59' || rawRoute === 'FT185' || rawRoute === 'FT102' || rawRoute === 'LOCAL'
      ? rawRoute
      : 'LOCAL';

  const rawSeverity = typeof data.severity === 'string' ? data.severity.toLowerCase().trim() : 'info';
  const severity: AlertSeverity =
    rawSeverity === 'critical' || rawSeverity === 'warning' || rawSeverity === 'info'
      ? rawSeverity
      : 'info';

  return {
    id,
    route,
    title: typeof data.title === 'string' ? data.title.trim() : 'Highland Advisory',
    severity,
    active: data.active !== false,
    updatedAt:
      typeof data.updatedAt === 'string' && data.updatedAt.trim()
        ? data.updatedAt
        : new Date().toISOString(),
  };
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, val]) => {
      if (val !== undefined) {
        cleaned[key] = stripUndefinedDeep(val);
      }
    });
    return cleaned as T;
  }
  return value;
}

export interface CamGoSyncContextValue {
  trip: TripState;
  alerts: LiveAlert[];
  isOnline: boolean;
  syncStatus: SyncStatus;
  pendingQueueCount: number;
  userUid: string | null;
  addStopFromDirectory: (item: DirectoryItem, day?: number) => ItineraryStop;
  removeStop: (stopId: string) => void;
  reorderStops: (stops: ItineraryStop[]) => void;
  updateParty: (party: PartyComposition) => void;
  updateTripTitle: (title: string) => void;
  upsertTaxiSegment: (segment: Omit<TaxiSegment, 'id'> & { id?: string }) => TaxiSegment;
  removeTaxiSegment: (segmentId: string) => void;
  recordCheckInOrArScan: (
    directoryId: string,
    source: PassportStampSource,
    fallbackStopName?: string
  ) => { stopUpdated: boolean; stampAwarded: boolean };
  replaceTrip: (next: Partial<TripState>) => void;
  publishReferenceSnapshot: () => Promise<{ ok: boolean; queuedOffline: boolean; error?: string }>;
}

const CamGoSyncContext = createContext<CamGoSyncContextValue | null>(null);

export const CamGoSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [trip, setTrip] = useState<TripState>(() => readLocalTrip());
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [userUid, setUserUid] = useState<string | null>(() => auth?.currentUser?.uid || null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline';
    return auth?.currentUser?.uid ? 'syncing' : 'local';
  });
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);

  const tripRef = useRef<TripState>(trip);
  const alertsRef = useRef<LiveAlert[]>(alerts);
  const userUidRef = useRef<string | null>(userUid);
  const isOnlineRef = useRef<boolean>(isOnline);
  const flushingRef = useRef<boolean>(false);

  useEffect(() => {
    tripRef.current = trip;
  }, [trip]);

  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);

  useEffect(() => {
    userUidRef.current = userUid;
  }, [userUid]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  // Track Firebase auth state for scoped trip real-time sync
  useEffect(() => {
    if (!auth) return undefined;
    const unsub = onAuthStateChanged(auth, (user) => {
      const uid = user?.uid || null;
      setUserUid(uid);
      if (!uid) {
        setSyncStatus(isOnlineRef.current ? 'local' : 'offline');
      }
    });
    return () => unsub();
  }, []);

  const refreshQueueCount = useCallback(async () => {
    try {
      const queued = await getQueuedSyncItems();
      setPendingQueueCount(queued.length);
      return queued;
    } catch {
      return [] as SyncQueueItem[];
    }
  }, []);

  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current || !db || !userUidRef.current || !isOnlineRef.current) {
      return;
    }
    flushingRef.current = true;
    try {
      const queued = await getQueuedSyncItems();
      if (queued.length === 0) {
        setPendingQueueCount(0);
        return;
      }
      setSyncStatus('syncing');
      const uid = userUidRef.current;

      for (const item of queued) {
        const cleanPayload = stripUndefinedDeep({
          ...item.payload,
          ownerUid: uid,
          updatedAt: item.payload.updatedAt || new Date().toISOString(),
        });

        if (item.type === 'UPSERT_TRIP') {
          await setDoc(doc(db, 'users', uid, 'trips', item.tripId), {
            ...cleanPayload,
            isPublicReference: false,
          });
        } else if (item.type === 'PUBLISH_REFERENCE') {
          await setDoc(doc(db, 'shared_itineraries', item.tripId), {
            ...cleanPayload,
            ownerUid: uid,
            isPublicReference: true,
            updatedAt: new Date().toISOString(),
          });
        }
        await removeQueuedSyncItem(item.id);
      }

      const remaining = await refreshQueueCount();
      setSyncStatus(remaining.length > 0 ? 'queued' : 'synced');
    } catch {
      setSyncStatus(isOnlineRef.current ? 'queued' : 'offline');
    } finally {
      flushingRef.current = false;
    }
  }, [refreshQueueCount]);

  // Monitor browser online/offline transitions & auto-flush IndexedDB queue
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleOnline = () => {
      setIsOnline(true);
      isOnlineRef.current = true;
      void flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      setSyncStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void refreshQueueCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue, refreshQueueCount]);

  // Flush any queued items once user signs in while online
  useEffect(() => {
    if (userUid && isOnline) {
      void flushOfflineQueue();
    }
  }, [userUid, isOnline, flushOfflineQueue]);

  // Central commit pipeline: maps alerts + recalculates budget + persists localStorage + Firestore/IndexedDB
  const commitTrip = useCallback(
    (nextRaw: TripState) => {
      const alertsMappedStops = mapAlertsToStops(nextRaw.stops, alertsRef.current);
      const recalculatedBudget = recalculateBudget(
        alertsMappedStops,
        nextRaw.party,
        nextRaw.taxiSegments
      );
      const nowIso = new Date().toISOString();

      const committed: TripState = {
        ...nextRaw,
        ...(userUidRef.current ? { ownerUid: userUidRef.current } : {}),
        stops: alertsMappedStops,
        budget: recalculatedBudget,
        updatedAt: nowIso,
      };

      tripRef.current = committed;
      setTrip(committed);
      writeLocalTrip(committed);

      const uid = userUidRef.current;
      if (!uid || !db) {
        setSyncStatus(isOnlineRef.current ? 'local' : 'offline');
        return;
      }

      const enqueueCurrent = async () => {
        try {
          await enqueueSyncItem({
            id: `upsert_${committed.tripId}_${Date.now()}`,
            tripId: committed.tripId,
            type: 'UPSERT_TRIP',
            payload: committed,
            createdAt: nowIso,
          });
          await refreshQueueCount();
          setSyncStatus(isOnlineRef.current ? 'queued' : 'offline');
        } catch {
          setSyncStatus('offline');
        }
      };

      if (!isOnlineRef.current) {
        void enqueueCurrent();
        return;
      }

      setSyncStatus('syncing');
      const firestorePayload = stripUndefinedDeep({
        ...committed,
        ownerUid: uid,
        isPublicReference: false,
      });

      setDoc(doc(db, 'users', uid, 'trips', committed.tripId), firestorePayload)
        .then(() => {
          setSyncStatus('synced');
        })
        .catch(() => {
          void enqueueCurrent();
        });
    },
    [refreshQueueCount]
  );

  // Real-time stream 1 (ONLY): Live route alerts (`alerts`)
  useEffect(() => {
    if (!db) return undefined;
    const unsub = onSnapshot(
      collection(db, 'alerts'),
      (snap) => {
        const nextAlerts: LiveAlert[] = snap.docs.map((docSnap) =>
          normalizeLiveAlert(docSnap.id, docSnap.data() as Record<string, unknown>)
        );
        alertsRef.current = nextAlerts;
        setAlerts(nextAlerts);

        // Re-map active alerts onto current trip stops without rewriting unchanged Firestore doc
        const current = tripRef.current;
        if (current.stops.length > 0) {
          const remapped = mapAlertsToStops(current.stops, nextAlerts);
          const changed = remapped.some(
            (s, i) =>
              s.affectedAlertIds.join(',') !== (current.stops[i]?.affectedAlertIds || []).join(',')
          );
          if (changed) {
            const updated: TripState = { ...current, stops: remapped };
            tripRef.current = updated;
            setTrip(updated);
            writeLocalTrip(updated);
          }
        }
      },
      () => {
        // Keep current cached alerts gracefully on transient network/permission errors
      }
    );
    return () => unsub();
  }, []);

  // Real-time stream 2 (ONLY): Active trip (`users/{uid}/trips/{tripId}`) when signed in
  const activeTripId = trip.tripId;
  useEffect(() => {
    if (!db || !userUid || !activeTripId) return undefined;
    const ref = doc(db, 'users', userUid, 'trips', activeTripId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const incoming = sanitizeTripPayload(snap.data());
        if (!incoming) return;

        const local = tripRef.current;
        // Apply incoming snapshot only if it is newer than local state
        if (incoming.updatedAt.localeCompare(local.updatedAt) > 0) {
          const hydrated: TripState = {
            ...incoming,
            stops: mapAlertsToStops(incoming.stops, alertsRef.current),
            budget: recalculateBudget(incoming.stops, incoming.party, incoming.taxiSegments),
          };
          tripRef.current = hydrated;
          setTrip(hydrated);
          writeLocalTrip(hydrated);
        }
        setSyncStatus(isOnlineRef.current ? 'synced' : 'offline');
      },
      () => {
        // Keep localStorage copy safe if offline or rules reject momentarily
      }
    );
    return () => unsub();
  }, [userUid, activeTripId]);

  const addStopFromDirectory = useCallback(
    (item: DirectoryItem, day = 1): ItineraryStop => {
      const current = tripRef.current;
      const safeDay = Math.max(1, Math.floor(day));
      const sameDayCount = current.stops.filter((s) => s.day === safeDay).length;

      const newStop: ItineraryStop = {
        id: generateId('stop'),
        directoryId: item.id,
        name: item.name,
        category: item.category,
        route: item.route,
        coords: {
          lat: Number.isFinite(item.coords.lat) ? item.coords.lat : 4.4716,
          lng: Number.isFinite(item.coords.lng) ? item.coords.lng : 101.3767,
        },
        day: safeDay,
        order: sameDayCount,
        hasEntranceFee: Boolean(item.hasEntranceFee),
        ...(item.pricing ? { pricing: item.pricing } : {}),
        visited: false,
        stampAwarded: false,
        affectedAlertIds: [],
      };

      commitTrip({
        ...current,
        stops: [...current.stops, newStop],
      });
      return newStop;
    },
    [commitTrip]
  );

  const removeStop = useCallback(
    (stopId: string) => {
      const current = tripRef.current;
      const remainingStops = current.stops
        .filter((s) => s.id !== stopId)
        .map((s, idx) => ({ ...s, order: idx }));
      // Remove orphaned taxi segments referencing the deleted stop
      const remainingTaxi = current.taxiSegments.filter(
        (seg) => seg.fromStopId !== stopId && seg.toStopId !== stopId
      );
      commitTrip({
        ...current,
        stops: remainingStops,
        taxiSegments: remainingTaxi,
      });
    },
    [commitTrip]
  );

  const reorderStops = useCallback(
    (stops: ItineraryStop[]) => {
      const current = tripRef.current;
      const normalized = stops.map((s, idx) => ({ ...s, order: idx }));
      commitTrip({
        ...current,
        stops: normalized,
      });
    },
    [commitTrip]
  );

  const updateParty = useCallback(
    (party: PartyComposition) => {
      const current = tripRef.current;
      const safeParty: PartyComposition = {
        citizenship: party.citizenship === 'foreigner' ? 'foreigner' : 'mykad',
        adults: Math.max(0, Math.floor(Number(party.adults) || 0)),
        children: Math.max(0, Math.floor(Number(party.children) || 0)),
        seniors: Math.max(0, Math.floor(Number(party.seniors) || 0)),
      };
      commitTrip({
        ...current,
        party: safeParty,
      });
    },
    [commitTrip]
  );

  const updateTripTitle = useCallback(
    (title: string) => {
      const current = tripRef.current;
      commitTrip({
        ...current,
        title: title.trim() || 'My Cameron Highlands Trip',
      });
    },
    [commitTrip]
  );

  const upsertTaxiSegment = useCallback(
    (segment: Omit<TaxiSegment, 'id'> & { id?: string }): TaxiSegment => {
      const current = tripRef.current;
      const fullSegment: TaxiSegment = {
        id: segment.id?.trim() || generateId('taxi'),
        fromStopId: segment.fromStopId,
        toStopId: segment.toStopId,
        fromName: segment.fromName,
        toName: segment.toName,
        estimatedFareMyr: Math.max(0, Math.round(Number(segment.estimatedFareMyr || 0) * 100) / 100),
        distanceKm: Math.max(0, Math.round(Number(segment.distanceKm || 0) * 100) / 100),
      };

      const existingIdx = current.taxiSegments.findIndex(
        (seg) =>
          seg.id === fullSegment.id ||
          (seg.fromStopId === fullSegment.fromStopId && seg.toStopId === fullSegment.toStopId)
      );

      const nextSegments =
        existingIdx >= 0
          ? current.taxiSegments.map((seg, i) => (i === existingIdx ? fullSegment : seg))
          : [...current.taxiSegments, fullSegment];

      commitTrip({
        ...current,
        taxiSegments: nextSegments,
      });
      return fullSegment;
    },
    [commitTrip]
  );

  const removeTaxiSegment = useCallback(
    (segmentId: string) => {
      const current = tripRef.current;
      commitTrip({
        ...current,
        taxiSegments: current.taxiSegments.filter((seg) => seg.id !== segmentId),
      });
    },
    [commitTrip]
  );

  const recordCheckInOrArScan = useCallback(
    (
      directoryId: string,
      source: PassportStampSource,
      fallbackStopName?: string
    ): { stopUpdated: boolean; stampAwarded: boolean } => {
      const cleanId = directoryId.trim();
      if (!cleanId) return { stopUpdated: false, stampAwarded: false };

      const current = tripRef.current;
      const nowIso = new Date().toISOString();
      let stopUpdated = false;
      let matchedStopName = fallbackStopName?.trim() || cleanId;

      const updatedStops = current.stops.map((stop) => {
        if (stop.directoryId === cleanId || stop.id === cleanId) {
          stopUpdated = true;
          matchedStopName = stop.name;
          return {
            ...stop,
            visited: true,
            visitedAt: stop.visitedAt || nowIso,
            stampAwarded: true,
          };
        }
        return stop;
      });

      const alreadyStamped = current.stamps.some((st) => st.directoryId === cleanId);
      let nextStamps = current.stamps;
      let stampAwarded = false;

      if (!alreadyStamped) {
        nextStamps = [
          ...current.stamps,
          {
            id: generateId('stamp'),
            directoryId: cleanId,
            stopName: matchedStopName,
            source,
            awardedAt: nowIso,
          },
        ];
        stampAwarded = true;
      }

      if (stopUpdated || stampAwarded) {
        commitTrip({
          ...current,
          stops: updatedStops,
          stamps: nextStamps,
        });
      }

      return { stopUpdated, stampAwarded };
    },
    [commitTrip]
  );

  // Atomic single-write replacement preserving active tripId
  const replaceTrip = useCallback(
    (next: Partial<TripState>) => {
      const current = tripRef.current;
      const nextStops = Array.isArray(next.stops) ? next.stops : current.stops;
      const nextParty = next.party ? next.party : current.party;
      const nextTaxi = Array.isArray(next.taxiSegments) ? next.taxiSegments : current.taxiSegments;
      const nextStamps = Array.isArray(next.stamps) ? next.stamps : current.stamps;

      commitTrip({
        tripId: current.tripId,
        title: typeof next.title === 'string' && next.title.trim() ? next.title.trim() : current.title,
        isPublicReference: false,
        ...(userUidRef.current ? { ownerUid: userUidRef.current } : {}),
        party: nextParty,
        stops: nextStops,
        taxiSegments: nextTaxi,
        stamps: nextStamps,
        budget: recalculateBudget(nextStops, nextParty, nextTaxi),
        updatedAt: new Date().toISOString(),
      });
    },
    [commitTrip]
  );

  const publishReferenceSnapshot = useCallback(async (): Promise<{
    ok: boolean;
    queuedOffline: boolean;
    error?: string;
  }> => {
    const uid = userUidRef.current;
    if (!uid) {
      return {
        ok: false,
        queuedOffline: false,
        error: 'Please sign in to publish a shared reference itinerary.',
      };
    }

    const current = tripRef.current;
    const nowIso = new Date().toISOString();
    const publicSnapshot: TripState = stripUndefinedDeep({
      ...current,
      ownerUid: uid,
      isPublicReference: true,
      stops: mapAlertsToStops(current.stops, alertsRef.current),
      budget: recalculateBudget(current.stops, current.party, current.taxiSegments),
      updatedAt: nowIso,
    });

    const queuePublish = async () => {
      await enqueueSyncItem({
        id: `pub_${publicSnapshot.tripId}_${Date.now()}`,
        tripId: publicSnapshot.tripId,
        type: 'PUBLISH_REFERENCE',
        payload: publicSnapshot,
        createdAt: nowIso,
      });
      await refreshQueueCount();
      setSyncStatus(isOnlineRef.current ? 'queued' : 'offline');
    };

    if (!isOnlineRef.current || !db) {
      try {
        await queuePublish();
        return { ok: true, queuedOffline: true };
      } catch (err) {
        return {
          ok: false,
          queuedOffline: false,
          error: err instanceof Error ? err.message : 'Unable to queue snapshot offline.',
        };
      }
    }

    try {
      setSyncStatus('syncing');
      await setDoc(doc(db, 'shared_itineraries', publicSnapshot.tripId), publicSnapshot);
      setSyncStatus('synced');
      return { ok: true, queuedOffline: false };
    } catch (err) {
      try {
        await queuePublish();
        return { ok: true, queuedOffline: true };
      } catch {
        return {
          ok: false,
          queuedOffline: false,
          error: err instanceof Error ? err.message : 'Failed to publish shared itinerary.',
        };
      }
    }
  }, [refreshQueueCount]);

  const contextValue = useMemo<CamGoSyncContextValue>(
    () => ({
      trip,
      alerts,
      isOnline,
      syncStatus,
      pendingQueueCount,
      userUid,
      addStopFromDirectory,
      removeStop,
      reorderStops,
      updateParty,
      updateTripTitle,
      upsertTaxiSegment,
      removeTaxiSegment,
      recordCheckInOrArScan,
      replaceTrip,
      publishReferenceSnapshot,
    }),
    [
      trip,
      alerts,
      isOnline,
      syncStatus,
      pendingQueueCount,
      userUid,
      addStopFromDirectory,
      removeStop,
      reorderStops,
      updateParty,
      updateTripTitle,
      upsertTaxiSegment,
      removeTaxiSegment,
      recordCheckInOrArScan,
      replaceTrip,
      publishReferenceSnapshot,
    ]
  );

  return (
    <CamGoSyncContext.Provider value={contextValue}>
      {children}
    </CamGoSyncContext.Provider>
  );
};

export function useCamGoSync(): CamGoSyncContextValue {
  const ctx = useContext(CamGoSyncContext);
  if (!ctx) {
    throw new Error('useCamGoSync must be used inside <CamGoSyncProvider>.');
  }
  return ctx;
}
