/**
 * Shared client-side IndexedDB storage for CamGo Highland Trails upgrades:
 * - Static offline trail junction waypoint cards
 * - Paired buddy records (Lead / Sweep / Solo QR sync)
 * - Offline-queued trail condition pins (`syncStatus: 'pending' | 'synced'`)
 * - Per-session pre-hike forestry permit & gear checklists
 *
 * Uses a dedicated database name so existing telemetry DB versions remain untouched.
 */

import { openDB, IDBPDatabase } from 'idb';

export const TRAIL_EXTRAS_DB_NAME = 'camgo_highland_trails_extras_v1';
export const TRAIL_EXTRAS_DB_VERSION = 1;

export const STORE_JUNCTIONS = 'trail_junctions';
export const STORE_BUDDIES = 'paired_buddies';
export const STORE_CONDITION_PINS = 'trail_condition_pins';
export const STORE_CHECKLISTS = 'pre_hike_checklists';

export const CHECKLIST_STORAGE_PREFIX = 'camgo_prehike_checklist_';
export const BUDDIES_STORAGE_KEY = 'camgo_paired_buddies_v1';
export const CONDITION_PINS_STORAGE_KEY = 'camgo_trail_condition_pins_v1';

export type JunctionDirection = 'left' | 'right' | 'straight';

export interface TrailJunctionCard {
  id: string;
  trailId: string;
  trailLabel: string;
  titleEn: string;
  titleBm: string;
  direction: JunctionDirection;
  directionLabelEn: string;
  directionLabelBm: string;
  landmarkEn: string;
  landmarkBm: string;
  lat: number;
  lng: number;
  elevationM?: number;
}

export type BuddyRole = 'Lead' | 'Sweep' | 'Solo';

export interface PairedBuddyRecord {
  sessionId: string;
  displayName: string;
  role: BuddyRole;
  trailId?: string;
  pairedAt: string;
  lastKnownLat?: number | null;
  lastKnownLng?: number | null;
  lastKnownAt?: string | null;
  relayStatus?: 'local' | 'relayed';
}

export type ConditionPinType =
  | 'fallen_tree'
  | 'wasp_nest'
  | 'flash_flood_mudslide'
  | 'trail_blocked';

export interface TrailConditionPinRecord {
  id: string;
  type: ConditionPinType;
  labelEn: string;
  labelBm: string;
  trailId: string;
  trailName: string;
  sessionId?: string | null;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  timestamp: string;
  syncStatus: 'pending' | 'synced';
}

export type FootwearType = 'Trail Runners' | 'Hiking Boots' | 'Casual';

export interface PreHikeChecklistData {
  sessionKey: string;
  permitRef: string;
  footwear: FootwearType;
  waterLiters: number;
  hasHeadlamp: boolean;
  batteryPct: number | null;
  powerBankMah: number | null;
  savedAt: string;
  skipped?: boolean;
}

let extrasDbPromise: Promise<IDBPDatabase> | null = null;

export function getTrailExtrasDb(): Promise<IDBPDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!extrasDbPromise) {
    extrasDbPromise = openDB(TRAIL_EXTRAS_DB_NAME, TRAIL_EXTRAS_DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_JUNCTIONS)) {
          const j = db.createObjectStore(STORE_JUNCTIONS, { keyPath: 'id' });
          j.createIndex('trailId', 'trailId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_BUDDIES)) {
          db.createObjectStore(STORE_BUDDIES, { keyPath: 'sessionId' });
        }
        if (!db.objectStoreNames.contains(STORE_CONDITION_PINS)) {
          const p = db.createObjectStore(STORE_CONDITION_PINS, { keyPath: 'id' });
          p.createIndex('syncStatus', 'syncStatus', { unique: false });
          p.createIndex('trailId', 'trailId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CHECKLISTS)) {
          db.createObjectStore(STORE_CHECKLISTS, { keyPath: 'sessionKey' });
        }
      },
    });
  }
  return extrasDbPromise;
}

// --- Junctions ---
export async function seedJunctionCardsIfEmpty(
  cards: TrailJunctionCard[]
): Promise<TrailJunctionCard[]> {
  try {
    const idb = await getTrailExtrasDb();
    const existing = (await idb.getAll(STORE_JUNCTIONS)) as TrailJunctionCard[];
    if (existing.length >= cards.length) {
      return existing;
    }
    const tx = idb.transaction(STORE_JUNCTIONS, 'readwrite');
    for (const card of cards) {
      await tx.store.put(card);
    }
    await tx.done;
    return (await idb.getAll(STORE_JUNCTIONS)) as TrailJunctionCard[];
  } catch {
    return cards;
  }
}

export async function getAllJunctionCards(): Promise<TrailJunctionCard[]> {
  try {
    const idb = await getTrailExtrasDb();
    return (await idb.getAll(STORE_JUNCTIONS)) as TrailJunctionCard[];
  } catch {
    return [];
  }
}

// --- Paired Buddies ---
export function loadPairedBuddiesLocal(): PairedBuddyRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BUDDIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PairedBuddyRecord[]) : [];
  } catch {
    return [];
  }
}

export async function getPairedBuddies(): Promise<PairedBuddyRecord[]> {
  const local = loadPairedBuddiesLocal();
  try {
    const idb = await getTrailExtrasDb();
    const rows = (await idb.getAll(STORE_BUDDIES)) as PairedBuddyRecord[];
    if (!rows.length) return local;
    const map = new Map<string, PairedBuddyRecord>();
    for (const item of [...local, ...rows]) {
      if (item?.sessionId) map.set(item.sessionId, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => Date.parse(b.pairedAt || '') - Date.parse(a.pairedAt || '')
    );
  } catch {
    return local;
  }
}

export async function savePairedBuddy(
  record: PairedBuddyRecord
): Promise<PairedBuddyRecord[]> {
  const existing = await getPairedBuddies();
  const map = new Map<string, PairedBuddyRecord>();
  for (const b of existing) map.set(b.sessionId, b);
  map.set(record.sessionId, record);
  const next = Array.from(map.values());
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BUDDIES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  try {
    const idb = await getTrailExtrasDb();
    await idb.put(STORE_BUDDIES, record);
  } catch {
    // Ignore IDB errors
  }
  return next;
}

export async function removePairedBuddy(sessionId: string): Promise<PairedBuddyRecord[]> {
  const existing = await getPairedBuddies();
  const next = existing.filter((b) => b.sessionId !== sessionId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BUDDIES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  try {
    const idb = await getTrailExtrasDb();
    await idb.delete(STORE_BUDDIES, sessionId);
  } catch {
    // Ignore IDB errors
  }
  return next;
}

// --- Trail Condition Pins ---
export function loadConditionPinsLocal(): TrailConditionPinRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CONDITION_PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TrailConditionPinRecord[]) : [];
  } catch {
    return [];
  }
}

export async function getAllConditionPins(): Promise<TrailConditionPinRecord[]> {
  const local = loadConditionPinsLocal();
  try {
    const idb = await getTrailExtrasDb();
    const rows = (await idb.getAll(STORE_CONDITION_PINS)) as TrailConditionPinRecord[];
    const map = new Map<string, TrailConditionPinRecord>();
    for (const p of [...local, ...rows]) {
      if (!p?.id) continue;
      const prev = map.get(p.id);
      if (!prev || (prev.syncStatus === 'pending' && p.syncStatus === 'synced')) {
        map.set(p.id, p);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)
    );
  } catch {
    return local;
  }
}

export async function saveConditionPin(
  pin: TrailConditionPinRecord
): Promise<TrailConditionPinRecord[]> {
  const existing = await getAllConditionPins();
  const next = [pin, ...existing.filter((p) => p.id !== pin.id)].slice(0, 100);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONDITION_PINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  try {
    const idb = await getTrailExtrasDb();
    await idb.put(STORE_CONDITION_PINS, pin);
  } catch {
    // Ignore IDB errors
  }
  return next;
}

export async function markConditionPinsSynced(pinIds: string[]): Promise<void> {
  if (!pinIds.length) return;
  const idSet = new Set(pinIds);
  const existing = await getAllConditionPins();
  const next = existing.map((p) =>
    idSet.has(p.id) ? { ...p, syncStatus: 'synced' as const } : p
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONDITION_PINS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  try {
    const idb = await getTrailExtrasDb();
    const tx = idb.transaction(STORE_CONDITION_PINS, 'readwrite');
    for (const pin of next) {
      if (idSet.has(pin.id)) {
        await tx.store.put(pin);
      }
    }
    await tx.done;
  } catch {
    // Ignore IDB errors
  }
}

// --- Pre-Hike Checklists ---
export function formatChecklistSummary(
  checklist: PreHikeChecklistData | null | undefined,
  lang: 'en' | 'ms'
): string {
  if (!checklist || checklist.skipped) return '';
  const permit = checklist.permitRef.trim() || (lang === 'ms' ? 'Tiada' : 'None');
  const headlamp = checklist.hasHeadlamp
    ? lang === 'ms'
      ? 'Ya'
      : 'Yes'
    : lang === 'ms'
    ? 'Tidak'
    : 'No';
  const bat =
    typeof checklist.batteryPct === 'number' && Number.isFinite(checklist.batteryPct)
      ? `${Math.round(checklist.batteryPct)}%`
      : 'N/A';
  const pb =
    typeof checklist.powerBankMah === 'number' && checklist.powerBankMah > 0
      ? `${Math.round(checklist.powerBankMah)}mAh`
      : lang === 'ms'
      ? 'Tiada'
      : 'None';
  const footwearMap: Record<FootwearType, string> = {
    'Trail Runners': lang === 'ms' ? 'Kasut Lari Denai' : 'Trail Runners',
    'Hiking Boots': lang === 'ms' ? 'But Mendaki' : 'Hiking Boots',
    Casual: lang === 'ms' ? 'Kasut Kasual' : 'Casual',
  };

  if (lang === 'ms') {
    return `PERMIT: ${permit} | KASUT: ${footwearMap[checklist.footwear]} | AIR: ${checklist.waterLiters}L | LAMPU KEPALA: ${headlamp} | BATERI MULA: ${bat} | POWERBANK: ${pb}`;
  }
  return `PERMIT: ${permit} | FOOTWEAR: ${footwearMap[checklist.footwear]} | WATER: ${checklist.waterLiters}L | HEADLAMP: ${headlamp} | START BAT: ${bat} | POWERBANK: ${pb}`;
}

export async function savePreHikeChecklist(
  data: PreHikeChecklistData
): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        `${CHECKLIST_STORAGE_PREFIX}${data.sessionKey}`,
        JSON.stringify(data)
      );
      window.localStorage.setItem(
        `${CHECKLIST_STORAGE_PREFIX}latest`,
        JSON.stringify(data)
      );
    } catch {
      // Ignore quota errors
    }
  }
  try {
    const idb = await getTrailExtrasDb();
    await idb.put(STORE_CHECKLISTS, data);
  } catch {
    // Ignore IDB errors
  }
}

export function loadPreHikeChecklistLocal(
  sessionKey?: string | null
): PreHikeChecklistData | null {
  if (typeof window === 'undefined') return null;
  const keys = sessionKey
    ? [`${CHECKLIST_STORAGE_PREFIX}${sessionKey}`, `${CHECKLIST_STORAGE_PREFIX}latest`]
    : [`${CHECKLIST_STORAGE_PREFIX}latest`];
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        return JSON.parse(raw) as PreHikeChecklistData;
      }
    } catch {
      // Continue to fallback key
    }
  }
  return null;
}
