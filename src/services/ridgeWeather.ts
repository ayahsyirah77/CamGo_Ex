/**
 * Elevation-aware Live Ridge Weather service powered by Open-Meteo (zero API key).
 * Uses the highest ridge coordinates of the selected Cameron Highlands trail,
 * caches responses offline in localStorage, and computes automated trail risk advisories.
 */

import { CAMERON_TRAILS } from '../data/trailsData';
import { bearingToCompass } from '../utils/geoFormat';

export const RIDGE_WEATHER_CACHE_KEY = 'camgo_ridge_weather_cache_v2';
export const RIDGE_STALE_MS = 30 * 60 * 1000; // 30 minutes -> OFFLINE CACHED badge
export const RIDGE_FRESH_MS = 10 * 60 * 1000; // 10 minutes client reuse

export interface RidgePoint {
  id: string;
  label: string;
  lat: number;
  lng: number;
  elevationM: number;
  isOverallDefault?: boolean;
}

export type TrailAdvisoryLevel = 'SAFE' | 'CAUTION' | 'DANGER';
export type PressureTrend = 'up' | 'flat' | 'down';

export interface RidgeWeatherData {
  point: RidgePoint;
  tempC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  windDirectionDeg: number;
  windCardinal: string;
  humidityPct: number;
  visibilityKm: number;
  visibilityLabelEn: string;
  visibilityLabelBm: string;
  pressureHpa: number;
  pressureTrend: PressureTrend;
  pressureTrendSymbol: '↑' | '→' | '↓';
  rainProbabilityPct: number;
  precipitationMmH: number;
  precipitation24hMm?: number;
  weatherCode: number;
  conditionEn: string;
  conditionBm: string;
  fetchedAtMs: number;
  fetchedAtIso: string;
  isOfflineCached: boolean;
  isThunderstorm: boolean;
  advisory: TrailRiskAdvisory;
}

export interface TrailRiskAdvisory {
  level: TrailAdvisoryLevel;
  headlineEn: string;
  headlineBm: string;
  reasonsEn: string[];
  reasonsBm: string[];
}

/**
 * Curated weather reference coordinates:
 * - `all`: Central Cameron Highlands (Tanah Rata / Brinchang) for overall default weather
 * - Named peaks: highest ridge coordinates for trail-specific elevation-aware weather
 */
export const RIDGE_FALLBACK_POINTS: Record<string, RidgePoint> = {
  all: {
    id: 'all',
    label: 'Cameron Highlands (Tanah Rata / Brinchang)',
    lat: 4.482,
    lng: 101.382,
    elevationM: 1480,
    isOverallDefault: true,
  },
  irau: {
    id: 'trail-14',
    label: 'Gunung Irau Summit',
    lat: 4.5326,
    lng: 101.3665,
    elevationM: 2110,
  },
  brinchang: {
    id: 'trail-1',
    label: 'Gunung Brinchang Summit',
    lat: 4.5184,
    lng: 101.3838,
    elevationM: 2032,
  },
  berembun: {
    id: 'trail-7',
    label: 'Gunung Berembun Ridge',
    lat: 4.4806,
    lng: 101.4014,
    elevationM: 1840,
  },
  jasar: {
    id: 'trail-10',
    label: 'Gunung Jasar / Coral Hills',
    lat: 4.482,
    lng: 101.3669,
    elevationM: 1696,
  },
  siku: {
    id: 'trail-15',
    label: 'Gunung Siku Summit',
    lat: 4.6156,
    lng: 101.3986,
    elevationM: 1916,
  },
};

/**
 * Resolves overall Cameron Highlands weather by default (`all` / empty),
 * or the highest ridge coordinates for a specifically selected trail.
 */
export function getHighestRidgePointForTrail(trailIdOrName?: string | null): RidgePoint {
  if (!trailIdOrName || trailIdOrName === 'all') {
    return RIDGE_FALLBACK_POINTS.all;
  }

  const normalized = trailIdOrName.toLowerCase();
  const matched = CAMERON_TRAILS.find(
    (t) =>
      t.id.toLowerCase() === normalized ||
      t.name.toLowerCase() === normalized ||
      normalized.includes(t.name.toLowerCase()) ||
      (t.peakName && normalized.includes(t.peakName.toLowerCase()))
  );

  if (matched) {
    const peak = matched.peakCoordinates || matched.coordinates[matched.coordinates.length - 1];
    const maxProfileAlt = matched.elevationProfile?.reduce(
      (max, p) => (p.altitude > max ? p.altitude : max),
      matched.maxElevationM || 1500
    );
    return {
      id: matched.id,
      label: matched.peakName || matched.name,
      lat: peak[0],
      lng: peak[1],
      elevationM: maxProfileAlt || matched.maxElevationM || 1500,
    };
  }

  if (normalized.includes('irau') || normalized.includes('mossy')) return RIDGE_FALLBACK_POINTS.irau;
  if (normalized.includes('brinchang')) return RIDGE_FALLBACK_POINTS.brinchang;
  if (normalized.includes('berembun')) return RIDGE_FALLBACK_POINTS.berembun;
  if (normalized.includes('jasar') || normalized.includes('coral')) return RIDGE_FALLBACK_POINTS.jasar;
  if (normalized.includes('siku')) return RIDGE_FALLBACK_POINTS.siku;

  return RIDGE_FALLBACK_POINTS.all;
}

function decodeWmoCode(code: number): { en: string; bm: string; isThunder: boolean } {
  if (code === 0) return { en: 'Clear Ridge', bm: 'Cerah', isThunder: false };
  if (code === 1 || code === 2) return { en: 'Partly Cloudy', bm: 'Berawan', isThunder: false };
  if (code === 3) return { en: 'Overcast / Cool', bm: 'Mendung / Sejuk', isThunder: false };
  if (code === 45 || code === 48) return { en: 'Ridge Fog / Mist', bm: 'Kabus Tebal', isThunder: false };
  if (code >= 51 && code <= 57) return { en: 'Light Drizzle', bm: 'Hujan Renyai', isThunder: false };
  if (code >= 61 && code <= 65) return { en: 'Steady Rain', bm: 'Hujan Sederhana', isThunder: false };
  if (code >= 66 && code <= 67) return { en: 'Cold Rain', bm: 'Hujan Sejuk', isThunder: false };
  if (code >= 80 && code <= 82) return { en: 'Passing Showers', bm: 'Hujan Sekejap', isThunder: false };
  if (code === 95 || code === 96 || code === 99) {
    return { en: 'Thunderstorm', bm: 'Ribut Petir', isThunder: true };
  }
  return { en: 'Cool / Mist', bm: 'Sejuk / Kabus', isThunder: false };
}

export function getVisibilityLabel(visKm: number): { en: string; bm: string } {
  if (visKm < 1) return { en: 'Dense Fog <1 km', bm: 'Kabus Sangat Tebal' };
  if (visKm < 5) return { en: 'Foggy <5 km', bm: 'Kabus / Rendah' };
  if (visKm <= 10) return { en: 'Hazy 5–10 km', bm: 'Jerebu / Berkabut' };
  return { en: 'Clear >10 km', bm: 'Jelas >10 km' };
}

/**
 * Evaluates automated trail safety advisory based on highland ridge conditions.
 */
export function evaluateTrailRiskAdvisory(input: {
  weatherCode: number;
  windGustsKmh: number;
  visibilityKm: number;
  rainProbabilityPct: number;
  feelsLikeC: number;
}): TrailRiskAdvisory {
  const dangerReasonsEn: string[] = [];
  const dangerReasonsBm: string[] = [];
  const cautionReasonsEn: string[] = [];
  const cautionReasonsBm: string[] = [];

  if ([95, 96, 99].includes(input.weatherCode)) {
    dangerReasonsEn.push('Active Thunderstorm');
    dangerReasonsBm.push('Ribut Petir Aktif');
  }
  if (input.windGustsKmh > 40) {
    dangerReasonsEn.push(`Extreme wind gusts (${Math.round(input.windGustsKmh)} km/h)`);
    dangerReasonsBm.push(`Tiupan angin kencang (${Math.round(input.windGustsKmh)} km/j)`);
  }
  if (input.visibilityKm < 1) {
    dangerReasonsEn.push(`Dense summit fog (${input.visibilityKm.toFixed(1)} km vis)`);
    dangerReasonsBm.push(`Kabus sangat tebal (${input.visibilityKm.toFixed(1)} km)`);
  }

  if (dangerReasonsEn.length > 0) {
    return {
      level: 'DANGER',
      headlineEn: 'DANGER — Suspend Summit Ascents & Shelter',
      headlineBm: 'BAHAYA — Tangguh Pendakian & Berlindung',
      reasonsEn: dangerReasonsEn,
      reasonsBm: dangerReasonsBm,
    };
  }

  if (input.rainProbabilityPct >= 50) {
    cautionReasonsEn.push(`High rain risk (${Math.round(input.rainProbabilityPct)}%)`);
    cautionReasonsBm.push(`Risiko hujan tinggi (${Math.round(input.rainProbabilityPct)}%)`);
  }
  if (input.visibilityKm >= 1 && input.visibilityKm < 5) {
    cautionReasonsEn.push(`Low fog visibility (${input.visibilityKm.toFixed(1)} km)`);
    cautionReasonsBm.push(`Penglihatan rendah (${input.visibilityKm.toFixed(1)} km)`);
  }
  if (input.windGustsKmh >= 25 && input.windGustsKmh <= 40) {
    cautionReasonsEn.push(`Strong ridge gusts (${Math.round(input.windGustsKmh)} km/h)`);
    cautionReasonsBm.push(`Angin permatang kuat (${Math.round(input.windGustsKmh)} km/j)`);
  }
  if (input.feelsLikeC <= 14) {
    cautionReasonsEn.push(`Hypothermia chill (Feels ${Math.round(input.feelsLikeC)}°C)`);
    cautionReasonsBm.push(`Risiko sejuk melampau (Rasa ${Math.round(input.feelsLikeC)}°C)`);
  }

  if (cautionReasonsEn.length > 0) {
    return {
      level: 'CAUTION',
      headlineEn: 'CAUTION — Slippery Roots & Ridge Exposure',
      headlineBm: 'WASPADA — Akar Licin & Permatang Terdedah',
      reasonsEn: cautionReasonsEn,
      reasonsBm: cautionReasonsBm,
    };
  }

  return {
    level: 'SAFE',
    headlineEn: 'SAFE — Favourable Highland Trail Conditions',
    headlineBm: 'SELAMAT — Keadaan Laluan Baik',
    reasonsEn: ['Clear weather & manageable ridge winds'],
    reasonsBm: ['Cuaca baik & angin sederhana'],
  };
}

function readWeatherCache(): Record<string, RidgeWeatherData> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(RIDGE_WEATHER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeWeatherCache(map: Record<string, RidgeWeatherData>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RIDGE_WEATHER_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Non-fatal storage quota error
  }
}

function cacheKeyForPoint(point: RidgePoint): string {
  return `${point.lat.toFixed(2)}_${point.lng.toFixed(2)}_${Math.round(point.elevationM / 50) * 50}`;
}

/**
 * Synchronously reads the most relevant cached RidgeWeatherData from localStorage
 * without triggering any network request (for offline mud-risk & exposure gauges).
 */
export function readCachedRidgeWeather(trailIdOrName?: string | null): RidgeWeatherData | null {
  const cache = readWeatherCache();
  const point = getHighestRidgePointForTrail(trailIdOrName);
  const direct = cache[cacheKeyForPoint(point)];
  if (direct) return direct;
  const fallbackAll = cache[cacheKeyForPoint(RIDGE_FALLBACK_POINTS.all)];
  if (fallbackAll) return fallbackAll;
  const entries = Object.values(cache);
  if (!entries.length) return null;
  return entries.sort((a, b) => (b.fetchedAtMs || 0) - (a.fetchedAtMs || 0))[0] || null;
}

/**
 * Fetches elevation-aware ridge weather from Open-Meteo (zero API key) with
 * offline localStorage fallback and 30-min stale flagging.
 */
export async function fetchRidgeWeather(
  point: RidgePoint,
  force = false
): Promise<RidgeWeatherData | null> {
  const key = cacheKeyForPoint(point);
  const cache = readWeatherCache();
  const cached = cache[key];
  const nowMs = Date.now();

  if (!force && cached && nowMs - cached.fetchedAtMs < RIDGE_FRESH_MS) {
    return {
      ...cached,
      point,
      isOfflineCached: nowMs - cached.fetchedAtMs > RIDGE_STALE_MS,
    };
  }

  // If device is offline, serve cached data flagged as offline cached
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (cached) {
      return {
        ...cached,
        point,
        isOfflineCached: true,
      };
    }
    return null;
  }

  try {
    const params = new URLSearchParams({
      latitude: point.lat.toFixed(4),
      longitude: point.lng.toFixed(4),
      elevation: String(Math.round(point.elevationM)),
      current:
        'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
      hourly: 'visibility,precipitation_probability,surface_pressure,precipitation',
      past_days: '1',
      forecast_days: '1',
      timezone: 'Asia/Kuala_Lumpur',
    });

    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    const cur = json?.current || {};
    const hourlyTimes: string[] = Array.isArray(json?.hourly?.time) ? json.hourly.time : [];
    const hourlyVis: number[] = Array.isArray(json?.hourly?.visibility) ? json.hourly.visibility : [];
    const hourlyPrecipProb: number[] = Array.isArray(json?.hourly?.precipitation_probability)
      ? json.hourly.precipitation_probability
      : [];
    const hourlyPressure: number[] = Array.isArray(json?.hourly?.surface_pressure)
      ? json.hourly.surface_pressure
      : [];
    const hourlyPrecipMm: number[] = Array.isArray(json?.hourly?.precipitation)
      ? json.hourly.precipitation
      : [];

    // Locate current hour index in hourly series
    let hourIdx = 0;
    const curHourPrefix = typeof cur.time === 'string' ? cur.time.slice(0, 13) : '';
    if (curHourPrefix && hourlyTimes.length > 0) {
      const idx = hourlyTimes.findIndex((t) => t.startsWith(curHourPrefix));
      if (idx >= 0) hourIdx = idx;
    }

    const tempC = Number.isFinite(cur.temperature_2m) ? Math.round(cur.temperature_2m) : 18;
    const rawApparent = Number.isFinite(cur.apparent_temperature)
      ? cur.apparent_temperature
      : tempC;
    const windSpeedKmh = Number.isFinite(cur.wind_speed_10m)
      ? Math.round(cur.wind_speed_10m)
      : 12;
    const windGustsKmh = Number.isFinite(cur.wind_gusts_10m)
      ? Math.round(cur.wind_gusts_10m)
      : Math.round(windSpeedKmh * 1.45);
    const windDirectionDeg = Number.isFinite(cur.wind_direction_10m)
      ? Math.round(cur.wind_direction_10m)
      : 45;
    const humidityPct = Number.isFinite(cur.relative_humidity_2m)
      ? Math.round(cur.relative_humidity_2m)
      : 88;
    const precipitationMmH = Number.isFinite(cur.precipitation)
      ? Number(cur.precipitation.toFixed(1))
      : 0;
    const weatherCode = Number.isFinite(cur.weather_code) ? Number(cur.weather_code) : 3;

    // Visibility comes in meters from Open-Meteo; clamp nicely for ridge realism
    const visMeters =
      typeof hourlyVis[hourIdx] === 'number' && Number.isFinite(hourlyVis[hourIdx])
        ? hourlyVis[hourIdx]
        : weatherCode === 45 || weatherCode === 48
        ? 1800
        : humidityPct > 92
        ? 4200
        : 12000;
    const visibilityKm = Number(Math.max(0.2, Math.min(30, visMeters / 1000)).toFixed(1));

    const pressureHpa = Number.isFinite(cur.pressure_msl)
      ? Math.round(cur.pressure_msl)
      : Number.isFinite(cur.surface_pressure)
      ? Math.round(cur.surface_pressure)
      : 1012;

    // Compute pressure trend comparing current hour against 3 hours prior (or next if hourIdx < 3)
    let pressureTrend: PressureTrend = 'flat';
    if (hourlyPressure.length > 3) {
      const refIdx = hourIdx >= 3 ? hourIdx - 3 : Math.min(hourlyPressure.length - 1, hourIdx + 3);
      const diff =
        hourIdx >= 3
          ? (hourlyPressure[hourIdx] ?? pressureHpa) - (hourlyPressure[refIdx] ?? pressureHpa)
          : (hourlyPressure[refIdx] ?? pressureHpa) - (hourlyPressure[hourIdx] ?? pressureHpa);
      if (diff > 1.2) pressureTrend = 'up';
      else if (diff < -1.2) pressureTrend = 'down';
    }
    const pressureTrendSymbol: '↑' | '→' | '↓' =
      pressureTrend === 'up' ? '↑' : pressureTrend === 'down' ? '↓' : '→';

    const rainProbabilityPct =
      typeof hourlyPrecipProb[hourIdx] === 'number' && Number.isFinite(hourlyPrecipProb[hourIdx])
        ? Math.round(hourlyPrecipProb[hourIdx])
        : precipitationMmH > 0
        ? 80
        : 15;

    // Subtle wind-chill adjustment if apparent_temperature looks higher than ambient in cool wind
    const windChillAdj =
      windSpeedKmh >= 10 && tempC <= 20 ? -Math.min(4, (windSpeedKmh - 8) * 0.14) : 0;
    const feelsLikeC = Math.round(Math.min(rawApparent, tempC + windChillAdj));

    const wmo = decodeWmoCode(weatherCode);
    const visMeta = getVisibilityLabel(visibilityKm);
    const advisory = evaluateTrailRiskAdvisory({
      weatherCode,
      windGustsKmh,
      visibilityKm,
      rainProbabilityPct,
      feelsLikeC,
    });

    // Sum trailing 24 hours of precipitation (mm) up to current hour index
    let precipitation24hMm = 0;
    if (hourlyPrecipMm.length > 0) {
      const startIdx = Math.max(0, hourIdx - 23);
      for (let i = startIdx; i <= hourIdx && i < hourlyPrecipMm.length; i++) {
        const v = Number(hourlyPrecipMm[i]);
        if (Number.isFinite(v) && v > 0) precipitation24hMm += v;
      }
      precipitation24hMm = Number(precipitation24hMm.toFixed(1));
    } else {
      precipitation24hMm = Number((precipitationMmH * 2).toFixed(1));
    }

    const result: RidgeWeatherData = {
      point,
      tempC,
      feelsLikeC,
      windSpeedKmh,
      windGustsKmh,
      windDirectionDeg,
      windCardinal: bearingToCompass(windDirectionDeg),
      humidityPct,
      visibilityKm,
      visibilityLabelEn: visMeta.en,
      visibilityLabelBm: visMeta.bm,
      pressureHpa,
      pressureTrend,
      pressureTrendSymbol,
      rainProbabilityPct,
      precipitationMmH,
      precipitation24hMm,
      weatherCode,
      conditionEn: wmo.en,
      conditionBm: wmo.bm,
      fetchedAtMs: nowMs,
      fetchedAtIso: new Date(nowMs).toISOString(),
      isOfflineCached: false,
      isThunderstorm: wmo.isThunder,
      advisory,
    };

    cache[key] = result;
    writeWeatherCache(cache);
    return result;
  } catch {
    if (cached) {
      return {
        ...cached,
        point,
        isOfflineCached: true,
      };
    }
    return null;
  }
}

/**
 * Formats "Last Updated: HH:MM (X min ago)" badge text.
 */
export function formatWeatherAgeBadge(fetchedAtMs: number, nowMs = Date.now()): string {
  const dt = new Date(fetchedAtMs);
  const hhmm = dt.toLocaleTimeString('en-MY', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const mins = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 60000));
  return `${hhmm} (${mins} min ago)`;
}
