export type ArAssetType = 'glb' | 'image' | 'video' | 'default_badge';

export interface ArStampTarget {
  targetIndex: number;       // Matches index inside /ar/camgo-targets.mind
  stampId: string;           // Exact Firestore document ID in places/{placeId}
  placeName: string;         // English name (auto-hydrated from Firestore places)
  placeNameMs: string;       // Bahasa Malaysia name (auto-hydrated from Firestore places)
  starsReward: number;       // e.g., 1
  assetType: ArAssetType;    // "glb" | "image" | "video" | "default_badge"
  assetUrl: string;          // Local path (/ar/...) OR external HTTPS URL
  scale?: string;            // Default: "0.5 0.5 0.5" (glb), "1 1 1" (image/video)
  position?: string;         // Default: "0 0 0.1"
  rotateAnimation?: boolean; // Optional slow spin for 3D models / badges
  labelColor?: string;       // Optional hex accent
}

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
  },
];
