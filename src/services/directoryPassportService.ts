import { openDB, IDBPDatabase } from 'idb';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { AR_STAMP_TARGETS, ArStampTarget } from '../config/arTargets';
import { POPULAR_FARM_TICKETS } from '../data/farmTicketsData';
import type { Place, VendorListing } from '../types';

export type DirectoryStampCategory = 'attraction' | 'farm' | 'dining' | 'homestay' | 'vendor';
export type DirectoryVerificationSource =
  | 'ar_marker_scan'
  | 'gps_checkin'
  | 'vendor_qr'
  | 'ticket_scan';

export interface DirectoryStamp {
  id: string;
  directoryId: string;
  title: string;
  category: DirectoryStampCategory;
  area: string;
  stampedAt: number; // epoch ms
  verifiedBy: DirectoryVerificationSource;
  arTargetIndex?: number;
  coords?: { lat: number; lng: number };
  serialCode: string; // e.g., CG-AR-2026-84A2
}

export interface VerifiedDirectoryEntry {
  directoryId: string;
  title: string;
  titleBm?: string;
  category: DirectoryStampCategory;
  area: string;
  coords?: { lat: number; lng: number };
  arTargetIndex?: number;
  serialPrefix: string; // CG-DIR-XXXX
}

export interface DirectoryPassportRank {
  id: string;
  titleEn: string;
  titleBm: string;
  minStamps: number;
  accentHex: string;
}

export const DIRECTORY_PASSPORT_RANKS: DirectoryPassportRank[] = [
  { id: 'visitor', titleEn: 'Highland Visitor', titleBm: 'Pelawat Tanah Tinggi', minStamps: 0, accentHex: '#94a3b8' },
  { id: 'farm_hopper', titleEn: 'Farm Hopper', titleBm: 'Penjelajah Ladang', minStamps: 2, accentHex: '#10b981' },
  { id: 'tea_connoisseur', titleEn: 'Tea Connoisseur', titleBm: 'Pencinta Teh', minStamps: 5, accentHex: '#d97757' },
  { id: 'directory_explorer', titleEn: 'Directory Explorer', titleBm: 'Peneroka Direktori', minStamps: 9, accentHex: '#f59e0b' },
  { id: 'cameron_insider', titleEn: 'Cameron Insider', titleBm: 'Pakar Cameron', minStamps: 14, accentHex: '#fbbf24' },
];

export const CATEGORY_STAMP_THEME: Record<
  DirectoryStampCategory,
  {
    labelEn: string;
    labelBm: string;
    ink: string;
    border: string;
    bg: string;
    softText: string;
    shape: 'circle' | 'hexagon' | 'rect';
  }
> = {
  attraction: {
    labelEn: 'Attraction & Landmark',
    labelBm: 'Tarikan & Mercu Tanda',
    ink: '#f59e0b',
    border: 'border-amber-400/70',
    bg: 'bg-amber-500/15',
    softText: 'text-amber-200',
    shape: 'circle',
  },
  farm: {
    labelEn: 'Farm & Agrotourism',
    labelBm: 'Ladang & Agropelancongan',
    ink: '#10b981',
    border: 'border-emerald-400/70',
    bg: 'bg-emerald-500/15',
    softText: 'text-emerald-200',
    shape: 'hexagon',
  },
  dining: {
    labelEn: 'Cafe, Dining & Market',
    labelBm: 'Kafe, Makan & Pasar',
    ink: '#d97757',
    border: 'border-orange-400/70',
    bg: 'bg-orange-500/15',
    softText: 'text-orange-200',
    shape: 'rect',
  },
  homestay: {
    labelEn: 'Verified Homestay & Stay',
    labelBm: 'Inap Desa & Penginapan',
    ink: '#3b82f6',
    border: 'border-blue-400/70',
    bg: 'bg-blue-500/15',
    softText: 'text-blue-200',
    shape: 'circle',
  },
  vendor: {
    labelEn: 'Verified Local Vendor',
    labelBm: 'Vendor Tempatan Sah',
    ink: '#64748b',
    border: 'border-sky-400/60',
    bg: 'bg-slate-500/20',
    softText: 'text-sky-200',
    shape: 'rect',
  },
};

export function getDirectoryRank(stampsCount: number): DirectoryPassportRank {
  let current = DIRECTORY_PASSPORT_RANKS[0];
  for (const r of DIRECTORY_PASSPORT_RANKS) {
    if (stampsCount >= r.minStamps) current = r;
  }
  return current;
}

export function getNextDirectoryRank(stampsCount: number): DirectoryPassportRank | null {
  for (const r of DIRECTORY_PASSPORT_RANKS) {
    if (stampsCount < r.minStamps) return r;
  }
  return null;
}

function stableHashCode(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0).toString(36).toUpperCase().slice(0, 4).padStart(4, '0');
}

export function getPassportNumber(uid?: string | null): string {
  const seed = uid && uid.trim() ? uid.trim() : 'GUEST-CAMGO';
  return `CG-CH-${stableHashCode(seed)}`;
}

export function getDirectorySerialCode(directoryId: string): string {
  return `CG-DIR-${stableHashCode(directoryId)}`;
}

export function generateStampSerialCode(
  directoryId: string,
  verifiedBy: DirectoryVerificationSource
): string {
  const year = new Date().getFullYear();
  const mode =
    verifiedBy === 'ar_marker_scan'
      ? 'AR'
      : verifiedBy === 'vendor_qr'
      ? 'QR'
      : verifiedBy === 'ticket_scan'
      ? 'TK'
      : 'GP';
  const rand = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `CG-${mode}-${year}-${stableHashCode(directoryId).slice(0, 2)}${rand}`;
}

function isExcludedTrailOrFlora(label: string, category?: string, sub?: string): boolean {
  const hay = `${label} ${category || ''} ${sub || ''}`.toLowerCase();
  return (
    hay.includes('trail') ||
    hay.includes('mossy forest') ||
    hay.includes('hutan berlumut') ||
    hay.includes('gunung ') ||
    hay.includes('flora scanner') ||
    hay.includes('forest & trails') ||
    hay.includes('eco park') ||
    hay.includes('jungle trail')
  );
}

function mapPlaceCategoryToStampCategory(place: Place): DirectoryStampCategory | null {
  const main = String(place.category || '').toLowerCase();
  const sub = String(place.subCategory || '').toLowerCase();
  if (isExcludedTrailOrFlora(place.name || '', main, sub)) return null;
  if (main === 'masjid_surau' || main === 'place_of_worship' || main === 'transport') return null;

  if (main === 'accommodation' || sub.includes('homestay') || sub.includes('hotel') || sub.includes('chalet')) {
    return 'homestay';
  }
  if (
    main === 'food' ||
    sub.includes('dining') ||
    sub.includes('cafe') ||
    sub.includes('steamboat') ||
    sub.includes('bakery') ||
    sub.includes('market') ||
    sub.includes('tea_house')
  ) {
    return 'dining';
  }
  if (sub.includes('farm') || sub.includes('agro') || sub.includes('strawberry') || sub.includes('bee')) {
    return 'farm';
  }
  if (main === 'shopping' || main === 'business' || main === 'local_services') {
    return 'vendor';
  }
  if (main === 'travel_tourism' || main === 'attraction') {
    return 'attraction';
  }
  return 'attraction';
}

function mapVendorCategoryToStampCategory(vendor: VendorListing): DirectoryStampCategory | null {
  const main = String(vendor.category || '').toLowerCase();
  const sub = String(vendor.subCategory || '').toLowerCase();
  if (isExcludedTrailOrFlora(vendor.businessName || '', main, sub)) return null;
  if (main === 'accommodation' || sub.includes('homestay') || sub.includes('chalet') || sub.includes('hotel')) {
    return 'homestay';
  }
  if (main === 'food' || sub.includes('cafe') || sub.includes('dining') || sub.includes('bakery') || sub.includes('market')) {
    return 'dining';
  }
  if (sub.includes('farm') || sub.includes('agro') || sub.includes('strawberry')) {
    return 'farm';
  }
  if (main === 'attraction' || main === 'travel_tourism') return 'attraction';
  return 'vendor';
}

function mapFarmTicketCategory(mainCat: string, subCat: string): DirectoryStampCategory | null {
  if (isExcludedTrailOrFlora(mainCat, mainCat, subCat)) return null;
  const hay = `${mainCat} ${subCat}`.toLowerCase();
  if (hay.includes('market') || hay.includes('café') || hay.includes('cafe')) return 'dining';
  if (hay.includes('tea') || hay.includes('farm') || hay.includes('strawberry') || hay.includes('agro') || hay.includes('bee')) {
    return 'farm';
  }
  return 'attraction';
}

/**
 * Aggregates all verified directory listings (attractions, farms, cafes/dining, markets,
 * homestays, vendors) while STRICTLY excluding Highland Trails & Flora Scanner entries.
 */
export function buildVerifiedDirectoryCatalog(options?: {
  places?: Place[];
  vendors?: VendorListing[];
  arTargets?: ArStampTarget[];
}): VerifiedDirectoryEntry[] {
  const arList = options?.arTargets || AR_STAMP_TARGETS;
  const arIndexByDir = new Map<string, number>();
  arList.forEach((t) => {
    if (t.isTestMode) return;
    if (t.directoryId) arIndexByDir.set(t.directoryId, t.targetIndex);
    if (t.stampId) arIndexByDir.set(t.stampId, t.targetIndex);
  });

  const byId = new Map<string, VerifiedDirectoryEntry>();

  // 1. Live verified Places
  (options?.places || []).forEach((p) => {
    if (!p?.id || !p?.name) return;
    const cat = mapPlaceCategoryToStampCategory(p);
    if (!cat) return;
    byId.set(p.id, {
      directoryId: p.id,
      title: p.name.trim(),
      titleBm: p.nameBm?.trim() || p.name.trim(),
      category: cat,
      area: String(p.township || 'Cameron Highlands').trim(),
      ...(typeof p.coordinates?.lat === 'number' && typeof p.coordinates?.lng === 'number'
        ? { coords: { lat: p.coordinates.lat, lng: p.coordinates.lng } }
        : {}),
      arTargetIndex: arIndexByDir.get(p.id),
      serialPrefix: getDirectorySerialCode(p.id),
    });
  });

  // 2. Verified Vendors / Homestays / Cafes
  (options?.vendors || []).forEach((v) => {
    if (!v?.id || !v?.businessName) return;
    if (v.verificationStatus && v.verificationStatus !== 'verified') {
      return;
    }
    const cat = mapVendorCategoryToStampCategory(v);
    if (!cat) return;
    if (!byId.has(v.id)) {
      byId.set(v.id, {
        directoryId: v.id,
        title: v.businessName.trim(),
        category: cat,
        area: String(v.township || 'Cameron Highlands').trim(),
        arTargetIndex: arIndexByDir.get(v.id),
        serialPrefix: getDirectorySerialCode(v.id),
      });
    }
  });

  // 3. Popular Verified Attractions / Farms / Tea Centres / Markets (excludes Forest & Trails)
  POPULAR_FARM_TICKETS.forEach((ft) => {
    if (!ft?.id || !ft?.attraction) return;
    if (ft.mainCategory === 'Forest & Trails') return;
    const cat = mapFarmTicketCategory(ft.mainCategory || '', ft.subCategory || '');
    if (!cat) return;
    if (!byId.has(ft.id)) {
      byId.set(ft.id, {
        directoryId: ft.id,
        title: ft.attraction.trim(),
        category: cat,
        area: String(ft.township || 'Cameron Highlands').trim(),
        ...(typeof ft.lat === 'number' && typeof ft.lng === 'number'
          ? { coords: { lat: ft.lat, lng: ft.lng } }
          : {}),
        arTargetIndex: arIndexByDir.get(ft.id),
        serialPrefix: getDirectorySerialCode(ft.id),
      });
    }
  });

  // 4. Ensure every live AR_STAMP_TARGET directory is present
  arList.forEach((t) => {
    if (t.isTestMode) return;
    const id = t.directoryId || t.stampId;
    if (!id || byId.has(id)) return;
    if (isExcludedTrailOrFlora(t.placeName || '', t.category, '')) return;
    byId.set(id, {
      directoryId: id,
      title: t.placeName,
      titleBm: t.placeNameMs || t.placeName,
      category: t.category || 'attraction',
      area: t.area || 'Cameron Highlands',
      arTargetIndex: t.targetIndex,
      serialPrefix: getDirectorySerialCode(id),
    });
  });

  // Sort AR-linked entries first, then alphabetically by title
  return Array.from(byId.values()).sort((a, b) => {
    const aHasAr = a.arTargetIndex !== undefined ? 0 : 1;
    const bHasAr = b.arTargetIndex !== undefined ? 0 : 1;
    if (aHasAr !== bHasAr) return aHasAr - bHasAr;
    return a.title.localeCompare(b.title);
  });
}

// =========================================================================
// Offline-First Persistence (IndexedDB + localStorage + Firestore Auto-Sync)
// =========================================================================
const DB_NAME = 'camgo_directory_passport_db';
const DB_VERSION = 1;
const STORE_STAMPS = 'directory_stamps';
const STORE_PENDING = 'pending_sync_stamps';
const LOCAL_STORAGE_KEY = 'camgo_directory_stamps_v1';

let dbPromise: Promise<IDBPDatabase> | null = null;

function getPassportDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(idb) {
        if (!idb.objectStoreNames.contains(STORE_STAMPS)) {
          idb.createObjectStore(STORE_STAMPS, { keyPath: 'directoryId' });
        }
        if (!idb.objectStoreNames.contains(STORE_PENDING)) {
          idb.createObjectStore(STORE_PENDING, { keyPath: 'directoryId' });
        }
      },
    });
  }
  return dbPromise;
}

function readLocalStamps(): DirectoryStamp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DirectoryStamp[]) : [];
  } catch {
    return [];
  }
}

function writeLocalStamps(stamps: DirectoryStamp[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stamps));
    window.dispatchEvent(new CustomEvent('camgo-directory-passport-updated', { detail: stamps }));
  } catch {
    // ignore quota errors
  }
}

export async function loadDirectoryStamps(uid?: string | null): Promise<DirectoryStamp[]> {
  const byDir = new Map<string, DirectoryStamp>();

  readLocalStamps().forEach((s) => {
    if (s?.directoryId) byDir.set(s.directoryId, s);
  });

  try {
    const idb = await getPassportDb();
    const idbStamps = (await idb.getAll(STORE_STAMPS)) as DirectoryStamp[];
    idbStamps.forEach((s) => {
      if (s?.directoryId) byDir.set(s.directoryId, s);
    });
  } catch {
    // IndexedDB unavailable
  }

  if (uid && db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (snap.exists()) {
        const remote = snap.data()?.directoryStamps;
        if (Array.isArray(remote)) {
          remote.forEach((r) => {
            const s = r as DirectoryStamp;
            if (s?.directoryId && !byDir.has(s.directoryId)) {
              byDir.set(s.directoryId, s);
            }
          });
        }
      }
    } catch {
      // Offline / rule fallback
    }
  }

  const list = Array.from(byDir.values()).sort((a, b) => (b.stampedAt || 0) - (a.stampedAt || 0));
  writeLocalStamps(list);
  return list;
}

export async function syncPendingDirectoryStamps(uid?: string | null): Promise<number> {
  if (!uid || !db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 0;
  }
  try {
    const idb = await getPassportDb();
    const pending = (await idb.getAll(STORE_PENDING)) as DirectoryStamp[];
    if (pending.length === 0) return 0;

    const allStamps = (await idb.getAll(STORE_STAMPS)) as DirectoryStamp[];
    await setDoc(
      doc(db, 'users', uid),
      {
        directoryStamps: allStamps,
        directoryStampsCount: allStamps.length,
        directoryRank: getDirectoryRank(allStamps.length).titleEn,
        directoryPassportUpdatedAt: Date.now(),
      },
      { merge: true }
    );

    const tx = idb.transaction(STORE_PENDING, 'readwrite');
    for (const item of pending) {
      await tx.store.delete(item.directoryId);
    }
    await tx.done;
    return pending.length;
  } catch {
    return 0;
  }
}

export async function awardDirectoryStamp(params: {
  directoryId: string;
  title: string;
  category: DirectoryStampCategory;
  area: string;
  verifiedBy: DirectoryVerificationSource;
  arTargetIndex?: number;
  coords?: { lat: number; lng: number };
  uid?: string | null;
  skipCloudSync?: boolean;
}): Promise<{ stamp: DirectoryStamp; alreadyOwned: boolean; syncedToCloud: boolean }> {
  const existingList = await loadDirectoryStamps(params.uid);
  const existing = existingList.find((s) => s.directoryId === params.directoryId);
  if (existing) {
    return { stamp: existing, alreadyOwned: true, syncedToCloud: true };
  }

  const stamp: DirectoryStamp = {
    id: `dstamp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    directoryId: params.directoryId,
    title: params.title,
    category: params.category,
    area: params.area || 'Cameron Highlands',
    stampedAt: Date.now(),
    verifiedBy: params.verifiedBy,
    ...(params.arTargetIndex !== undefined ? { arTargetIndex: params.arTargetIndex } : {}),
    ...(params.coords ? { coords: params.coords } : {}),
    serialCode: generateStampSerialCode(params.directoryId, params.verifiedBy),
  };

  const nextList = [stamp, ...existingList];
  writeLocalStamps(nextList);

  try {
    const idb = await getPassportDb();
    await idb.put(STORE_STAMPS, stamp);
    if (!params.skipCloudSync) {
      await idb.put(STORE_PENDING, stamp);
    }
  } catch {
    // localStorage backup already saved
  }

  let syncedToCloud = false;
  if (!params.skipCloudSync && params.uid && db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const flushed = await syncPendingDirectoryStamps(params.uid);
    syncedToCloud = flushed > 0;
  }

  return { stamp, alreadyOwned: false, syncedToCloud };
}

export function startDirectoryStampOnlineSync(getUid: () => string | null): () => void {
  const onOnline = () => {
    const uid = getUid();
    if (uid) void syncPendingDirectoryStamps(uid);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline);
  }
  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
    }
  };
}
