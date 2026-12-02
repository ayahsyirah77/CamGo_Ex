import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export type LocalLingoCategory =
  | 'Food & Kopitiam'
  | 'Road & Directions'
  | 'Everyday Manglish & Polite Terms';

export const LOCAL_LINGO_CATEGORIES: LocalLingoCategory[] = [
  'Food & Kopitiam',
  'Road & Directions',
  'Everyday Manglish & Polite Terms',
];

export interface LocalLingoTerm {
  id: string;
  term: string;
  pronunciation: string;
  category: LocalLingoCategory;
  literalMeaning: string;
  actualMeaning: string;
  example: string;
}

export interface LocalLingoDocument {
  terms: LocalLingoTerm[];
  updatedAt?: string;
  updatedBy?: string;
}

export const LOCAL_LINGO_CACHE_KEY = 'camgo_local_lingo_cache';
export const LOCAL_LINGO_EVENT = 'camgo-local-lingo-updated';
export const MAX_LOCAL_LINGO_DOC_BYTES = 850 * 1024; // Well below Firestore 1 MiB ceiling

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function logFirestoreReadWarning(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid ?? null,
      email: auth?.currentUser?.email ?? null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId ?? null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.warn('[LocalLingo] Firestore listener fallback triggered:', JSON.stringify(errInfo));
}

export const STARTER_LOCAL_LINGO_TERMS: LocalLingoTerm[] = [
  {
    id: 'starter-tapau',
    term: 'Tapau',
    pronunciation: 'tah-pow',
    category: 'Food & Kopitiam',
    literalMeaning: 'Wrap up / pack up',
    actualMeaning: 'Takeaway / to-go order at any restaurant, stall, or Pasar Malam.',
    example: 'Boss, satu Nasi Lemak Strawberry tapau ya—we eating back at our Brinchang homestay.',
  },
  {
    id: 'starter-kopi-o-kosong',
    term: 'Kopi O Kosong',
    pronunciation: 'koh-pee oh koh-song',
    category: 'Food & Kopitiam',
    literalMeaning: 'Black coffee zero',
    actualMeaning: 'Hot black local roast coffee served with zero sugar and zero condensed milk.',
    example: 'Chilly 16°C morning in Tanah Rata calls for Kopi O Kosong and kaya toast.',
  },
  {
    id: 'starter-teh-kurang-manis',
    term: 'Teh Tarik Kurang Manis',
    pronunciation: 'teh tah-rik koo-rang mah-nis',
    category: 'Food & Kopitiam',
    literalMeaning: 'Pulled tea less sweet',
    actualMeaning: 'Malaysian frothy milk tea made with reduced condensed milk so the Cameron tea notes shine.',
    example: 'Uncle, dua Teh Tarik kurang manis panas—wind outside BOH tea valley quite strong!',
  },
  {
    id: 'starter-steamboat-sup-dua-rasa',
    term: 'Sup Dua Rasa / Yin Yang',
    pronunciation: 'soup doo-ah rah-sah',
    category: 'Food & Kopitiam',
    literalMeaning: 'Two-flavour soup',
    actualMeaning: 'Split hotpot broth at Cameron steamboat restaurants (usually clear chicken + spicy tom yam).',
    example: 'Can we change to Sup Dua Rasa? Kids want clear soup, adults want spicy tom yam.',
  },
  {
    id: 'starter-kena-saman',
    term: 'Kena Saman',
    pronunciation: 'ker-nah sah-man',
    category: 'Road & Directions',
    literalMeaning: 'Got summoned',
    actualMeaning: 'Issued a traffic or parking ticket by JPJ, PDRM, or Majlis Daerah (MDCH) officers.',
    example: "Don't double-park along Brinchang main street on Saturday, confirm kena saman later.",
  },
  {
    id: 'starter-jalan-jem-teruk',
    term: 'Jalan Jem Teruk',
    pronunciation: 'jah-lan jem teh-rook',
    category: 'Road & Directions',
    literalMeaning: 'Road jam terrible',
    actualMeaning: 'Bumper-to-bumper highland gridlock—usually around Kea Farm, Tringkap, or Pasar Malam.',
    example: 'Kea Farm sudah jalan jem teruk since 11 AM, better take the morning bus or walk.',
  },
  {
    id: 'starter-uturn-depan-sikit',
    term: 'Depan Sikit / Simpang',
    pronunciation: 'deh-pan see-kit / sim-pang',
    category: 'Road & Directions',
    literalMeaning: 'A little ahead / junction',
    actualMeaning: 'Just slightly further up the road, or turn at the upcoming fork/junction (watch mist!).',
    example: 'Drive slow in the fog—turn left at the simpang depan sikit after the Shell station.',
  },
  {
    id: 'starter-tanah-runtuh',
    term: 'Tanah Runtuh / Pokok Tumbang',
    pronunciation: 'tah-nah roon-toh',
    category: 'Road & Directions',
    literalMeaning: 'Collapsed earth / fallen tree',
    actualMeaning: 'Active slope slip, mudslide, or fallen tree blocking one or both lanes after heavy rain.',
    example: 'Got tanah runtuh alert at FT59 Tapah road KM 36—use Simpang Pulai FT185 instead.',
  },
  {
    id: 'starter-boleh-tahan',
    term: 'Boleh Tahan',
    pronunciation: 'boh-leh tah-han',
    category: 'Everyday Manglish & Polite Terms',
    literalMeaning: 'Can endure / tolerable',
    actualMeaning: 'Actually pretty good, impressive, or surprisingly intense (context-dependent compliment).',
    example: 'Wah, the 6 AM Mossy Forest wind today boleh tahan sejuk lah!',
  },
  {
    id: 'starter-leceh',
    term: 'Leceh',
    pronunciation: 'leh-cheh',
    category: 'Everyday Manglish & Polite Terms',
    literalMeaning: 'Troublesome / messy',
    actualMeaning: 'Inconvenient, fiddly, or annoying to deal with.',
    example: 'Parking inside Kea Farm peak hour very leceh; easier to go before 9 AM.',
  },
  {
    id: 'starter-cun',
    term: 'Cun',
    pronunciation: 'choon',
    category: 'Everyday Manglish & Polite Terms',
    literalMeaning: 'Exact / accurate / nice',
    actualMeaning: 'Spot on, sorted nicely, great timing, or looking awesome.',
    example: '4:45 PM reach BOH Sungei Palas before closing—timing sangat cun!',
  },
  {
    id: 'starter-on-tak-on',
    term: 'On tak on?',
    pronunciation: 'on tah on',
    category: 'Everyday Manglish & Polite Terms',
    literalMeaning: 'On or not on?',
    actualMeaning: 'Are we doing this? Are you in for the hike, supper, or road trip?',
    example: 'Tomorrow 6:30 AM Gunung Brinchang sunrise hike—korang on tak on?',
  },
  {
    id: 'starter-paiseh',
    term: 'Paiseh',
    pronunciation: 'pai-seh',
    category: 'Everyday Manglish & Polite Terms',
    literalMeaning: 'Embarrassed / shy',
    actualMeaning: 'Feeling awkward, sorry to trouble someone, or politely apologetic.',
    example: 'Paiseh uncle, tumpang tanya—where is the nearest trailhead entrance?',
  },
];

function normalizeCategory(raw: unknown): LocalLingoCategory {
  if (raw === 'Food & Kopitiam') return 'Food & Kopitiam';
  if (raw === 'Road & Directions') return 'Road & Directions';
  if (raw === 'Everyday Manglish & Polite Terms') return 'Everyday Manglish & Polite Terms';
  return 'Everyday Manglish & Polite Terms';
}

function normalizeUpdatedAt(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function createLingoTermId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lingo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeLocalLingoTerm(raw: unknown): LocalLingoTerm | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const term = typeof obj.term === 'string' ? obj.term.trim() : '';
  const literalMeaning = typeof obj.literalMeaning === 'string' ? obj.literalMeaning.trim() : '';
  const actualMeaning = typeof obj.actualMeaning === 'string' ? obj.actualMeaning.trim() : '';
  if (!term || !actualMeaning) return null;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : createLingoTermId(),
    term,
    pronunciation: typeof obj.pronunciation === 'string' ? obj.pronunciation.trim() : '',
    category: normalizeCategory(obj.category),
    literalMeaning: literalMeaning || actualMeaning,
    actualMeaning,
    example: typeof obj.example === 'string' ? obj.example.trim() : '',
  };
}

export function sanitizeLocalLingoList(raw: unknown): LocalLingoTerm[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const cleaned: LocalLingoTerm[] = [];
  for (const item of raw) {
    const parsed = sanitizeLocalLingoTerm(item);
    if (!parsed) continue;
    let uniqueId = parsed.id;
    while (seenIds.has(uniqueId)) {
      uniqueId = createLingoTermId();
    }
    seenIds.add(uniqueId);
    cleaned.push({ ...parsed, id: uniqueId });
  }
  return cleaned;
}

export function estimateLocalLingoDocBytes(terms: LocalLingoTerm[]): number {
  const payload = JSON.stringify({
    terms,
    updatedAt: new Date().toISOString(),
    updatedBy: auth?.currentUser?.email || 'admin@camgo.my',
  });
  return new Blob([payload]).size;
}

export function getCachedLocalLingo(): LocalLingoDocument | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_LINGO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (Array.isArray(parsed)) {
      return { terms: sanitizeLocalLingoList(parsed) };
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.terms)) {
      return {
        terms: sanitizeLocalLingoList(parsed.terms),
        updatedAt: normalizeUpdatedAt(parsed.updatedAt),
        updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function cacheLocalLingoLocally(docData: LocalLingoDocument): LocalLingoDocument {
  const normalized: LocalLingoDocument = {
    terms: sanitizeLocalLingoList(docData.terms),
    updatedAt: docData.updatedAt || new Date().toISOString(),
    updatedBy: docData.updatedBy,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_LINGO_CACHE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent(LOCAL_LINGO_EVENT, { detail: normalized }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

export interface LocalLingoSubscriptionMeta {
  source: 'cloud' | 'starter_fallback' | 'offline_cache';
  updatedAt?: string;
}

/**
 * Subscribe in real time to single-doc `app_settings/local_lingo`.
 * - For visitors (`fallbackToStarterWhenEmpty = true`): if Firestore doc doesn't exist yet,
 *   serves starter defaults seamlessly and caches to localStorage `camgo_local_lingo_cache`.
 * - For Admin Manager (`fallbackToStarterWhenEmpty = false`): returns exact cloud array (including [])
 *   so the admin sees empty state & can click "Load Starter Malaysian & Highland Lingo".
 */
export function subscribeLocalLingo(
  onData: (terms: LocalLingoTerm[], meta: LocalLingoSubscriptionMeta) => void,
  options?: { fallbackToStarterWhenEmpty?: boolean }
): () => void {
  const useStarterFallback = options?.fallbackToStarterWhenEmpty ?? true;
  const cached = getCachedLocalLingo();

  if (cached && (cached.terms.length > 0 || !useStarterFallback)) {
    onData(cached.terms, { source: 'offline_cache', updatedAt: cached.updatedAt });
  } else if (useStarterFallback) {
    const seeded = cacheLocalLingoLocally({ terms: STARTER_LOCAL_LINGO_TERMS });
    onData(seeded.terms, { source: 'starter_fallback', updatedAt: seeded.updatedAt });
  } else {
    onData([], { source: 'offline_cache' });
  }

  let unsubFirestore: (() => void) | null = null;
  const docPath = 'app_settings/local_lingo';

  if (db) {
    try {
      const ref = doc(db, 'app_settings', 'local_lingo');
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Record<string, unknown>;
            const terms = sanitizeLocalLingoList(data.terms);
            const updatedAt = normalizeUpdatedAt(data.updatedAt);
            const updatedBy =
              typeof data.updatedBy === 'string' ? data.updatedBy : undefined;
            cacheLocalLingoLocally({ terms, updatedAt, updatedBy });
            onData(terms, { source: 'cloud', updatedAt });
          } else {
            if (useStarterFallback) {
              const latestCache = getCachedLocalLingo();
              const terms =
                latestCache && latestCache.terms.length > 0
                  ? latestCache.terms
                  : STARTER_LOCAL_LINGO_TERMS;
              cacheLocalLingoLocally({ terms });
              onData(terms, { source: 'starter_fallback' });
            } else {
              cacheLocalLingoLocally({ terms: [] });
              onData([], { source: 'cloud' });
            }
          }
        },
        (err) => {
          logFirestoreReadWarning(err, OperationType.GET, docPath);
          const fallback = getCachedLocalLingo();
          if (fallback && (fallback.terms.length > 0 || !useStarterFallback)) {
            onData(fallback.terms, {
              source: 'offline_cache',
              updatedAt: fallback.updatedAt,
            });
          } else if (useStarterFallback) {
            onData(STARTER_LOCAL_LINGO_TERMS, { source: 'starter_fallback' });
          }
        }
      );
    } catch (err) {
      logFirestoreReadWarning(err, OperationType.GET, docPath);
    }
  }

  const handleLocalSync = (e: Event) => {
    const custom = e as CustomEvent<LocalLingoDocument>;
    if (!custom.detail) return;
    if (custom.detail.terms.length === 0 && useStarterFallback) {
      return;
    }
    onData(custom.detail.terms, {
      source: 'offline_cache',
      updatedAt: custom.detail.updatedAt,
    });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(LOCAL_LINGO_EVENT, handleLocalSync);
  }

  return () => {
    unsubFirestore?.();
    if (typeof window !== 'undefined') {
      window.removeEventListener(LOCAL_LINGO_EVENT, handleLocalSync);
    }
  };
}

export async function fetchLocalLingoOnce(): Promise<LocalLingoTerm[]> {
  const docPath = 'app_settings/local_lingo';
  if (!db) {
    return getCachedLocalLingo()?.terms || STARTER_LOCAL_LINGO_TERMS;
  }
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'local_lingo'));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const terms = sanitizeLocalLingoList(data.terms);
      cacheLocalLingoLocally({
        terms,
        updatedAt: normalizeUpdatedAt(data.updatedAt),
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
      });
      return terms;
    }
  } catch (err) {
    logFirestoreReadWarning(err, OperationType.GET, docPath);
  }
  return getCachedLocalLingo()?.terms || STARTER_LOCAL_LINGO_TERMS;
}

export async function saveLocalLingoTerms(
  terms: LocalLingoTerm[]
): Promise<{ terms: LocalLingoTerm[]; syncedCloud: boolean }> {
  const sanitized = sanitizeLocalLingoList(terms);
  const estimatedBytes = estimateLocalLingoDocBytes(sanitized);
  if (estimatedBytes > MAX_LOCAL_LINGO_DOC_BYTES) {
    throw new Error(
      `Local Lingo dictionary (${Math.round(estimatedBytes / 1024)} KB) exceeds safe single-document limit (${Math.round(MAX_LOCAL_LINGO_DOC_BYTES / 1024)} KB).`
    );
  }

  const updatedBy = auth?.currentUser?.email || 'admin@camgo.my';
  const nowIso = new Date().toISOString();

  cacheLocalLingoLocally({
    terms: sanitized,
    updatedAt: nowIso,
    updatedBy,
  });

  if (!db) {
    return { terms: sanitized, syncedCloud: false };
  }

  const docPath = 'app_settings/local_lingo';
  try {
    await setDoc(doc(db, 'app_settings', 'local_lingo'), {
      terms: sanitized,
      updatedAt: serverTimestamp(),
      updatedBy,
    });
    return { terms: sanitized, syncedCloud: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export function mergeStarterLocalLingoTerms(existingTerms: LocalLingoTerm[]): {
  merged: LocalLingoTerm[];
  addedCount: number;
} {
  const cleanExisting = sanitizeLocalLingoList(existingTerms);
  const existingKeys = new Set(cleanExisting.map((t) => t.term.trim().toLowerCase()));
  const additions: LocalLingoTerm[] = [];

  for (const starter of STARTER_LOCAL_LINGO_TERMS) {
    const key = starter.term.trim().toLowerCase();
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      additions.push({ ...starter });
    }
  }

  return {
    merged: [...cleanExisting, ...additions],
    addedCount: additions.length,
  };
}
