import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Download,
  Map as MapIcon,
  Smartphone,
} from 'lucide-react';
import { TrailRoute } from '../data/trailsData';
import {
  bearingToCompass,
  computeBearingDegrees,
  computeTrailDeviationMeters,
  formatDistanceCompact,
  haversineDistanceMeters,
} from '../utils/geoFormat';
import { Language } from '../types';

export const OFFLINE_TOPO_CACHE_NAME = 'camgo-offline-topo-tiles-v1';

function latLngToTileXY(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

function getTrailTileUrls(trail: TrailRoute, zooms: number[] = [13, 14]): string[] {
  const coords = trail.coordinates || [];
  if (coords.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  coords.forEach(([lat, lng]) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  });

  const urls = new Set<string>();
  zooms.forEach((z) => {
    const tMin = latLngToTileXY(maxLat, minLng, z);
    const tMax = latLngToTileXY(minLat, maxLng, z);
    for (let x = tMin.x - 1; x <= tMax.x + 1; x++) {
      for (let y = tMin.y - 1; y <= tMax.y + 1; y++) {
        urls.add(`https://a.tile.opentopomap.org/${z}/${x}/${y}.png`);
      }
    }
  });
  return Array.from(urls).slice(0, 32);
}

function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

function playOffTrailAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Non-fatal if autoplay audio blocked
  }
}

interface HikerSafetySafeguardsBarProps {
  mode: 'prehike' | 'active';
  trail: TrailRoute;
  currentLat?: number | null;
  currentLng?: number | null;
  hasRealGpsFix?: boolean;
  wakeLockSupported?: boolean;
  wakeLockActive?: boolean;
  language: Language;
}

export const HikerSafetySafeguardsBar: React.FC<HikerSafetySafeguardsBarProps> = ({
  mode,
  trail,
  currentLat,
  currentLng,
  hasRealGpsFix = false,
  wakeLockSupported = false,
  wakeLockActive = false,
  language,
}) => {
  const isIosSafari = useMemo(() => detectIosSafari(), []);
  const tileUrls = useMemo(() => getTrailTileUrls(trail, [13, 14]), [trail.id]);

  // Offline tile cache status
  const [tilesReady, setTilesReady] = useState<boolean>(false);
  const [tileCount, setTileCount] = useState<number>(0);
  const [cachingTiles, setCachingTiles] = useState<boolean>(false);
  const [cacheError, setCacheError] = useState<string | null>(null);

  // Device orientation compass heading + manual fallback
  const [compassOpen, setCompassOpen] = useState<boolean>(false);
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const [manualHeading, setManualHeading] = useState<number>(0);

  // Hiker-side Off-Trail Geofence (>50m for >3 consecutive min)
  const offTrailSinceRef = useRef<number | null>(null);
  const lastAlertPlayedRef = useRef<number>(0);
  const [offTrailWarning, setOffTrailWarning] = useState<{
    deviationM: number;
    durationMin: number;
    confirmed: boolean;
  } | null>(null);

  // Check Cache Storage for existing OpenTopoMap tiles of selected trail
  useEffect(() => {
    let cancelled = false;
    const checkCache = async () => {
      if (typeof window === 'undefined' || !('caches' in window) || tileUrls.length === 0) {
        if (!cancelled) {
          setTilesReady(false);
          setTileCount(0);
        }
        return;
      }
      try {
        const cache = await caches.open(OFFLINE_TOPO_CACHE_NAME);
        const matches = await Promise.all(tileUrls.map((u) => cache.match(u)));
        const hitCount = matches.filter(Boolean).length;
        if (!cancelled) {
          setTileCount(hitCount);
          setTilesReady(hitCount >= Math.min(4, tileUrls.length));
        }
      } catch {
        if (!cancelled) {
          setTilesReady(false);
          setTileCount(0);
        }
      }
    };
    void checkCache();
    return () => {
      cancelled = true;
    };
  }, [tileUrls]);

  const handleCacheTrailTiles = async () => {
    if (typeof window === 'undefined' || !('caches' in window)) {
      setCacheError('Cache Storage unsupported on this browser.');
      return;
    }
    setCachingTiles(true);
    setCacheError(null);
    try {
      const cache = await caches.open(OFFLINE_TOPO_CACHE_NAME);
      let cached = 0;
      for (const url of tileUrls) {
        try {
          const existing = await cache.match(url);
          if (existing) {
            cached += 1;
            continue;
          }
          const resp = await fetch(url, { mode: 'no-cors' });
          await cache.put(url, resp);
          cached += 1;
        } catch {
          // Skip individual failed tile cleanly
        }
      }
      setTileCount(cached);
      setTilesReady(cached >= Math.min(4, tileUrls.length));
      if (cached === 0) {
        setCacheError('Could not reach tile server. Check connection.');
      }
    } catch {
      setCacheError('Offline tile caching failed.');
    } finally {
      setCachingTiles(false);
    }
  };

  // DeviceOrientation listener when Retrace Compass is open
  useEffect(() => {
    if (!compassOpen || typeof window === 'undefined') return;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setDeviceHeading(webkitHeading);
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        setDeviceHeading((360 - ev.alpha) % 360);
      }
    };
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => window.removeEventListener('deviceorientation', onOrientation, true);
  }, [compassOpen]);

  // Off-trail deviation check during active hike
  useEffect(() => {
    if (
      mode !== 'active' ||
      !hasRealGpsFix ||
      typeof currentLat !== 'number' ||
      typeof currentLng !== 'number'
    ) {
      offTrailSinceRef.current = null;
      setOffTrailWarning(null);
      return;
    }

    const dev = computeTrailDeviationMeters(currentLat, currentLng, trail.coordinates);
    if (dev !== null && dev > 50) {
      const now = Date.now();
      if (offTrailSinceRef.current === null) {
        offTrailSinceRef.current = now;
      }
      const elapsedMs = now - offTrailSinceRef.current;
      const durationMin = Math.floor(elapsedMs / 60000);
      const confirmed = elapsedMs >= 3 * 60 * 1000;
      setOffTrailWarning({
        deviationM: Math.round(dev),
        durationMin,
        confirmed,
      });
      if (confirmed && now - lastAlertPlayedRef.current > 60 * 1000) {
        lastAlertPlayedRef.current = now;
        try {
          navigator.vibrate?.([220, 100, 220]);
        } catch {
          // Ignore unsupported vibrate
        }
        playOffTrailAlertChime();
      }
    } else {
      offTrailSinceRef.current = null;
      setOffTrailWarning(null);
    }
  }, [mode, hasRealGpsFix, currentLat, currentLng, trail.coordinates]);

  // Retrace to Trailhead bearing + distance
  const trailhead = trail.coordinates[0];
  const retraceLat =
    typeof currentLat === 'number' && Number.isFinite(currentLat) && hasRealGpsFix
      ? currentLat
      : trail.coordinates[trail.coordinates.length - 1]?.[0] || trailhead[0];
  const retraceLng =
    typeof currentLng === 'number' && Number.isFinite(currentLng) && hasRealGpsFix
      ? currentLng
      : trail.coordinates[trail.coordinates.length - 1]?.[1] || trailhead[1];

  const retraceDistanceM = haversineDistanceMeters(
    retraceLat,
    retraceLng,
    trailhead[0],
    trailhead[1]
  );
  const retraceBearingDeg = computeBearingDegrees(
    retraceLat,
    retraceLng,
    trailhead[0],
    trailhead[1]
  );
  const activeHeading = deviceHeading !== null ? deviceHeading : manualHeading;
  const arrowRotationDeg = (retraceBearingDeg - activeHeading + 360) % 360;

  return (
    <div className="space-y-2.5">
      {/* 1. iOS Keep-Awake Banner (shows on iOS Safari or when Wake Lock unsupported) */}
      {(isIosSafari || (!wakeLockSupported && mode === 'active')) && (
        <div className="px-3 py-2 rounded-xl bg-amber-950/55 border border-amber-500/45 text-amber-100 text-[11px] flex items-start gap-2">
          <Smartphone className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div className="min-w-0 leading-snug">
            <span className="font-bold">
              {language === 'bm' ? 'Mod Skrin Aktif (iOS): ' : 'iOS Keep-Awake Notice: '}
            </span>
            {wakeLockActive
              ? language === 'bm'
                ? 'Wake Lock aktif. Jangan kunci skrin atau tukar aplikasi untuk GPS berterusan.'
                : 'Screen Wake Lock active. Keep Safari open so live GPS tracking stays uninterrupted.'
              : language === 'bm'
              ? 'Tetapkan Auto-Lock iPhone ke "Never" (Tetapan → Paparan & Kecerahan) semasa mendaki.'
              : 'Set iPhone Auto-Lock to "Never" (Settings → Display & Brightness) while hiking so Safari keeps GPS alive.'}
          </div>
        </div>
      )}

      {/* 2. Offline Tile Verification Badge (Pre-Hike Screen) */}
      {mode === 'prehike' && (
        <div className="px-3 py-2.5 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            {tilesReady ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <MapIcon className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div
                className={`font-bold ${
                  tilesReady ? 'text-emerald-300' : 'text-amber-200'
                }`}
              >
                {tilesReady
                  ? language === 'bm'
                    ? 'Peta Luar Talian: Sedia ✓'
                    : 'Offline Map: Ready ✓'
                  : language === 'bm'
                  ? 'Jubin Peta Belum Disimpan'
                  : 'Map Tiles Not Cached'}
              </div>
              <div className="text-[10px] font-mono text-emerald-100/55">
                {tilesReady
                  ? `${tileCount}/${tileUrls.length} OpenTopoMap tiles cached`
                  : cacheError || 'Cache topo tiles before losing cell signal'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCacheTrailTiles()}
            disabled={cachingTiles}
            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Download className={`w-3.5 h-3.5 ${cachingTiles ? 'animate-bounce' : ''}`} />
            <span>
              {cachingTiles
                ? 'Caching...'
                : tilesReady
                ? 'Re-Cache'
                : 'Cache Trail Tiles'}
            </span>
          </button>
        </div>
      )}

      {/* 3. Active Off-Trail Geofence Drift Alert (>50m for >3 min) */}
      {mode === 'active' && offTrailWarning && (
        <div
          className={`px-3 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
            offTrailWarning.confirmed
              ? 'bg-orange-950/80 border-orange-400 text-orange-100 animate-pulse'
              : 'bg-amber-950/60 border-amber-500/50 text-amber-100'
          }`}
        >
          <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />
          <div className="min-w-0">
            <span className="font-black">
              {offTrailWarning.confirmed ? 'OFF-TRAIL ALERT: ' : 'Corridor Drift: '}
            </span>
            <span>
              {offTrailWarning.deviationM}m from {trail.name}
              {offTrailWarning.durationMin > 0
                ? ` (${offTrailWarning.durationMin}m)`
                : ''}
            </span>
          </div>
        </div>
      )}

      {/* 4. Offline "Retrace to Trailhead" SVG Compass Arrow */}
      {mode === 'active' && (
        <div className="rounded-xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
          <button
            type="button"
            onClick={() => setCompassOpen((v) => !v)}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-emerald-100 cursor-pointer hover:bg-[#102923]"
          >
            <span className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-emerald-400" />
              <span>
                {language === 'bm'
                  ? 'Kompas Balik ke Punca Laluan'
                  : 'Retrace to Trailhead Compass'}
              </span>
            </span>
            <span className="text-[11px] font-mono text-emerald-300">
              {formatDistanceCompact(retraceDistanceM)} · {Math.round(retraceBearingDeg)}°{' '}
              {bearingToCompass(retraceBearingDeg)}
            </span>
          </button>

          {compassOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-[#1a3a31] flex flex-col sm:flex-row items-center gap-4">
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center rounded-full bg-[#061411] border-2 border-emerald-500/40 shadow-inner">
                <svg
                  viewBox="0 0 100 100"
                  className="w-24 h-24"
                  style={{
                    transform: `rotate(${Math.round(arrowRotationDeg)}deg)`,
                    transition: 'transform 180ms ease-out',
                  }}
                >
                  <polygon points="50,10 62,56 50,48 38,56" fill="#10b981" />
                  <polygon points="50,90 60,54 50,60 40,54" fill="#334155" />
                  <circle cx="50" cy="50" r="5" fill="#ecfdf5" />
                </svg>
                <span className="absolute top-1 text-[9px] font-mono font-bold text-emerald-300">
                  TH
                </span>
              </div>

              <div className="flex-1 w-full space-y-2 text-[11px] font-mono text-emerald-100/80">
                <div className="flex items-center justify-between">
                  <span>Distance to Start:</span>
                  <strong className="text-white text-xs">
                    {formatDistanceCompact(retraceDistanceM)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>True Bearing:</span>
                  <strong className="text-emerald-300 text-xs">
                    {Math.round(retraceBearingDeg)}° {bearingToCompass(retraceBearingDeg)}
                  </strong>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-emerald-100/55">
                    <span>
                      {deviceHeading !== null
                        ? 'Live Device Compass Active'
                        : 'Manual Heading Fallback'}
                    </span>
                    <span>{Math.round(activeHeading)}°</span>
                  </div>
                  {deviceHeading === null && (
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={manualHeading}
                      onChange={(e) => setManualHeading(Number(e.target.value))}
                      className="w-full accent-emerald-500"
                      aria-label="Manual compass heading"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
