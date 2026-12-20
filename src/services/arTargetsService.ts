import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { AR_STAMP_TARGETS, ArAssetType, ArStampTarget } from '../config/arTargets';

export interface DirectoryPlaceOption {
  id: string;
  name: string;
  nameMs: string;
}

const AR_CONFIG_COLLECTION = 'appConfig';
const AR_CONFIG_DOC_ID = 'arStampTargets';
const AR_TARGETS_CACHE_KEY = 'camgo_ar_stamp_targets_v1';

const VALID_ASSET_TYPES: ReadonlySet<ArAssetType> = new Set([
  'glb',
  'image',
  'video',
  'default_badge',
]);

function isSafeAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeArStampTarget(raw: unknown, fallbackIndex = 0): ArStampTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const stampId = typeof item.stampId === 'string' ? item.stampId.trim() : '';
  const placeName = typeof item.placeName === 'string' ? item.placeName.trim() : '';
  if (!stampId || !placeName) return null;

  const placeNameMsRaw = typeof item.placeNameMs === 'string' ? item.placeNameMs.trim() : '';
  const placeNameMs = placeNameMsRaw || placeName;

  const rawIndex = Number(item.targetIndex);
  const targetIndex =
    Number.isFinite(rawIndex) && rawIndex >= 0 ? Math.floor(rawIndex) : fallbackIndex;

  const isTestMode = Boolean(item.isTestMode);

  const rawStars = Number(item.starsReward);
  const starsReward = isTestMode
    ? 0
    : Number.isFinite(rawStars)
      ? Math.max(0, Math.min(5, Math.round(rawStars)))
      : 1;

  const rawType = typeof item.assetType === 'string' ? item.assetType.trim() : 'default_badge';
  const assetType: ArAssetType = VALID_ASSET_TYPES.has(rawType as ArAssetType)
    ? (rawType as ArAssetType)
    : 'default_badge';

  const rawUrl = typeof item.assetUrl === 'string' ? item.assetUrl.trim() : '';
  const assetUrl = isSafeAssetUrl(rawUrl) ? rawUrl : '';

  const rawImageUrl = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
  const imageUrl = rawImageUrl && isSafeAssetUrl(rawImageUrl) ? rawImageUrl : undefined;

  const scale =
    typeof item.scale === 'string' && item.scale.trim()
      ? item.scale.trim()
      : assetType === 'glb'
        ? '0.5 0.5 0.5'
        : '1 1 1';

  const position =
    typeof item.position === 'string' && item.position.trim() ? item.position.trim() : '0 0 0.1';

  const rotateAnimation = Boolean(item.rotateAnimation);

  const rawAccent =
    typeof item.accentColor === 'string' && item.accentColor.trim()
      ? item.accentColor.trim()
      : typeof item.labelColor === 'string' && item.labelColor.trim()
        ? item.labelColor.trim()
        : '';
  const hexColor = /^#[0-9a-fA-F]{3,8}$/.test(rawAccent) ? rawAccent : undefined;

  const subtitle =
    typeof item.subtitle === 'string' && item.subtitle.trim() ? item.subtitle.trim() : undefined;

  const badgeLabel =
    typeof item.badgeLabel === 'string' && item.badgeLabel.trim()
      ? item.badgeLabel.trim()
      : undefined;

  const sanitized: ArStampTarget = {
    targetIndex,
    stampId,
    placeName,
    placeNameMs,
    starsReward,
    assetType,
    assetUrl,
    scale,
    position,
    rotateAnimation,
    isTestMode,
  };

  if (hexColor) {
    sanitized.labelColor = hexColor;
    sanitized.accentColor = hexColor;
  }
  if (subtitle) {
    sanitized.subtitle = subtitle;
  }
  if (badgeLabel) {
    sanitized.badgeLabel = badgeLabel;
  }
  if (imageUrl) {
    sanitized.imageUrl = imageUrl;
  }

  return sanitized;
}

export function sanitizeArStampTargets(rawList: unknown): ArStampTarget[] {
  if (!Array.isArray(rawList)) return [];
  const list: ArStampTarget[] = [];
  rawList.forEach((entry, idx) => {
    const clean = sanitizeArStampTarget(entry, idx);
    if (clean) {
      list.push(clean);
    }
  });
  return list.sort((a, b) => a.targetIndex - b.targetIndex);
}

export function readCachedArStampTargets(): ArStampTarget[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AR_TARGETS_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const cleaned = sanitizeArStampTargets(parsed);
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

function writeCachedTargets(targets: ArStampTarget[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AR_TARGETS_CACHE_KEY, JSON.stringify(targets));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadDirectoryPlacesForAr(): Promise<DirectoryPlaceOption[]> {
  if (!db) return [];
  try {
    const snap = await getDocs(collection(db, 'places'));
    const options: DirectoryPlaceOption[] = [];
    snap.docs.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const id = docSnap.id.trim();
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (!id || !name) return;
      const rawMs =
        typeof data.nameMs === 'string' && data.nameMs.trim()
          ? data.nameMs.trim()
          : typeof data.nameBm === 'string' && data.nameBm.trim()
            ? data.nameBm.trim()
            : name;
      options.push({ id, name, nameMs: rawMs });
    });
    return options.sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('[ArTargetsService] Could not fetch Firestore places for AR sync:', err);
    return [];
  }
}

function hydrateTargetsFromDirectory(
  targets: ArStampTarget[],
  directoryPlaces: DirectoryPlaceOption[]
): ArStampTarget[] {
  if (directoryPlaces.length === 0) return targets;
  const byId = new Map<string, DirectoryPlaceOption>();
  directoryPlaces.forEach((place) => {
    byId.set(place.id, place);
  });

  return targets.map((target) => {
    // Never overwrite safe admin test markers with Directory data
    if (target.isTestMode) return target;
    const match = byId.get(target.stampId);
    if (!match) return target;
    return {
      ...target,
      placeName: match.name,
      placeNameMs: match.nameMs || match.name,
    };
  });
}

export async function loadArStampTargets(): Promise<ArStampTarget[]> {
  let baseTargets: ArStampTarget[] | null = null;

  try {
    if (db) {
      const ref = doc(db, AR_CONFIG_COLLECTION, AR_CONFIG_DOC_ID);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as { targets?: unknown };
        const cleaned = sanitizeArStampTargets(data?.targets);
        if (cleaned.length > 0) {
          baseTargets = cleaned;
        }
      }
    }
  } catch (err) {
    console.warn('[ArTargetsService] Failed to load live targets from Firestore:', err);
  }

  if (!baseTargets) {
    baseTargets = readCachedArStampTargets();
  }
  if (!baseTargets || baseTargets.length === 0) {
    baseTargets = AR_STAMP_TARGETS.map((t) => ({ ...t }));
  }

  // Cross-reference stampId against live Firestore `places` collection for exact names
  const directoryPlaces = await loadDirectoryPlacesForAr();
  const hydrated = hydrateTargetsFromDirectory(baseTargets, directoryPlaces);

  if (hydrated.length > 0) {
    writeCachedTargets(hydrated);
  }

  return hydrated;
}

export async function saveArStampTargets(
  targets: ArStampTarget[],
  adminUid?: string
): Promise<ArStampTarget[]> {
  const sanitized = sanitizeArStampTargets(targets);
  if (sanitized.length === 0) {
    throw new Error('At least one valid AR stamp target with a stampId and placeName is required.');
  }

  const payload: {
    targets: ArStampTarget[];
    updatedAt: ReturnType<typeof serverTimestamp>;
    updatedBy?: string;
  } = {
    targets: sanitized,
    updatedAt: serverTimestamp(),
  };

  if (adminUid && adminUid.trim()) {
    payload.updatedBy = adminUid.trim();
  }

  const ref = doc(db, AR_CONFIG_COLLECTION, AR_CONFIG_DOC_ID);
  await setDoc(ref, payload);
  writeCachedTargets(sanitized);
  return sanitized;
}

export async function resetArStampTargetsToDefault(adminUid?: string): Promise<ArStampTarget[]> {
  return saveArStampTargets(
    AR_STAMP_TARGETS.map((t) => ({ ...t })),
    adminUid
  );
}
