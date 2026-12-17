import { doc, setDoc, getDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { compressBackgroundImageFile } from '../utils/imageCompression';

export const DEFAULT_MODAL_BG_URL =
  '/assets/aistudio/pexels-limonovdigital-8796757_bb89a42f.jpg';

export const MODAL_THEMES_STORAGE_KEY = 'camgo_modal_themes_v1';
export const MODAL_THEMES_EVENT = 'camgo-modal-themes-updated';
export const MAX_MODAL_THEMES_DOC_BYTES = 850 * 1024; // Safe headroom under Firestore's 1 MiB limit

export type ModalThemeId =
  | 'global'
  | 'trails'
  | 'taxi'
  | 'portals'
  | 'bus'
  | 'translator'
  | 'flora'
  | 'stays'
  | 'motorbike'
  | 'dashboard'
  | 'party'
  | 'itinerary'
  | 'chat'
  | 'ai'
  | 'parking'
  | 'tickets'
  | 'currency'
  | 'masjid'
  | 'classifieds'
  | 'medical'
  | 'gallery'
  | 'sos'
  | 'report'
  | 'vendor'
  | 'admin'
  | 'auth'
  | 'capsuleWeather'
  | 'capsuleTraffic'
  | 'capsuleHazard'
  | 'capsuleEvents'
  | 'map';

export interface ModalThemeSlotMeta {
  id: Exclude<ModalThemeId, 'global'>;
  label: string;
  description: string;
  category: 'Core & Safety' | 'Transport & Stays' | 'Explore Capsules' | 'Community & Account';
}

export const MODAL_THEME_SLOTS: ModalThemeSlotMeta[] = [
  {
    id: 'trails',
    label: 'Highland Trails & Safety Passport',
    description: 'Quick Trail Check-In, Forestry Permit Guide & Trail Map',
    category: 'Core & Safety',
  },
  {
    id: 'sos',
    label: 'Emergency SOS & ICE Card',
    description: 'Highland emergency responder dial & beacon dispatch',
    category: 'Core & Safety',
  },
  {
    id: 'party',
    label: 'Find My Party Beacon',
    description: 'Live group location beacon & tracking rooms',
    category: 'Core & Safety',
  },
  {
    id: 'report',
    label: 'Community Road & Hazard Report',
    description: 'User hazard reporting modal',
    category: 'Core & Safety',
  },
  {
    id: 'taxi',
    label: 'Taxi Fare Calculator',
    description: 'Tanah Rata taxi point-to-point & hourly charter view',
    category: 'Transport & Stays',
  },
  {
    id: 'bus',
    label: 'Bus Schedules & Fares',
    description: 'Intercity bus schedules & Tanah Rata terminal info',
    category: 'Transport & Stays',
  },
  {
    id: 'stays',
    label: 'Verified Stays & Homestays',
    description: 'Accommodation directory and booking overlay',
    category: 'Transport & Stays',
  },
  {
    id: 'motorbike',
    label: 'Motorbike Rentals',
    description: 'Highland scooter/bike rentals & booking dialog',
    category: 'Transport & Stays',
  },
  {
    id: 'parking',
    label: 'Smart Parking & EV',
    description: 'Parking bays & EV charging locator',
    category: 'Transport & Stays',
  },
  {
    id: 'portals',
    label: 'Explore Directory & Official Portals',
    description: 'Places directory, township hubs & PPAP/official portals',
    category: 'Explore Capsules',
  },
  {
    id: 'capsuleWeather',
    label: 'Weather & Microclimate View',
    description: 'Full-page Highland microclimate forecast view',
    category: 'Explore Capsules',
  },
  {
    id: 'capsuleTraffic',
    label: 'Live Highland Traffic View',
    description: 'Corridor status & live traffic capsule view',
    category: 'Explore Capsules',
  },
  {
    id: 'capsuleHazard',
    label: 'Notice / Alert View',
    description: 'Full-page slope, road & public notice view',
    category: 'Explore Capsules',
  },
  {
    id: 'capsuleEvents',
    label: 'Highland Events & Calendar View',
    description: 'Upcoming events & seasonal calendar modal',
    category: 'Explore Capsules',
  },
  {
    id: 'itinerary',
    label: 'Trip Itinerary Planner',
    description: 'Visual split itinerary builder & overlays',
    category: 'Explore Capsules',
  },
  {
    id: 'gallery',
    label: 'Highland Events & Photo Gallery',
    description: 'Full-page photo spotlight gallery',
    category: 'Explore Capsules',
  },
  {
    id: 'tickets',
    label: 'Farm & Attraction Tickets',
    description: 'Highland attractions pricing & ticket matrix',
    category: 'Explore Capsules',
  },
  {
    id: 'map',
    label: 'Interactive Map & Street View',
    description: 'Highland map & 360° street panorama pop-up',
    category: 'Explore Capsules',
  },
  {
    id: 'dashboard',
    label: 'Traveler Dashboard',
    description: 'Explorer stamp passport, itinerary & highway watch',
    category: 'Community & Account',
  },
  {
    id: 'translator',
    label: 'Menu & Signboard Translator',
    description: 'Live camera & photo AI translator',
    category: 'Community & Account',
  },
  {
    id: 'flora',
    label: 'CamGo AI Flora Scanner',
    description: 'Botanical identification with offline history & background sync',
    category: 'Community & Account',
  },
  {
    id: 'chat',
    label: 'Community Chat Lounge',
    description: 'Channels & traveler direct messaging',
    category: 'Community & Account',
  },
  {
    id: 'ai',
    label: 'CamGo AI Assistant',
    description: 'Highland travel concierge dialog',
    category: 'Community & Account',
  },
  {
    id: 'masjid',
    label: 'Masjid & Surau Finder',
    description: 'Prayer times (PHG06) & mosque locator',
    category: 'Community & Account',
  },
  {
    id: 'currency',
    label: 'Currency Converter',
    description: 'SGD / MYR live highland currency converter',
    category: 'Community & Account',
  },
  {
    id: 'classifieds',
    label: 'Highland Classifieds',
    description: 'Local jobs, services & marketplace board',
    category: 'Community & Account',
  },
  {
    id: 'medical',
    label: 'Medical & Clinic Directory',
    description: 'Clinics & healthcare pricing guide',
    category: 'Community & Account',
  },
  {
    id: 'vendor',
    label: 'Vendor Portal & Booking Alerts',
    description: 'Business partner dashboard & booking alerts',
    category: 'Community & Account',
  },
  {
    id: 'admin',
    label: 'Admin Control Room & Login',
    description: 'Admin dashboard & authentication gateway',
    category: 'Community & Account',
  },
  {
    id: 'auth',
    label: 'Sign In / Profile Auth',
    description: 'Traveler & Business sign-in modal',
    category: 'Community & Account',
  },
];

export interface ModalThemesConfig {
  globalBgUrl: string;
  modalOverrides: Partial<Record<Exclude<ModalThemeId, 'global'>, string>>;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_MODAL_THEMES_CONFIG: ModalThemesConfig = {
  globalBgUrl: '',
  modalOverrides: {},
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function buildFirestoreErrorContext(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
}

function sanitizeConfig(raw: unknown): ModalThemesConfig {
  if (!raw || typeof raw !== 'object') {
    return { globalBgUrl: '', modalOverrides: {} };
  }
  const obj = raw as Record<string, unknown>;
  const globalBgUrl = typeof obj.globalBgUrl === 'string' ? obj.globalBgUrl.trim() : '';
  const cleanOverrides: Partial<Record<Exclude<ModalThemeId, 'global'>, string>> = {};
  if (obj.modalOverrides && typeof obj.modalOverrides === 'object') {
    for (const [k, v] of Object.entries(obj.modalOverrides as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        cleanOverrides[k as Exclude<ModalThemeId, 'global'>] = v.trim();
      }
    }
  }
  return {
    globalBgUrl,
    modalOverrides: cleanOverrides,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

export function getCachedModalThemes(): ModalThemesConfig {
  if (typeof window === 'undefined') {
    return { globalBgUrl: '', modalOverrides: {} };
  }
  try {
    const raw = localStorage.getItem(MODAL_THEMES_STORAGE_KEY);
    if (!raw) return { globalBgUrl: '', modalOverrides: {} };
    return sanitizeConfig(JSON.parse(raw));
  } catch {
    return { globalBgUrl: '', modalOverrides: {} };
  }
}

export function cacheModalThemesLocally(config: ModalThemesConfig): ModalThemesConfig {
  const sanitized = sanitizeConfig(config);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(MODAL_THEMES_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent(MODAL_THEMES_EVENT, { detail: sanitized }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export function resolveModalBackgroundUrl(
  config: ModalThemesConfig,
  modalId: ModalThemeId = 'global'
): string {
  if (modalId !== 'global') {
    const specific = config.modalOverrides?.[modalId];
    if (typeof specific === 'string' && specific.trim()) {
      return specific.trim();
    }
  }
  if (typeof config.globalBgUrl === 'string' && config.globalBgUrl.trim()) {
    return config.globalBgUrl.trim();
  }
  return DEFAULT_MODAL_BG_URL;
}

export function estimateModalThemesByteSize(config: ModalThemesConfig): number {
  try {
    const serialized = JSON.stringify(sanitizeConfig(config));
    return new TextEncoder().encode(serialized).length;
  } catch {
    return 0;
  }
}

export async function compressModalBackgroundToBase64(
  file: File
): Promise<{ dataUrl: string; byteSize: number }> {
  // First pass: high quality balanced against Firestore single-doc limits (~135 KB)
  let compressed = await compressBackgroundImageFile(file, {
    maxWidth: 1280,
    maxHeight: 800,
    quality: 0.72,
    maxDataUrlBytes: 140 * 1024,
  });

  const toDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to encode compressed image.'));
      };
      reader.onerror = () => reject(new Error('Failed to encode compressed image.'));
      reader.readAsDataURL(blob);
    });

  let dataUrl = await toDataUrl(compressed);
  if (dataUrl.length > 175 * 1024) {
    compressed = await compressBackgroundImageFile(file, {
      maxWidth: 960,
      maxHeight: 640,
      quality: 0.56,
      maxDataUrlBytes: 110 * 1024,
    });
    dataUrl = await toDataUrl(compressed);
  }

  return {
    dataUrl,
    byteSize: new TextEncoder().encode(dataUrl).length,
  };
}

let modalThemesFetchPromise: Promise<ModalThemesConfig> | null = null;
let hasFetchedModalThemesThisSession = false;

export function subscribeModalThemes(
  callback: (config: ModalThemesConfig) => void
): () => void {
  let isActive = true;
  callback(getCachedModalThemes());

  const handleLocalEvent = (e: Event) => {
    const custom = e as CustomEvent<ModalThemesConfig>;
    if (custom?.detail) {
      callback(sanitizeConfig(custom.detail));
    } else {
      callback(getCachedModalThemes());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(MODAL_THEMES_EVENT, handleLocalEvent);
  }

  if (db && !hasFetchedModalThemesThisSession) {
    void fetchModalThemesOnce().then((remote) => {
      if (isActive) {
        callback(remote);
      }
    });
  }

  return () => {
    isActive = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(MODAL_THEMES_EVENT, handleLocalEvent);
    }
  };
}

export async function fetchModalThemesOnce(): Promise<ModalThemesConfig> {
  const local = getCachedModalThemes();
  if (!db) return local;
  if (modalThemesFetchPromise) return modalThemesFetchPromise;

  modalThemesFetchPromise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'modal_themes'));
      hasFetchedModalThemesThisSession = true;
      if (snap.exists()) {
        return cacheModalThemesLocally(sanitizeConfig(snap.data()));
      }
    } catch (error) {
      const info = buildFirestoreErrorContext(
        error,
        OperationType.GET,
        'app_settings/modal_themes'
      );
      console.warn('[ModalThemes] Read notice:', JSON.stringify(info));
      modalThemesFetchPromise = null;
    }
    return local;
  })();

  return modalThemesFetchPromise;
}

export async function saveModalThemes(
  nextConfig: ModalThemesConfig
): Promise<{ config: ModalThemesConfig; syncedCloud: boolean; payloadBytes: number }> {
  const payload: ModalThemesConfig = {
    ...sanitizeConfig(nextConfig),
    updatedAt: new Date().toISOString(),
    updatedBy: auth?.currentUser?.email || 'admin',
  };

  const payloadBytes = estimateModalThemesByteSize(payload);
  if (payloadBytes > MAX_MODAL_THEMES_DOC_BYTES) {
    const kb = Math.round(payloadBytes / 1024);
    throw new Error(
      `Combined background settings (${kb} KB) exceed the safe 850 KB Firestore document limit. Use an image URL (e.g. ImgBB) or remove unused Base64 overrides.`
    );
  }

  const cached = cacheModalThemesLocally(payload);

  if (!db) {
    return { config: cached, syncedCloud: false, payloadBytes };
  }

  const path = 'app_settings/modal_themes';
  try {
    await setDoc(doc(db, 'app_settings', 'modal_themes'), payload);
    return { config: cached, syncedCloud: true, payloadBytes };
  } catch (error) {
    const errInfo = buildFirestoreErrorContext(error, OperationType.WRITE, path);
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(JSON.stringify(errInfo));
  }
}
