import {
  CAMERON_TRAILS,
  CameronTrailsFeatureCollection,
  TrailRoute,
  buildTrailsFeatureCollection,
} from '../data/trailsData';
import {
  STORE_OFFLINE_TRAIL_PACKAGES,
  getTelemetryDb,
} from './trailSafetyService';

export const OFFLINE_TILE_CACHE_NAME = 'camgo-offline-vector-cache-v2';
export const OFFLINE_TRAILS_STORAGE_KEY = 'camgo_offline_trail_packages_v1';
export const OFFLINE_TRAILS_UPDATED_EVENT = 'camgo-offline-trails-updated';
export const ALL_TRAILS_BUNDLE_ID = 'all-bundle';

export interface OfflineElevationSummary {
  startAltitudeM: number;
  maxAltitudeM: number;
  minAltitudeM: number;
  gainM: number;
  totalDistanceKm: number;
  points: { distance: number; altitude: number }[];
}

export interface OfflineTrailPackageEstimate {
  selectionId: string;
  label: string;
  subLabel: string;
  trailCount: number;
  trailIds: string[];
  tileUrls: string[];
  tileCount: number;
  geoJsonBytes: number;
  estimatedTotalBytes: number;
  formattedSize: string;
  elevationSummary: OfflineElevationSummary;
  difficultySummary: string;
  estDurationSummary: string;
}

export interface SavedOfflineTrailPackage {
  id: string;
  label: string;
  trailIds: string[];
  tileCount: number;
  cachedTileCount: number;
  geoJsonBytes: number;
  estimatedTotalBytes: number;
  downloadedAt: string;
  elevationSummary: OfflineElevationSummary;
  geoJson?: CameronTrailsFeatureCollection;
  gpxXml?: string;
}

const HIGHLAND_CORE_TRAILS = CAMERON_TRAILS.filter((t) => !t.isAdminTest);

const PRIORITY_DROPDOWN_ORDER: string[] = [
  'trail-14', // Gunung Irau
  'trail-1', // Gunung Brinchang
  'trail-7', // Gunung Berembun West
  'trail-8', // Gunung Berembun Robinson Ridge
  'trail-12', // Gunung Berembun MARDI Ridge
  'trail-3', // Parit Fall to Golf Course (Berembun Link)
  'trail-10', // Gunung Jasar / Coral Hills
  'trail-15', // Gunung Siku
  'trail-4', // Parit Falls Loop
  'trail-9', // Robinson Falls
  'trail-2',
  'trail-5',
  'trail-6',
  'trail-11',
  'trail-13',
];

export function getOfflineTrailCatalogOptions(): {
  id: string;
  label: string;
  shortTag: string;
}[] {
  const orderedTrails = [...HIGHLAND_CORE_TRAILS].sort((a, b) => {
    const ia = PRIORITY_DROPDOWN_ORDER.indexOf(a.id);
    const ib = PRIORITY_DROPDOWN_ORDER.indexOf(b.id);
    if (ia === -1 && ib === -1) return a.number - b.number;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });

  return [
    {
      id: ALL_TRAILS_BUNDLE_ID,
      label: `All Cameron Highlands Trails Bundle (${orderedTrails.length} Official Trails)`,
      shortTag: 'FULL REGION BUNDLE',
    },
    ...orderedTrails.map((t) => ({
      id: t.id,
      label: `${t.name} (${t.maxElevationM.toLocaleString()}m · ${t.distanceKm} km)`,
      shortTag: t.difficulty.toUpperCase(),
    })),
  ];
}

function lonToTileX(lon: number, zoom: number): number {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
}

function latToTileY(lat: number, zoom: number): number {
  const latRad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      Math.pow(2, zoom)
  );
}

/**
 * Generates deduplicated Leaflet raster + topo tile URLs across zooms 13–15
 * tracing the selected trail corridor(s) with lightweight padding around vertices.
 */
export function buildTrailCorridorTileUrls(trails: TrailRoute[]): string[] {
  const tileKeys = new Set<string>();
  const urls: string[] = [];
  const zooms = [13, 14, 15];

  for (const trail of trails) {
    const pts = trail.coordinates;
    if (!pts.length) continue;

    // Sample vertices + midpoints along each segment
    const sampled: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      sampled.push(pts[i]);
      if (i < pts.length - 1) {
        sampled.push([
          (pts[i][0] + pts[i + 1][0]) / 2,
          (pts[i][1] + pts[i + 1][1]) / 2,
        ]);
      }
    }

    for (const z of zooms) {
      const pad = z === 13 ? 1 : 0;
      for (const [lat, lng] of sampled) {
        const cx = lonToTileX(lng, z);
        const cy = latToTileY(lat, z);
        for (let dx = -pad; dx <= pad; dx++) {
          for (let dy = -pad; dy <= pad; dy++) {
            const x = cx + dx;
            const y = cy + dy;
            const osmKey = `osm/${z}/${x}/${y}`;
            if (!tileKeys.has(osmKey)) {
              tileKeys.add(osmKey);
              urls.push(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
            }
            if (z <= 14) {
              const topoKey = `topo/${z}/${x}/${y}`;
              if (!tileKeys.has(topoKey)) {
                tileKeys.add(topoKey);
                urls.push(`https://a.tile.opentopomap.org/${z}/${x}/${y}.png`);
              }
            }
          }
        }
      }
    }
  }

  return urls;
}

export function formatPackageBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function computeElevationSummary(trails: TrailRoute[]): OfflineElevationSummary {
  if (trails.length === 1) {
    const t = trails[0];
    const pts =
      t.elevationProfile && t.elevationProfile.length > 0
        ? t.elevationProfile
        : [
            { distance: 0, altitude: Math.max(1200, t.maxElevationM - 250) },
            { distance: t.distanceKm, altitude: t.maxElevationM },
          ];
    const altitudes = pts.map((p) => p.altitude);
    const minAlt = Math.min(...altitudes);
    const maxAlt = Math.max(...altitudes, t.maxElevationM);
    const startAlt = pts[0].altitude;
    return {
      startAltitudeM: startAlt,
      maxAltitudeM: maxAlt,
      minAltitudeM: minAlt,
      gainM: Math.max(0, maxAlt - minAlt),
      totalDistanceKm: t.distanceKm,
      points: pts,
    };
  }

  // All-Trails Bundle summary
  const allAlts = trails.flatMap((t) =>
    t.elevationProfile?.map((p) => p.altitude) ?? [t.maxElevationM]
  );
  const minAlt = Math.min(...allAlts);
  const maxAlt = Math.max(...allAlts);
  const totalDist = Number(
    trails.reduce((acc, t) => acc + t.distanceKm, 0).toFixed(1)
  );
  return {
    startAltitudeM: minAlt,
    maxAltitudeM: maxAlt,
    minAltitudeM: minAlt,
    gainM: Math.max(0, maxAlt - minAlt),
    totalDistanceKm: totalDist,
    points: [
      { distance: 0, altitude: minAlt },
      { distance: Math.round(totalDist * 0.25), altitude: Math.round((minAlt + maxAlt) * 0.48) },
      { distance: Math.round(totalDist * 0.55), altitude: Math.round((minAlt + maxAlt) * 0.56) },
      { distance: Math.round(totalDist * 0.8), altitude: 1916 },
      { distance: totalDist, altitude: maxAlt },
    ],
  };
}

export function buildTrailsGpxXml(trails: TrailRoute[]): string {
  const tracks = trails
    .map((trail) => {
      const trkpts = trail.coordinates
        .map(([lat, lng], idx) => {
          const elev =
            trail.elevationProfile?.[
              Math.min(
                idx,
                Math.max(0, (trail.elevationProfile?.length || 1) - 1)
              )
            ]?.altitude ?? trail.maxElevationM;
          return `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${elev}</ele></trkpt>`;
        })
        .join('\n');
      return `  <trk>\n    <name>${trail.name.replace(/&/g, '&amp;')}</name>\n    <trkseg>\n${trkpts}\n    </trkseg>\n  </trk>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="CamGo Cameron Highlands">\n${tracks}\n</gpx>`;
}

export function estimateTrailOfflinePackage(
  selectionId: string
): OfflineTrailPackageEstimate {
  const isBundle = selectionId === ALL_TRAILS_BUNDLE_ID;
  const matched = isBundle
    ? HIGHLAND_CORE_TRAILS
    : HIGHLAND_CORE_TRAILS.filter((t) => t.id === selectionId);
  const trails = matched.length > 0 ? matched : [HIGHLAND_CORE_TRAILS[0]];

  const featureCollection = buildTrailsFeatureCollection(trails);
  const gpxXml = buildTrailsGpxXml(trails);
  const geoJsonBytes = new TextEncoder().encode(
    JSON.stringify(featureCollection) + gpxXml
  ).length;

  const tileUrls = buildTrailCorridorTileUrls(trails);
  const AVG_TILE_BYTES = 24 * 1024; // ~24 KB avg raster/topo tile
  const estimatedTotalBytes = tileUrls.length * AVG_TILE_BYTES + geoJsonBytes;

  const elevationSummary = computeElevationSummary(trails);
  const single = trails.length === 1 ? trails[0] : null;

  return {
    selectionId: isBundle ? ALL_TRAILS_BUNDLE_ID : trails[0].id,
    label: single
      ? single.name
      : `All Cameron Highlands Trails Bundle (${trails.length} Trails)`,
    subLabel: single
      ? single.location
      : 'Brinchang, Tanah Rata, Irau, Berembun, Jasar, Siku & Waterfalls',
    trailCount: trails.length,
    trailIds: trails.map((t) => t.id),
    tileUrls,
    tileCount: tileUrls.length,
    geoJsonBytes,
    estimatedTotalBytes,
    formattedSize: formatPackageBytes(estimatedTotalBytes),
    elevationSummary,
    difficultySummary: single ? single.difficulty : 'Easy – Extreme',
    estDurationSummary: single ? single.estDurationHrs : '0.5 – 4.5 hrs',
  };
}

export function loadSavedOfflinePackagesMap(): Record<
  string,
  SavedOfflineTrailPackage
> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(OFFLINE_TRAILS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SavedOfflineTrailPackage>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isTrailSelectionSavedOffline(
  selectionId: string,
  savedMap: Record<string, SavedOfflineTrailPackage>
): boolean {
  if (savedMap[selectionId]) return true;
  const bundle = savedMap[ALL_TRAILS_BUNDLE_ID];
  if (
    selectionId !== ALL_TRAILS_BUNDLE_ID &&
    bundle &&
    Array.isArray(bundle.trailIds) &&
    bundle.trailIds.includes(selectionId)
  ) {
    return true;
  }
  return false;
}

export async function getAllSavedOfflinePackagesFromIdb(): Promise<
  Record<string, SavedOfflineTrailPackage>
> {
  const local = loadSavedOfflinePackagesMap();
  try {
    const db = await getTelemetryDb();
    if (!db.objectStoreNames.contains(STORE_OFFLINE_TRAIL_PACKAGES)) {
      return local;
    }
    const items = (await db.getAll(
      STORE_OFFLINE_TRAIL_PACKAGES
    )) as SavedOfflineTrailPackage[];
    if (!items.length) return local;
    const merged: Record<string, SavedOfflineTrailPackage> = { ...local };
    for (const item of items) {
      if (item && item.id) {
        merged[item.id] = item;
      }
    }
    return merged;
  } catch {
    return local;
  }
}

export async function downloadTrailOfflinePackage(
  selectionId: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<SavedOfflineTrailPackage> {
  const estimate = estimateTrailOfflinePackage(selectionId);
  const trails = HIGHLAND_CORE_TRAILS.filter((t) =>
    estimate.trailIds.includes(t.id)
  );

  onProgress?.(5, 'Building GeoJSON & GPX coordinates...');

  const geoJson = buildTrailsFeatureCollection(trails);
  const gpxXml = buildTrailsGpxXml(trails);

  const cachedMetaSummary: SavedOfflineTrailPackage = {
    id: estimate.selectionId,
    label: estimate.label,
    trailIds: estimate.trailIds,
    tileCount: estimate.tileCount,
    cachedTileCount: 0,
    geoJsonBytes: estimate.geoJsonBytes,
    estimatedTotalBytes: estimate.estimatedTotalBytes,
    downloadedAt: new Date().toISOString(),
    elevationSummary: estimate.elevationSummary,
  };

  // Persist GeoJSON + GPX in IndexedDB immediately so offline vector path works even if zero tiles fetched
  try {
    const db = await getTelemetryDb();
    if (db.objectStoreNames.contains(STORE_OFFLINE_TRAIL_PACKAGES)) {
      await db.put(STORE_OFFLINE_TRAIL_PACKAGES, {
        ...cachedMetaSummary,
        geoJson,
        gpxXml,
      });
    }
  } catch {
    // IndexedDB unavailable
  }

  onProgress?.(15, `Caching ${estimate.tileCount} offline map tiles...`);

  let cachedTileCount = 0;
  if (typeof window !== 'undefined' && 'caches' in window && estimate.tileUrls.length > 0) {
    try {
      const cache = await caches.open(OFFLINE_TILE_CACHE_NAME);
      const urls = estimate.tileUrls;
      const BATCH_SIZE = 6;

      for (let i = 0; i < urls.length; i += BATCH_SIZE) {
        const batch = urls.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (url) => {
            try {
              const existing = await cache.match(url);
              if (existing) {
                cachedTileCount += 1;
                return;
              }
              const resp = await fetch(url, { mode: 'cors' }).catch(() =>
                fetch(url, { mode: 'no-cors' })
              );
              if (resp && (resp.ok || resp.type === 'opaque')) {
                await cache.put(url, resp.clone());
                cachedTileCount += 1;
              }
            } catch {
              // Skip unreachable tile gracefully so batch completes offline/throttled
            }
          })
        );

        const done = Math.min(urls.length, i + BATCH_SIZE);
        const pct = 15 + Math.round((done / urls.length) * 80);
        onProgress?.(
          pct,
          `Caching map tiles (${done}/${urls.length})...`
        );
      }
    } catch {
      // CacheStorage warning - GeoJSON/GPX still saved offline
    }
  } else {
    onProgress?.(90, 'Saving GeoJSON & elevation telemetry...');
  }

  const finalRecord: SavedOfflineTrailPackage = {
    ...cachedMetaSummary,
    cachedTileCount,
    downloadedAt: new Date().toISOString(),
  };

  // Update IndexedDB with final cached tile count
  try {
    const db = await getTelemetryDb();
    if (db.objectStoreNames.contains(STORE_OFFLINE_TRAIL_PACKAGES)) {
      await db.put(STORE_OFFLINE_TRAIL_PACKAGES, {
        ...finalRecord,
        geoJson,
        gpxXml,
      });
    }
  } catch {
    // Ignore IDB update error
  }

  // Save compact summary + GeoJSON in localStorage (skipping giant payloads cleanly if full)
  if (typeof window !== 'undefined') {
    try {
      const prevMap = loadSavedOfflinePackagesMap();
      const nextMap: Record<string, SavedOfflineTrailPackage> = {
        ...prevMap,
        [finalRecord.id]: {
          ...finalRecord,
          // Store full GeoJSON in localStorage for single trails; IDB holds bundle GeoJSON to stay well within 5MB quota
          geoJson: estimate.trailCount <= 3 ? geoJson : undefined,
        },
      };
      localStorage.setItem(OFFLINE_TRAILS_STORAGE_KEY, JSON.stringify(nextMap));
      window.dispatchEvent(
        new CustomEvent(OFFLINE_TRAILS_UPDATED_EVENT, { detail: nextMap })
      );
    } catch {
      // Fallback storing metadata without GeoJSON in localStorage
      try {
        const prevMap = loadSavedOfflinePackagesMap();
        prevMap[finalRecord.id] = finalRecord;
        localStorage.setItem(OFFLINE_TRAILS_STORAGE_KEY, JSON.stringify(prevMap));
        window.dispatchEvent(
          new CustomEvent(OFFLINE_TRAILS_UPDATED_EVENT, { detail: prevMap })
        );
      } catch {
        // Ignore quota error
      }
    }
  }

  onProgress?.(100, 'Saved Offline ✓');
  return finalRecord;
}
