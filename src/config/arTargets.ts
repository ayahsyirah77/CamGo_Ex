export type ArAssetType = 'glb' | 'image' | 'video' | 'default_badge';

export type ArDirectoryCategory = 'attraction' | 'farm' | 'dining' | 'homestay' | 'vendor';

export interface ArStampTarget {
  targetIndex: number;       // Matches index inside /ar/camgo-targets.mind
  stampId: string;           // Exact Firestore document ID in places/{placeId} (or test_* for test mode)
  directoryId?: string;      // Matches verified directory listing ID
  category?: ArDirectoryCategory; // Verified directory category (excludes trails & flora)
  area?: string;             // Highland township/area (e.g., Kea Farm, Brinchang, Tanah Rata)
  placeName: string;         // English name (auto-hydrated from Firestore places for live targets)
  placeNameMs: string;       // Bahasa Malaysia name (auto-hydrated from Firestore places for live targets)
  starsReward: number;       // e.g., 1 (always 0 when isTestMode is true)
  assetType: ArAssetType;    // "glb" | "image" | "video" | "default_badge"
  assetUrl: string;          // Local path (/ar/...) OR external HTTPS URL
  scale?: string;            // Default: "0.5 0.5 0.5" (glb), "1 1 1" (image/video)
  position?: string;         // Default: "0 0 0.1"
  rotateAnimation?: boolean; // Optional slow spin for 3D models / badges
  labelColor?: string;       // Legacy hex accent color alias
  // Marker Card & Admin Test Mode metadata
  isTestMode?: boolean;      // True = safe admin test marker; NEVER writes to Passport/Directory
  subtitle?: string;         // Card subtitle shown on printable/scannable PNG marker
  accentColor?: string;      // Hex accent color for marker card & 3D badge (default #10b981)
  badgeLabel?: string;       // Short label rendered on marker card (e.g., "TEST 0", "STAMP 0")
  imageUrl?: string;         // Optional custom marker image URL (CORS-safe canvas fallback if blocked)
}

export const ADMIN_TEST_AR_TARGETS: ArStampTarget[] = [
  {
    targetIndex: 0,
    stampId: 'test_boh_tea',
    directoryId: 'boh-sungei-palas-tea-centre',
    category: 'farm',
    area: 'Brinchang',
    placeName: 'TEST: BOH Tea Centre (Sungai Palas)',
    placeNameMs: 'UJI: Pusat Teh BOH (Sungai Palas)',
    starsReward: 0,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: true,
    subtitle: 'Test Mode — No Passport Save',
    accentColor: '#10b981',
    labelColor: '#10b981',
    badgeLabel: 'TEST 0',
  },
  {
    targetIndex: 1,
    stampId: 'test_lavender_garden',
    directoryId: 'cameron-lavender-garden',
    category: 'attraction',
    area: 'Tringkap',
    placeName: 'TEST: Cameron Lavender Garden',
    placeNameMs: 'UJI: Taman Lavender Cameron',
    starsReward: 0,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: true,
    subtitle: 'Test Mode — No Passport Save',
    accentColor: '#f59e0b',
    labelColor: '#f59e0b',
    badgeLabel: 'TEST 1',
  },
  {
    targetIndex: 2,
    stampId: 'test_agro_market',
    directoryId: 'agro-market-flower-park',
    category: 'dining',
    area: 'Kea Farm',
    placeName: 'TEST: Agro Market Kea Farm',
    placeNameMs: 'UJI: Agro Market Kea Farm',
    starsReward: 0,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: true,
    subtitle: 'Test Mode — No Passport Save',
    accentColor: '#d97757',
    labelColor: '#d97757',
    badgeLabel: 'TEST 2',
  },
];

export const AR_STAMP_TARGETS: ArStampTarget[] = [
  {
    targetIndex: 0,
    stampId: 'boh-sungei-palas-tea-centre',
    directoryId: 'boh-sungei-palas-tea-centre',
    category: 'farm',
    area: 'Brinchang',
    placeName: 'BOH Sungei Palas Tea Centre',
    placeNameMs: 'Pusat Teh BOH Sungei Palas',
    starsReward: 1,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: false,
    subtitle: 'Verified Partner AR Stamp',
    accentColor: '#10b981',
    labelColor: '#10b981',
    badgeLabel: 'STAMP 0',
  },
  {
    targetIndex: 1,
    stampId: 'cameron-lavender-garden',
    directoryId: 'cameron-lavender-garden',
    category: 'attraction',
    area: 'Tringkap',
    placeName: 'Cameron Lavender Garden',
    placeNameMs: 'Taman Lavender Cameron',
    starsReward: 1,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: false,
    subtitle: 'Verified Partner AR Stamp',
    accentColor: '#f59e0b',
    labelColor: '#f59e0b',
    badgeLabel: 'STAMP 1',
  },
  {
    targetIndex: 2,
    stampId: 'agro-market-flower-park',
    directoryId: 'agro-market-flower-park',
    category: 'dining',
    area: 'Kea Farm',
    placeName: 'Agro Market Kea Farm',
    placeNameMs: 'Agro Market Kea Farm',
    starsReward: 1,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: false,
    subtitle: 'Verified Partner AR Stamp',
    accentColor: '#d97757',
    labelColor: '#d97757',
    badgeLabel: 'STAMP 2',
  },
];
