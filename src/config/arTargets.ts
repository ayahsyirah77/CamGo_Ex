export type ArAssetType = 'glb' | 'image' | 'video' | 'default_badge';

export interface ArStampTarget {
  targetIndex: number;       // Matches index inside /ar/camgo-targets.mind
  stampId: string;           // Exact Firestore document ID in places/{placeId} (or test_* for test mode)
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
    stampId: 'test_mossy_forest',
    placeName: 'TEST: Mossy Forest',
    placeNameMs: 'UJI: Hutan Berlumut',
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
    stampId: 'test_boh_tea',
    placeName: 'TEST: BOH Tea',
    placeNameMs: 'UJI: Ladang Teh BOH',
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
    stampId: 'test_strawberry',
    placeName: 'TEST: KHM Strawberries',
    placeNameMs: 'UJI: KHM Strawberries',
    starsReward: 0,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: true,
    subtitle: 'Test Mode — No Passport Save',
    accentColor: '#f43f5e',
    labelColor: '#f43f5e',
    badgeLabel: 'TEST 2',
  },
];

export const AR_STAMP_TARGETS: ArStampTarget[] = [
  {
    targetIndex: 0,
    stampId: 'mossy_forest',
    placeName: 'Mossy Forest',
    placeNameMs: 'Hutan Berlumut',
    starsReward: 1,
    assetType: 'default_badge',
    assetUrl: '',
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: false,
    subtitle: 'CamGo AR Stamp',
    accentColor: '#10b981',
    labelColor: '#10b981',
    badgeLabel: 'STAMP 0',
  },
  {
    targetIndex: 1,
    stampId: 'boh_tea_sungai_palas',
    placeName: 'BOH Tea Plantation (Sungai Palas)',
    placeNameMs: 'Ladang Teh BOH (Sungai Palas)',
    starsReward: 1,
    assetType: 'image',
    assetUrl: '/ar/tea-badge.png',
    scale: '1 1 1',
    position: '0 0 0.05',
    rotateAnimation: false,
    isTestMode: false,
    subtitle: 'CamGo AR Stamp',
    accentColor: '#f59e0b',
    labelColor: '#f59e0b',
    badgeLabel: 'STAMP 1',
  },
  {
    targetIndex: 2,
    stampId: 'tanah_rata_hub',
    placeName: 'Tanah Rata Town',
    placeNameMs: 'Pekan Tanah Rata',
    starsReward: 1,
    assetType: 'glb',
    assetUrl: '/ar/strawberry.glb',
    scale: '0.45 0.45 0.45',
    position: '0 0 0.1',
    rotateAnimation: true,
    isTestMode: false,
    subtitle: 'CamGo AR Stamp',
    accentColor: '#38bdf8',
    labelColor: '#38bdf8',
    badgeLabel: 'STAMP 2',
  },
];
