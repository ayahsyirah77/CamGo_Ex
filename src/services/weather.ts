import { WeatherData, WeatherForecastDay, Township } from '../types';

const TOWNSHIP_COORDS: Record<Township, { lat: number; lng: number; elevation: string }> = {
  'Tanah Rata': { lat: 4.4692, lng: 101.3761, elevation: '1,440m' },
  'Brinchang': { lat: 4.4914, lng: 101.3889, elevation: '1,540m' },
  'Kea Farm': { lat: 4.5085, lng: 101.4095, elevation: '1,610m' },
  'Tringkap': { lat: 4.5122, lng: 101.4239, elevation: '1,490m' },
  'Kuala Terla': { lat: 4.5306, lng: 101.4111, elevation: '1,320m' },
  'Kampung Raja': { lat: 4.5369, lng: 101.4053, elevation: '1,280m' },
  'Blue Valley': { lat: 4.5667, lng: 101.4000, elevation: '1,350m' },
  'Habu': { lat: 4.4518, lng: 101.3852, elevation: '1,210m' },
  'Ringlet': { lat: 4.4125, lng: 101.3847, elevation: '1,135m' },
  'Bertam Valley': { lat: 4.4167, lng: 101.4000, elevation: '1,080m' },
};

const WMO_MAPPING: Record<number, { condition: string; conditionBm: string }> = {
  0: { condition: 'Clear Sky', conditionBm: 'Langit Cerah' },
  1: { condition: 'Mainly Clear', conditionBm: 'Kebanyakannya Cerah' },
  2: { condition: 'Partly Cloudy', conditionBm: 'Separa Berawan' },
  3: { condition: 'Overcast', conditionBm: 'Mendung' },
  45: { condition: 'Foggy', conditionBm: 'Berkabus' },
  48: { condition: 'Depositing Rime Fog', conditionBm: 'Kabus Tebal' },
  51: { condition: 'Light Drizzle', conditionBm: 'Gerimis Ringan' },
  53: { condition: 'Moderate Drizzle', conditionBm: 'Gerimis Sederhana' },
  55: { condition: 'Dense Drizzle', conditionBm: 'Gerimis Lebat' },
  61: { condition: 'Slight Rain', conditionBm: 'Hujan Ringan' },
  63: { condition: 'Moderate Rain', conditionBm: 'Hujan Sederhana' },
  65: { condition: 'Heavy Rain', conditionBm: 'Hujan Lebat' },
  71: { condition: 'Slight Snow', conditionBm: 'Salji Ringan' },
  73: { condition: 'Moderate Snow', conditionBm: 'Salji Sederhana' },
  75: { condition: 'Heavy Snow', conditionBm: 'Salji Lebat' },
  77: { condition: 'Snow Grains', conditionBm: 'Butiran Salji' },
  80: { condition: 'Slight Showers', conditionBm: 'Hujan Renyai' },
  81: { condition: 'Moderate Showers', conditionBm: 'Hujan Sederhana' },
  82: { condition: 'Violent Showers', conditionBm: 'Hujan Sangat Lebat' },
  95: { condition: 'Thunderstorm', conditionBm: 'Ribut Petir' },
  96: { condition: 'Thunderstorm with Hail', conditionBm: 'Ribut Petir & Hujan Batu' },
  99: { condition: 'Heavy Thunderstorm with Hail', conditionBm: 'Ribut Petir Hebat & Hujan Batu' },
};

const getDayName = (dateStr: string, lang: 'en' | 'bm'): string => {
  const date = new Date(dateStr);
  const options: Intl.DateTimeFormatOptions = { weekday: 'short' };
  const day = date.toLocaleDateString('en-US', options);
  
  if (lang === 'bm') {
    const mapping: Record<string, string> = {
      'Mon': 'Isn',
      'Tue': 'Sel',
      'Wed': 'Rab',
      'Thu': 'Kha',
      'Fri': 'Jum',
      'Sat': 'Sab',
      'Sun': 'Ahad',
    };
    return mapping[day] || day;
  }
  return day;
};

export interface TrailSafetyStatus {
  isSafe: boolean;
  reason: string;
  reasonBm: string;
  severity: 'low' | 'moderate' | 'high' | 'critical';
  sunrise?: string;
  sunset?: string;
  forecast?: (WeatherForecastDay & { rainProbability?: number })[];
  currentWeather?: {
    temp: number;
    condition: string;
    conditionBm: string;
    windSpeed: number;
    rainProbability: number;
    weatherCode: number;
  };
}

function formatOpenMeteoClock(isoLocal: string | undefined, fallback: string): string {
  if (!isoLocal) return fallback;
  const timePart = isoLocal.split('T')[1];
  if (!timePart) return fallback;
  const [hStr, mStr] = timePart.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

const WEATHER_CACHE_KEY = 'camgo_openmeteo_weather_cache_v1';
const TRAIL_SAFETY_CACHE_KEY = 'camgo_openmeteo_trail_safety_cache_v1';
const RATE_LIMIT_COOLDOWN_KEY = 'camgo_openmeteo_cooldown_until_v1';
const WEATHER_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes
const DEFAULT_429_BACKOFF_MS = 10 * 60 * 1000; // 10 minutes
const MIN_429_BACKOFF_MS = 60 * 1000; // 1 minute
const MAX_429_BACKOFF_MS = 30 * 60 * 1000; // 30 minutes

interface CacheEnvelope<T> {
  timestamp: number;
  data: T;
}

let memoryWeatherCache: CacheEnvelope<WeatherData[]> | null = null;
let memoryTrailSafetyCache: CacheEnvelope<TrailSafetyStatus> | null = null;
let memoryCooldownUntil = 0;
let inFlightWeatherPromise: Promise<WeatherData[]> | null = null;
let inFlightTrailSafetyPromise: Promise<TrailSafetyStatus> | null = null;

function readStorageJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStorageJson<T>(key: string, value: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota/privacy failures
  }
}

function getCooldownUntil(): number {
  if (memoryCooldownUntil > Date.now()) {
    return memoryCooldownUntil;
  }
  const stored = readStorageJson<number>(RATE_LIMIT_COOLDOWN_KEY);
  if (typeof stored === 'number' && Number.isFinite(stored) && stored > Date.now()) {
    memoryCooldownUntil = stored;
    return stored;
  }
  return 0;
}

function setRateLimitCooldown(retryAfterHeader: string | null): void {
  let backoffMs = DEFAULT_429_BACKOFF_MS;
  if (retryAfterHeader) {
    const asSeconds = Number(retryAfterHeader.trim());
    if (Number.isFinite(asSeconds) && asSeconds > 0) {
      backoffMs = Math.min(MAX_429_BACKOFF_MS, Math.max(MIN_429_BACKOFF_MS, asSeconds * 1000));
    }
  }
  const until = Date.now() + backoffMs;
  memoryCooldownUntil = until;
  writeStorageJson(RATE_LIMIT_COOLDOWN_KEY, until);
}

function getCachedWeather(): { fresh: WeatherData[] | null; stale: WeatherData[] | null } {
  const candidate =
    memoryWeatherCache || readStorageJson<CacheEnvelope<WeatherData[]>>(WEATHER_CACHE_KEY);
  if (!candidate || !Array.isArray(candidate.data) || candidate.data.length === 0) {
    return { fresh: null, stale: null };
  }
  memoryWeatherCache = candidate;
  const isFresh = Date.now() - candidate.timestamp < WEATHER_CACHE_TTL_MS;
  return { fresh: isFresh ? candidate.data : null, stale: candidate.data };
}

function saveWeatherCache(data: WeatherData[]): void {
  const envelope: CacheEnvelope<WeatherData[]> = { timestamp: Date.now(), data };
  memoryWeatherCache = envelope;
  writeStorageJson(WEATHER_CACHE_KEY, envelope);
}

function getCachedTrailSafety(): {
  fresh: TrailSafetyStatus | null;
  stale: TrailSafetyStatus | null;
} {
  const candidate =
    memoryTrailSafetyCache ||
    readStorageJson<CacheEnvelope<TrailSafetyStatus>>(TRAIL_SAFETY_CACHE_KEY);
  if (!candidate || !candidate.data) {
    return { fresh: null, stale: null };
  }
  memoryTrailSafetyCache = candidate;
  const isFresh = Date.now() - candidate.timestamp < WEATHER_CACHE_TTL_MS;
  return { fresh: isFresh ? candidate.data : null, stale: candidate.data };
}

function saveTrailSafetyCache(data: TrailSafetyStatus): void {
  const envelope: CacheEnvelope<TrailSafetyStatus> = { timestamp: Date.now(), data };
  memoryTrailSafetyCache = envelope;
  writeStorageJson(TRAIL_SAFETY_CACHE_KEY, envelope);
}

function mapOpenMeteoEntryToWeatherData(item: any, township: Township): WeatherData | null {
  const current = item?.current;
  const daily = item?.daily;
  if (!current || !daily || !Array.isArray(daily.time)) return null;

  const mappedCondition = WMO_MAPPING[current.weather_code] || {
    condition: 'Clear',
    conditionBm: 'Cerah',
  };

  const forecast: WeatherForecastDay[] = daily.time
    .slice(0, 5)
    .map((time: string, i: number) => {
      const code = daily.weather_code?.[i] ?? current.weather_code;
      const dayCondition = WMO_MAPPING[code] || { condition: 'Clear', conditionBm: 'Cerah' };
      return {
        day: getDayName(time, 'en'),
        dayBm: getDayName(time, 'bm'),
        tempHigh: Math.round(daily.temperature_2m_max?.[i] ?? current.temperature_2m ?? 22),
        tempLow: Math.round(daily.temperature_2m_min?.[i] ?? 15),
        condition: dayCondition.condition,
        conditionBm: dayCondition.conditionBm,
      };
    });

  return {
    township,
    temp: Math.round(current.temperature_2m ?? 20),
    feelsLike: Math.round(current.apparent_temperature ?? current.temperature_2m ?? 20),
    elevation: TOWNSHIP_COORDS[township].elevation,
    condition: mappedCondition.condition,
    conditionBm: mappedCondition.conditionBm,
    humidity: current.relative_humidity_2m ?? 80,
    windSpeed: Math.round(current.wind_speed_10m ?? 10),
    uvIndex: Math.round(daily.uv_index_max?.[0] ?? 5),
    rainfallProbability: daily.precipitation_probability_max?.[0] ?? 30,
    forecast,
  };
}

export const weatherService = {
  async fetchLiveWeather(): Promise<WeatherData[]> {
    const { fresh, stale } = getCachedWeather();
    if (fresh) {
      return fresh;
    }

    if (getCooldownUntil() > Date.now()) {
      return stale || [];
    }

    if (inFlightWeatherPromise) {
      return inFlightWeatherPromise;
    }

    const townships = Object.keys(TOWNSHIP_COORDS) as Township[];
    const latitudes = townships.map((t) => TOWNSHIP_COORDS[t].lat).join(',');
    const longitudes = townships.map((t) => TOWNSHIP_COORDS[t].lng).join(',');
    // Batch all townships into a single Open-Meteo request (1 call instead of 10)
    const batchUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitudes}&longitude=${longitudes}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max&timezone=Asia%2FKuala_Lumpur`;

    let requestPromise: Promise<WeatherData[]> | null = null;
    requestPromise = (async (): Promise<WeatherData[]> => {
      try {
        const response = await fetch(batchUrl);
        if (response.status === 429) {
          setRateLimitCooldown(response.headers.get('Retry-After'));
          console.warn('[Weather] Open-Meteo rate-limited (429); serving cached weather.');
          return stale || [];
        }
        if (!response.ok) {
          console.warn(`[Weather] Open-Meteo returned HTTP ${response.status}; serving cached weather.`);
          return stale || [];
        }

        const payload = await response.json();
        const items = Array.isArray(payload) ? payload : [payload];
        const parsed: WeatherData[] = [];

        townships.forEach((township, index) => {
          const entry = items[index];
          const mapped = entry ? mapOpenMeteoEntryToWeatherData(entry, township) : null;
          if (mapped) {
            parsed.push(mapped);
          } else {
            const fallbackItem = stale?.find((w) => w.township === township);
            if (fallbackItem) parsed.push(fallbackItem);
          }
        });

        if (parsed.length > 0) {
          saveWeatherCache(parsed);
          return parsed;
        }
        return stale || [];
      } catch (error) {
        console.warn('[Weather] Open-Meteo unavailable; serving cached weather.', error);
        return stale || [];
      } finally {
        if (inFlightWeatherPromise === requestPromise) {
          inFlightWeatherPromise = null;
        }
      }
    })();

    inFlightWeatherPromise = requestPromise;
    return requestPromise;
  },

  async evaluateTrailSafety(): Promise<TrailSafetyStatus> {
    const defaultFallback: TrailSafetyStatus = {
      isSafe: true,
      reason: 'Unable to fetch real-time weather. Exercise general caution.',
      reasonBm: 'Gagal mendapatkan data cuaca. Sila berwaspada.',
      severity: 'low',
      sunrise: '07:04 AM',
      sunset: '07:10 PM',
    };

    const { fresh, stale } = getCachedTrailSafety();
    if (fresh) {
      return fresh;
    }

    if (getCooldownUntil() > Date.now()) {
      return stale || defaultFallback;
    }

    if (inFlightTrailSafetyPromise) {
      return inFlightTrailSafetyPromise;
    }

    // Default coordinates for Cameron Highlands (Tanah Rata area)
    const lat = 4.4692;
    const lng = 101.3761;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m&daily=sunrise,sunset,weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FKuala_Lumpur`;

    let requestPromise: Promise<TrailSafetyStatus> | null = null;
    requestPromise = (async (): Promise<TrailSafetyStatus> => {
      try {
        const response = await fetch(url);
        if (response.status === 429) {
          setRateLimitCooldown(response.headers.get('Retry-After'));
          console.warn('[Weather] Open-Meteo trail check rate-limited (429); serving cached status.');
          return stale || defaultFallback;
        }
        if (!response.ok) {
          console.warn(`[Weather] Open-Meteo trail check HTTP ${response.status}; serving cached status.`);
          return stale || defaultFallback;
        }

        const data = await response.json();
        const current = data?.current;
        const daily = data?.daily;
        if (!current || !daily) {
          return stale || defaultFallback;
        }

        const weatherCode = current.weather_code;
        const windSpeed = current.wind_speed_10m;
        const rainProb = daily.precipitation_probability_max?.[0] ?? 0;
        const temp = current.temperature_2m;

        const mappedCondition = WMO_MAPPING[weatherCode] || {
          condition: 'Clear',
          conditionBm: 'Cerah',
        };

        const sunrise = formatOpenMeteoClock(daily?.sunrise?.[0], '07:04 AM');
        const sunset = formatOpenMeteoClock(daily?.sunset?.[0], '07:10 PM');

        const forecast: (WeatherForecastDay & { rainProbability?: number })[] = Array.isArray(daily?.time)
          ? daily.time.slice(0, 5).map((time: string, i: number) => {
              const code = daily.weather_code?.[i] ?? weatherCode;
              const dayCondition = WMO_MAPPING[code] || { condition: 'Clear', conditionBm: 'Cerah' };
              return {
                day: getDayName(time, 'en'),
                dayBm: getDayName(time, 'bm'),
                tempHigh: Math.round(daily.temperature_2m_max?.[i] ?? 22),
                tempLow: Math.round(daily.temperature_2m_min?.[i] ?? 15),
                condition: dayCondition.condition,
                conditionBm: dayCondition.conditionBm,
                rainProbability: daily.precipitation_probability_max?.[i] ?? rainProb,
              };
            })
          : [];

        let isSafe = true;
        let reason = 'Weather conditions are stable for trekking.';
        let reasonBm = 'Keadaan cuaca stabil untuk pendakian.';
        let severity: 'low' | 'moderate' | 'high' | 'critical' = 'low';

        // 1. Critical Weather (Thunderstorms, Heavy Rain)
        if (weatherCode >= 95 || weatherCode === 65 || weatherCode === 82) {
          isSafe = false;
          severity = 'critical';
          reason = 'Severe weather alert: Thunderstorms or heavy rain detected. Risk of lightning and flash floods.';
          reasonBm = 'Amaran cuaca buruk: Ribut petir atau hujan lebat dikesan. Risiko kilat dan kepala air.';
        }
        // 2. High Risk (Moderate Rain, High Wind)
        else if (weatherCode >= 61 || windSpeed > 30) {
          isSafe = false;
          severity = 'high';
          reason = `High risk: ${mappedCondition.condition} and high winds. Trails will be extremely slippery.`;
          reasonBm = `Risiko tinggi: ${mappedCondition.conditionBm} dan angin kencang. Laluan akan sangat licin.`;
        }
        // 3. Moderate Risk (High Rain Probability, Drizzle)
        else if (rainProb > 75 || weatherCode >= 51) {
          isSafe = true; // Technically safe but advised caution
          severity = 'moderate';
          reason = 'Caution: High probability of rain. Trails may be muddy/slippery. Carry rain gear.';
          reasonBm = 'Perhatian: Kebarangkalian hujan tinggi. Laluan mungkin berlumpur/licin. Bawa baju hujan.';
        }

        const result: TrailSafetyStatus = {
          isSafe,
          reason,
          reasonBm,
          severity,
          sunrise,
          sunset,
          forecast,
          currentWeather: {
            temp: Math.round(temp),
            condition: mappedCondition.condition,
            conditionBm: mappedCondition.conditionBm,
            windSpeed: Math.round(windSpeed),
            rainProbability: rainProb,
            weatherCode,
          },
        };

        saveTrailSafetyCache(result);
        return result;
      } catch (error) {
        console.warn('[Weather] Error evaluating trail safety; serving cached status.', error);
        return stale || defaultFallback;
      } finally {
        if (inFlightTrailSafetyPromise === requestPromise) {
          inFlightTrailSafetyPromise = null;
        }
      }
    })();

    inFlightTrailSafetyPromise = requestPromise;
    return requestPromise;
  },
};
