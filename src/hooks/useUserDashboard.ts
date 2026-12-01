import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { AppThemeMode, applyThemeMode, getStoredThemeMode } from '../utils/themeMode';

export type DashboardWidgetId =
  | 'highwayWatch'
  | 'goOutAdvisor'
  | 'itinerary'
  | 'passport'
  | 'packing';

export type CorridorId = 'FT59' | 'FT185' | 'FT102';
export type HighlandZone =
  | 'Ringlet'
  | 'Tanah Rata'
  | 'Brinchang'
  | 'Kea Farm'
  | 'Tringkap / Kampung Raja';

export interface ItineraryChecklistItem {
  id: string;
  name: string;
  zone: HighlandZone;
  day: 1 | 2 | 3;
  completed: boolean;
}

export interface PassportStampItem {
  id: string;
  title: string;
  zone: HighlandZone;
  category: string;
  collectedAt: number | null;
}

export interface UserDashboardState {
  widgetOrder: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  pinnedCorridors: CorridorId[];
  itinerary: ItineraryChecklistItem[];
  passportStamps: PassportStampItem[];
  packingChecked: Record<string, boolean>;
  customPackingItems: string[];
  planningHike?: boolean;
  themeMode?: AppThemeMode;
  updatedAt: number;
}

export const DEFAULT_WIDGET_ORDER: DashboardWidgetId[] = [
  'highwayWatch',
  'goOutAdvisor',
  'itinerary',
  'passport',
  'packing',
];

export const DEFAULT_PINNED_CORRIDORS: CorridorId[] = ['FT59', 'FT185', 'FT102'];

export const HIGHLAND_ZONE_SOUTH_TO_NORTH: HighlandZone[] = [
  'Ringlet',
  'Tanah Rata',
  'Brinchang',
  'Kea Farm',
  'Tringkap / Kampung Raja',
];

export const DEFAULT_PASSPORT_STAMPS: PassportStampItem[] = [
  // Ringlet / Habu / Bertam Valley
  { id: 'cameron-valley-1', title: 'Cameron Valley Tea House 1', zone: 'Ringlet', category: 'Tea Valley', collectedAt: null },
  { id: 'cameron-valley-2', title: 'Cameron Valley Tea House 2 & Waterfall', zone: 'Ringlet', category: 'Tea & Waterfall', collectedAt: null },
  { id: 'sultan-abu-bakar-dam', title: 'Lakehouse & Sultan Abu Bakar Dam', zone: 'Ringlet', category: 'Scenic Landmark', collectedAt: null },
  { id: 'bertam-valley-berry', title: 'Bertam Valley Berry & Agro Farm', zone: 'Ringlet', category: 'Agro Farm', collectedAt: null },

  // Tanah Rata
  { id: 'bharat-tea', title: 'Cameron Bharat Tea', zone: 'Tanah Rata', category: 'Tea Valley', collectedAt: null },
  { id: 'robinson-falls', title: 'Robinson Falls', zone: 'Tanah Rata', category: 'Waterfall Trail', collectedAt: null },
  { id: 'parit-waterfall', title: 'Parit Waterfall & Trail 4', zone: 'Tanah Rata', category: 'Forest Waterfall', collectedAt: null },
  { id: 'mardi-agro', title: 'Taman Agroteknologi MARDI', zone: 'Tanah Rata', category: 'Agro Park', collectedAt: null },
  { id: 'gunung-jasar', title: 'Gunung Jasar', zone: 'Tanah Rata', category: 'Ridge Trail', collectedAt: null },
  { id: 'gunung-berembun', title: 'Gunung Berembun', zone: 'Tanah Rata', category: 'Summit Hike', collectedAt: null },
  { id: 'cameron-golf-club', title: 'Cameron Highlands Golf Club', zone: 'Tanah Rata', category: 'Heritage Greens', collectedAt: null },

  // Brinchang
  { id: 'boh-sungei-palas', title: 'BOH Sungei Palas Tea Centre', zone: 'Brinchang', category: 'Tea Estate', collectedAt: null },
  { id: 'brinchang-night-market', title: 'Brinchang Night Market (Golden Hills)', zone: 'Brinchang', category: 'Night Bazaar', collectedAt: null },
  { id: 'time-tunnel', title: 'Time Tunnel Museum', zone: 'Brinchang', category: 'Heritage Museum', collectedAt: null },
  { id: 'cactus-valley', title: 'Cactus Valley Brinchang', zone: 'Brinchang', category: 'Botanical Park', collectedAt: null },
  { id: 'big-red-strawberry', title: 'Big Red Strawberry Farm', zone: 'Brinchang', category: 'Agro Farm', collectedAt: null },
  { id: 'sam-poh-temple', title: 'Sam Poh Temple Brinchang', zone: 'Brinchang', category: 'Cultural Temple', collectedAt: null },
  { id: 'gunung-brinchang', title: 'Gunung Brinchang Summit & Tower', zone: 'Brinchang', category: 'Highland Peak', collectedAt: null },

  // Kea Farm
  { id: 'mossy-forest', title: 'Mossy Forest Boardwalk', zone: 'Kea Farm', category: 'Cloud Forest', collectedAt: null },
  { id: 'gunung-irau', title: 'Gunung Irau', zone: 'Kea Farm', category: 'Summit Hike', collectedAt: null },
  { id: 'cameron-flora-park', title: 'Cameron Flora Park', zone: 'Kea Farm', category: 'Floral Sanctuary', collectedAt: null },
  { id: 'sheep-sanctuary', title: 'The Sheep Sanctuary Kea Farm', zone: 'Kea Farm', category: 'Animal Farm', collectedAt: null },
  { id: 'kea-farm', title: 'Kea Farm Market & Agro Bazaar', zone: 'Kea Farm', category: 'Market & Farms', collectedAt: null },
  { id: 'butterfly-garden', title: 'Butterfly Garden & Insectarium', zone: 'Kea Farm', category: 'Wildlife Park', collectedAt: null },
  { id: 'ee-feng-gu', title: 'Ee Feng Gu Honey Bee Farm', zone: 'Kea Farm', category: 'Apiary Farm', collectedAt: null },
  { id: 'rajus-hill', title: "Raju's Hill Strawberry Farm", zone: 'Kea Farm', category: 'Strawberry Farm', collectedAt: null },

  // Tringkap / Kampung Raja
  { id: 'lavender-garden', title: 'Cameron Lavender Garden', zone: 'Tringkap / Kampung Raja', category: 'Floral Park', collectedAt: null },
  { id: 'rose-valley', title: 'Rose Valley Tringkap', zone: 'Tringkap / Kampung Raja', category: 'Floral Garden', collectedAt: null },
  { id: 'ch-rose-centre', title: 'Cameron Highlands Rose Centre', zone: 'Tringkap / Kampung Raja', category: 'Floral Hill', collectedAt: null },
  { id: 'blue-valley-farms', title: 'Blue Valley Highland Farms', zone: 'Tringkap / Kampung Raja', category: 'Highland Valley', collectedAt: null },
];

export const DEFAULT_ITINERARY_STOPS: ItineraryChecklistItem[] = [
  { id: 'init-1', name: 'Cameron Bharat Tea Valley', zone: 'Tanah Rata', day: 1, completed: false },
  { id: 'init-2', name: 'Brinchang Night Market (Golden Hills)', zone: 'Brinchang', day: 1, completed: false },
  { id: 'init-3', name: 'BOH Sungei Palas Tea Centre', zone: 'Brinchang', day: 2, completed: false },
  { id: 'init-4', name: 'Mossy Forest Boardwalk', zone: 'Kea Farm', day: 2, completed: false },
  { id: 'init-5', name: 'Lavender Garden', zone: 'Tringkap / Kampung Raja', day: 3, completed: false },
];

export function createDefaultDashboardState(themeMode?: AppThemeMode): UserDashboardState {
  return {
    widgetOrder: [...DEFAULT_WIDGET_ORDER],
    hiddenWidgets: [],
    pinnedCorridors: [...DEFAULT_PINNED_CORRIDORS],
    itinerary: DEFAULT_ITINERARY_STOPS.map((item) => ({ ...item })),
    passportStamps: DEFAULT_PASSPORT_STAMPS.map((stamp) => ({ ...stamp })),
    packingChecked: {},
    customPackingItems: [],
    planningHike: false,
    themeMode: themeMode || getStoredThemeMode(),
    updatedAt: 0,
  };
}

function getStorageKey(uid?: string | null): string {
  const clean = (uid || '').trim();
  return `camgo_dashboard_v1_${clean || 'guest'}`;
}

function isValidZone(z: unknown): z is HighlandZone {
  return HIGHLAND_ZONE_SOUTH_TO_NORTH.includes(z as HighlandZone);
}

function sanitizeString(v: unknown, maxLen: number): string {
  const str = String(v ?? '').trim();
  if (!str || str.startsWith('data:image/')) return '';
  return str.slice(0, maxLen);
}

export function normalizeDashboardState(raw: unknown): UserDashboardState {
  const fallback = createDefaultDashboardState();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const validWidgetSet = new Set<DashboardWidgetId>(DEFAULT_WIDGET_ORDER);
  const rawOrder = Array.isArray(obj.widgetOrder) ? obj.widgetOrder : [];
  const dedupedOrder: DashboardWidgetId[] = [];
  for (const w of rawOrder) {
    if (typeof w === 'string' && validWidgetSet.has(w as DashboardWidgetId) && !dedupedOrder.includes(w as DashboardWidgetId)) {
      dedupedOrder.push(w as DashboardWidgetId);
    }
  }
  for (const w of DEFAULT_WIDGET_ORDER) {
    if (!dedupedOrder.includes(w)) dedupedOrder.push(w);
  }

  const rawHidden = Array.isArray(obj.hiddenWidgets) ? obj.hiddenWidgets : [];
  const hiddenWidgets = rawHidden.filter(
    (w): w is DashboardWidgetId => typeof w === 'string' && validWidgetSet.has(w as DashboardWidgetId)
  );

  const validCorridors = new Set<CorridorId>(['FT59', 'FT185', 'FT102']);
  const rawCorridors = Array.isArray(obj.pinnedCorridors) ? obj.pinnedCorridors : DEFAULT_PINNED_CORRIDORS;
  const pinnedCorridors: CorridorId[] = [];
  for (const c of rawCorridors) {
    if (typeof c === 'string' && validCorridors.has(c as CorridorId) && !pinnedCorridors.includes(c as CorridorId)) {
      pinnedCorridors.push(c as CorridorId);
    }
  }

  const rawItinerary = Array.isArray(obj.itinerary) ? obj.itinerary : fallback.itinerary;
  const itinerary: ItineraryChecklistItem[] = rawItinerary
    .slice(0, 30)
    .map((item: any, idx: number) => {
      const name = sanitizeString(item?.name, 80);
      if (!name) return null;
      const dayNum = item?.day === 2 ? 2 : item?.day === 3 ? 3 : 1;
      const zone: HighlandZone = isValidZone(item?.zone) ? item.zone : 'Tanah Rata';
      return {
        id: sanitizeString(item?.id, 36) || `stop-${idx}-${Date.now()}`,
        name,
        zone,
        day: dayNum as 1 | 2 | 3,
        completed: Boolean(item?.completed),
      };
    })
    .filter((x): x is ItineraryChecklistItem => Boolean(x));

  const remoteStampMap = new Map<string, number | null>();
  if (Array.isArray(obj.passportStamps)) {
    for (const s of obj.passportStamps as any[]) {
      if (typeof s?.id === 'string') {
        remoteStampMap.set(
          s.id,
          typeof s.collectedAt === 'number' && Number.isFinite(s.collectedAt) ? s.collectedAt : null
        );
      }
    }
  }
  if (obj.passportCollected && typeof obj.passportCollected === 'object') {
    for (const [id, ts] of Object.entries(obj.passportCollected as Record<string, unknown>)) {
      if (typeof ts === 'number' && Number.isFinite(ts)) {
        remoteStampMap.set(id, ts);
      }
    }
  }
  const passportStamps: PassportStampItem[] = DEFAULT_PASSPORT_STAMPS.map((base) => ({
    ...base,
    collectedAt: remoteStampMap.has(base.id) ? remoteStampMap.get(base.id)! : null,
  }));

  const packingChecked: Record<string, boolean> = {};
  if (obj.packingChecked && typeof obj.packingChecked === 'object') {
    for (const [k, v] of Object.entries(obj.packingChecked as Record<string, unknown>).slice(0, 40)) {
      const key = sanitizeString(k, 48);
      if (key && typeof v === 'boolean') {
        packingChecked[key] = v;
      }
    }
  }

  const customPackingItems = (Array.isArray(obj.customPackingItems) ? obj.customPackingItems : [])
    .map((x) => sanitizeString(x, 50))
    .filter(Boolean)
    .slice(0, 20);

  const themeMode: AppThemeMode = obj.themeMode === 'night' ? 'night' : obj.themeMode === 'dark' ? 'dark' : getStoredThemeMode();
  const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;

  return {
    widgetOrder: dedupedOrder,
    hiddenWidgets: Array.from(new Set(hiddenWidgets)),
    pinnedCorridors,
    itinerary,
    passportStamps,
    packingChecked,
    customPackingItems,
    planningHike: Boolean(obj.planningHike),
    themeMode,
    updatedAt,
  };
}

/**
 * Compacts payload so users/{uid}.preferences strictly stays well under 3 KB on Spark free tier.
 */
export function compactForFirestore(state: UserDashboardState): Record<string, unknown> {
  const clean = normalizeDashboardState(state);
  const passportCollected: Record<string, number> = {};
  for (const s of clean.passportStamps) {
    if (typeof s.collectedAt === 'number' && Number.isFinite(s.collectedAt)) {
      passportCollected[s.id] = s.collectedAt;
    }
  }

  let candidate: Record<string, unknown> = {
    widgetOrder: clean.widgetOrder,
    hiddenWidgets: clean.hiddenWidgets,
    pinnedCorridors: clean.pinnedCorridors,
    itinerary: clean.itinerary,
    passportStamps: [],
    passportCollected,
    packingChecked: clean.packingChecked,
    customPackingItems: clean.customPackingItems,
    planningHike: Boolean(clean.planningHike),
    themeMode: clean.themeMode,
    updatedAt: clean.updatedAt,
  };

  if (JSON.stringify({ preferences: candidate }).length > 2900) {
    candidate = {
      ...candidate,
      itinerary: clean.itinerary.slice(0, 14),
      customPackingItems: clean.customPackingItems.slice(0, 8),
    };
  }
  return candidate;
}

function hydrateFromLocalStorage(uid?: string | null): UserDashboardState {
  if (typeof window === 'undefined') return createDefaultDashboardState();
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    if (raw) {
      return normalizeDashboardState(JSON.parse(raw));
    }
    // If logged-in user has no profile key yet, seed from guest cache if present
    if (uid) {
      const guestRaw = localStorage.getItem(getStorageKey('guest'));
      if (guestRaw) {
        return normalizeDashboardState(JSON.parse(guestRaw));
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultDashboardState();
}

function persistToLocalStorage(uid: string | null | undefined, state: UserDashboardState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(uid), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export type DashboardSyncStatus = 'guest' | 'local' | 'syncing' | 'synced' | 'offline_queued';

export function useUserDashboard(uid?: string | null) {
  const [state, setState] = useState<UserDashboardState>(() => hydrateFromLocalStorage(uid));
  const [syncStatus, setSyncStatus] = useState<DashboardSyncStatus>(() =>
    uid && auth?.currentUser?.uid === uid ? 'synced' : 'guest'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const debounceTimerRef = useRef<number | null>(null);
  const latestStateRef = useRef<UserDashboardState>(state);
  const fetchedUidRef = useRef<string | null>(null);

  latestStateRef.current = state;

  const isFirebaseAuthenticated = Boolean(uid && auth?.currentUser && auth.currentUser.uid === uid);

  // Sync DOM theme whenever themeMode changes
  useEffect(() => {
    if (state.themeMode) {
      applyThemeMode(state.themeMode);
    }
  }, [state.themeMode]);

  // Immediate offline hydrate whenever uid changes (0 Firestore reads)
  useEffect(() => {
    const local = hydrateFromLocalStorage(uid);
    setState(local);
    latestStateRef.current = local;
    if (!uid || !auth?.currentUser || auth.currentUser.uid !== uid) {
      setSyncStatus('guest');
    }
  }, [uid]);

  // Login Sync: Exactly 1 Firestore read on Firebase Auth login
  useEffect(() => {
    if (!uid || !db || !auth?.currentUser || auth.currentUser.uid !== uid) return;
    if (fetchedUidRef.current === uid) return;
    fetchedUidRef.current = uid;

    let cancelled = false;
    setSyncStatus('syncing');

    getDoc(doc(db, 'users', uid))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data();
          if (data?.preferences && typeof data.preferences === 'object') {
            const remote = normalizeDashboardState(data.preferences);
            const currentLocal = hydrateFromLocalStorage(uid);
            if ((remote.updatedAt || 0) > (currentLocal.updatedAt || 0)) {
              setState(remote);
              latestStateRef.current = remote;
              persistToLocalStorage(uid, remote);
              if (remote.themeMode) applyThemeMode(remote.themeMode);
            }
          }
        }
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('[useUserDashboard] Login sync read skipped (offline/rules):', err?.message || err);
        setSyncStatus('offline_queued');
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  const writePreferencesToFirestore = useCallback(
    async (targetState: UserDashboardState): Promise<boolean> => {
      if (!uid || !db || !auth?.currentUser || auth.currentUser.uid !== uid) {
        setSyncStatus('guest');
        return false;
      }
      const compacted = compactForFirestore(targetState);
      setSyncStatus('syncing');
      try {
        await setDoc(doc(db, 'users', uid), { preferences: compacted }, { merge: true });
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
        return true;
      } catch (err: any) {
        console.warn('[useUserDashboard] Firestore write queued locally:', err?.message || err);
        setSyncStatus('offline_queued');
        return false;
      }
    },
    [uid]
  );

  // Clean up pending debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Debounced mutation helper (2.5s delay -> single Firestore write)
  const updateInteractiveState = useCallback(
    (updater: (prev: UserDashboardState) => UserDashboardState) => {
      setState((prev) => {
        const next: UserDashboardState = {
          ...updater(prev),
          updatedAt: Date.now(),
        };
        latestStateRef.current = next;
        persistToLocalStorage(uid, next);

        if (debounceTimerRef.current) {
          window.clearTimeout(debounceTimerRef.current);
        }

        if (uid && auth?.currentUser && auth.currentUser.uid === uid) {
          setSyncStatus('local');
          debounceTimerRef.current = window.setTimeout(() => {
            void writePreferencesToFirestore(latestStateRef.current);
          }, 2500);
        } else {
          setSyncStatus('guest');
        }

        return next;
      });
    },
    [uid, writePreferencesToFirestore]
  );

  // Explicit layout save (1 immediate Firestore write)
  const saveLayoutNow = useCallback(
    async (layoutPatch: {
      widgetOrder: DashboardWidgetId[];
      hiddenWidgets: DashboardWidgetId[];
      pinnedCorridors: CorridorId[];
    }) => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const next: UserDashboardState = {
        ...latestStateRef.current,
        widgetOrder: [...layoutPatch.widgetOrder],
        hiddenWidgets: [...layoutPatch.hiddenWidgets],
        pinnedCorridors: [...layoutPatch.pinnedCorridors],
        updatedAt: Date.now(),
      };
      setState(next);
      latestStateRef.current = next;
      persistToLocalStorage(uid, next);
      await writePreferencesToFirestore(next);
    },
    [uid, writePreferencesToFirestore]
  );

  // Reset layout to default
  const resetDefaultLayout = useCallback(async () => {
    await saveLayoutNow({
      widgetOrder: [...DEFAULT_WIDGET_ORDER],
      hiddenWidgets: [],
      pinnedCorridors: [...DEFAULT_PINNED_CORRIDORS],
    });
  }, [saveLayoutNow]);

  // Interactive actions
  const setThemeMode = useCallback(
    (mode: AppThemeMode) => {
      applyThemeMode(mode);
      updateInteractiveState((prev) => ({
        ...prev,
        themeMode: mode,
      }));
    },
    [updateInteractiveState]
  );

  const addItineraryStop = useCallback(
    (name: string, zone: HighlandZone, day: 1 | 2 | 3) => {
      const cleanName = sanitizeString(name, 80);
      if (!cleanName) return;
      updateInteractiveState((prev) => ({
        ...prev,
        itinerary: [
          ...prev.itinerary.slice(0, 29),
          {
            id: `stop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            name: cleanName,
            zone,
            day,
            completed: false,
          },
        ],
      }));
    },
    [updateInteractiveState]
  );

  const toggleItineraryStop = useCallback(
    (id: string) => {
      updateInteractiveState((prev) => ({
        ...prev,
        itinerary: prev.itinerary.map((item) =>
          item.id === id ? { ...item, completed: !item.completed } : item
        ),
      }));
    },
    [updateInteractiveState]
  );

  const removeItineraryStop = useCallback(
    (id: string) => {
      updateInteractiveState((prev) => ({
        ...prev,
        itinerary: prev.itinerary.filter((item) => item.id !== id),
      }));
    },
    [updateInteractiveState]
  );

  const smartSortItinerarySouthToNorth = useCallback(() => {
    updateInteractiveState((prev) => {
      const zoneRank = (z: HighlandZone) => {
        const idx = HIGHLAND_ZONE_SOUTH_TO_NORTH.indexOf(z);
        return idx === -1 ? 99 : idx;
      };
      const sorted = [...prev.itinerary].sort((a, b) => {
        if (a.day !== b.day) return a.day - b.day;
        return zoneRank(a.zone) - zoneRank(b.zone);
      });
      return {
        ...prev,
        itinerary: sorted,
      };
    });
  }, [updateInteractiveState]);

  const togglePassportStamp = useCallback(
    (stampId: string) => {
      updateInteractiveState((prev) => ({
        ...prev,
        passportStamps: prev.passportStamps.map((s) =>
          s.id === stampId
            ? { ...s, collectedAt: s.collectedAt ? null : Date.now() }
            : s
        ),
      }));
    },
    [updateInteractiveState]
  );

  const togglePackingItem = useCallback(
    (key: string) => {
      updateInteractiveState((prev) => ({
        ...prev,
        packingChecked: {
          ...prev.packingChecked,
          [key]: !prev.packingChecked[key],
        },
      }));
    },
    [updateInteractiveState]
  );

  const addCustomPackingItem = useCallback(
    (label: string) => {
      const clean = sanitizeString(label, 50);
      if (!clean) return;
      updateInteractiveState((prev) => {
        if (prev.customPackingItems.includes(clean)) return prev;
        return {
          ...prev,
          customPackingItems: [...prev.customPackingItems.slice(0, 19), clean],
        };
      });
    },
    [updateInteractiveState]
  );

  const removeCustomPackingItem = useCallback(
    (label: string) => {
      updateInteractiveState((prev) => {
        const nextChecked = { ...prev.packingChecked };
        delete nextChecked[`custom:${label}`];
        return {
          ...prev,
          customPackingItems: prev.customPackingItems.filter((item) => item !== label),
          packingChecked: nextChecked,
        };
      });
    },
    [updateInteractiveState]
  );

  const togglePlanningHike = useCallback(() => {
    updateInteractiveState((prev) => ({
      ...prev,
      planningHike: !prev.planningHike,
    }));
  }, [updateInteractiveState]);

  return {
    state,
    isGuest: !isFirebaseAuthenticated,
    syncStatus,
    lastSyncedAt,
    saveLayoutNow,
    resetDefaultLayout,
    setThemeMode,
    addItineraryStop,
    toggleItineraryStop,
    removeItineraryStop,
    smartSortItinerarySouthToNorth,
    togglePassportStamp,
    togglePackingItem,
    addCustomPackingItem,
    removeCustomPackingItem,
    togglePlanningHike,
  };
}
