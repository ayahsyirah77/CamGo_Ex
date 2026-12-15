import { CamgoHazard, Language, TrafficAlert } from '../types';
import {
  evaluateSpatialTemporalNetwork,
  evaluateIntraHighlandIncidentAdvisory,
  SpatialTemporalNetworkModel,
  IntraHighlandIncidentAdvisory,
} from './cameronTrafficModel';

export const CAMERON_TRAFFIC_CENTER = {
  lat: 4.4734,
  lon: 101.3787,
} as const;

export type TrafficCondition = 'clear' | 'moderate' | 'heavy' | 'gridlock';

export type TrafficFlowDataSource =
  | 'tomtom_live_flow'
  | 'tomtom_predictive_route'
  | 'historical_predictive';

export type RoadClass =
  | 'expressway'
  | 'mountain_pass'
  | 'town_strip'
  | 'rural_plantation';

export interface PredictiveTrafficSegment {
  id: string;
  name: string;
  corridor: 'simpang-pulai' | 'tapah' | 'sungai-koyan' | 'central' | 'interior';
  roadClass: RoadClass;
  freeFlowSpeedKmh: number;
  speedKmh: number;
  condition: TrafficCondition;
  color: string;
  statusLabel: string;
  delayMins: number;
  confidence: number; // 0.0 - 1.0
  dataSource: TrafficFlowDataSource;
  fallbackReason?: string;
  coordinates: [number, number][];
  advisory: string;
}

export interface PredictiveHotspotPoint {
  id: string;
  name: string;
  corridor: string;
  coords: [number, number];
  severity: 'gridlock' | 'heavy' | 'moderate';
  color: string;
  speedKmh: number;
  delayMins: number;
  confidence: number;
  dataSource: TrafficFlowDataSource;
  cause: string;
  bypassTip: string;
}

export interface RouteStepData {
  instruction: string;
  distanceMeters: number;
  durationSecs: number;
  icon: string;
}

export interface PredictiveRouteResult {
  originName: string;
  originCoords: [number, number];
  destinationName: string;
  destinationCoords: [number, number];
  distanceKm: number;
  durationMins: number;
  historicDurationMins: number;
  noTrafficDurationMins: number;
  aiAdjustedMins: number;
  predictiveSource: TrafficFlowDataSource;
  predictiveSummaryNote: string;
  steps: RouteStepData[];
  coordinates: [number, number][];
}

export interface PredictiveFlowSummaryStats {
  totalSegments: number;
  liveVerifiedCount: number;
  historicalFallbackCount: number;
  avgSpeedKmh: number;
  activeTimeLabel: string;
  mode: 'smart_predictive' | 'live_hybrid';
}

interface TomTomFlowCacheEntry {
  timestamp: number;
  currentSpeed: number;
  freeFlowSpeed: number;
  confidence: number;
  currentTravelTime: number;
  freeFlowTravelTime: number;
  roadClosure: boolean;
}

const FLOW_CACHE_TTL_MS = 90_000;
const flowProbeCache = new Map<string, TomTomFlowCacheEntry | null>();

export function getTomTomApiKey(): string {
  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem('tomtom_api_key');
    if (stored && stored.trim().length > 10) return stored.trim();
  }
  const envKey = (import.meta as any)?.env?.VITE_TOMTOM_API_KEY;
  if (typeof envKey === 'string' && envKey.trim().length > 10) {
    return envKey.trim();
  }
  return '';
}

export function classifyTrafficSpeed(
  speedKmh: number,
  freeFlowSpeedKmh: number
): {
  condition: TrafficCondition;
  color: string;
  statusLabel: string;
} {
  const ratio = freeFlowSpeedKmh > 0 ? speedKmh / freeFlowSpeedKmh : 1;

  if (speedKmh <= 12 || ratio < 0.28) {
    return {
      condition: 'gridlock',
      color: '#dc2626',
      statusLabel: 'Critical Gridlock',
    };
  }
  if (ratio < 0.50 || speedKmh < 18 || (freeFlowSpeedKmh >= 50 && speedKmh < 24)) {
    return {
      condition: 'heavy',
      color: '#ef4444',
      statusLabel: 'Heavy Delays',
    };
  }
  if (ratio < 0.74 || (freeFlowSpeedKmh >= 60 && speedKmh < 44)) {
    return {
      condition: 'moderate',
      color: '#f59e0b',
      statusLabel: 'Moderate Crawl',
    };
  }
  return {
    condition: 'clear',
    color: '#10b981',
    statusLabel: 'Free Flow',
  };
}

function getMalaysiaDateParts(targetDate: Date): {
  hour: number;
  day: number;
  timeStr: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(targetDate);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value || 12) % 24;
    const minVal = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return {
      hour: hourVal + minVal / 60,
      day: dayMap[weekdayStr] ?? targetDate.getDay(),
      timeStr: `${String(hourVal).padStart(2, '0')}:${String(minVal).padStart(2, '0')}`,
    };
  } catch {
    const hourVal = targetDate.getHours();
    const minVal = targetDate.getMinutes();
    return {
      hour: hourVal + minVal / 60,
      day: targetDate.getDay(),
      timeStr: `${String(hourVal).padStart(2, '0')}:${String(minVal).padStart(2, '0')}`,
    };
  }
}

/**
 * Deterministic time-of-day & day-of-week historical traffic speed profile
 * calibrated for Cameron Highlands expressways, mountain passes, town strips,
 * and sparse rural plantation/interior roads (Kea Farm, Boh Estate, Tringkap, Habu) in MYT.
 */
export function evaluateHistoricalSegmentFlow(
  segment: PredictiveTrafficSegment,
  targetDate: Date = new Date()
): PredictiveTrafficSegment {
  const { hour, day, timeStr } = getMalaysiaDateParts(targetDate); // 0 = Sun, 5 = Fri, 6 = Sat
  const isWeekend = day === 0 || day === 6;
  const isFridayEvening = day === 5 && hour >= 16;
  const isPasarMalamNight = (day === 5 || day === 6) && hour >= 17.0 && hour <= 21.5;

  let loadFactor = 1.0; // 1.0 = free-flow historical average, <1.0 = slower speed

  if (hour >= 22.0 || hour < 6.0) {
    // Night / pre-dawn: consistently clear across corridors & towns
    loadFactor = 0.95;
  } else if (segment.roadClass === 'rural_plantation') {
    // Rural interior stretches (Boh Sg Palas, Kea Farm Agro Spur, Habu, Brinchang Ridge):
    if (hour >= 17.5 || hour < 7.0) {
      loadFactor = 0.92; // Tourist attractions closed by late afternoon
    } else if (isWeekend && hour >= 10.0 && hour <= 16.5) {
      loadFactor = segment.id.includes('kea') ? 0.52 : 0.68;
    } else if (hour >= 7.5 && hour <= 11.0) {
      loadFactor = 0.78;
    } else if (hour >= 11.0 && hour <= 16.5) {
      loadFactor = 0.80;
    } else {
      loadFactor = 0.90;
    }
  } else if (segment.roadClass === 'town_strip') {
    // Tanah Rata, Golden Hills Night Market, Brinchang & Kea Farm spine
    if (hour >= 18.0) {
      // Kea Farm Agro Market closes around 5:30-6:00 PM; Golden Hills busy Fri/Sat Pasar Malam
      if (segment.id.includes('kea')) {
        loadFactor = 0.88;
      } else if (segment.id.includes('golden-hills') && isPasarMalamNight) {
        loadFactor = 0.62;
      } else {
        loadFactor = 0.84;
      }
    } else if (isWeekend && hour >= 10.0 && hour <= 17.0) {
      loadFactor = segment.id.includes('kea')
        ? 0.42
        : segment.id.includes('golden-hills') || segment.id.includes('brinchang')
          ? 0.56
          : 0.68;
    } else if (hour >= 11.5 && hour <= 14.5) {
      loadFactor = 0.72;
    } else if (hour >= 8.0 && hour <= 10.0) {
      loadFactor = 0.80;
    } else {
      loadFactor = 0.88;
    }
  } else if (segment.roadClass === 'mountain_pass') {
    // FT 59 Tapah / Lata Iskandar & FT 185 Pos Slim ascent
    if (hour >= 18.5) {
      loadFactor = 0.90;
    } else if (isWeekend && hour >= 9.5 && hour <= 16.0) {
      loadFactor = segment.corridor === 'tapah' ? 0.60 : 0.76;
    } else if (isFridayEvening && hour >= 16.5 && hour <= 20.5) {
      loadFactor = 0.74;
    } else if (hour >= 6.5 && hour <= 9.5) {
      loadFactor = 0.80;
    } else {
      loadFactor = 0.90;
    }
  } else {
    // Expressway / Central Spine approaches
    if ((isWeekend || isFridayEvening) && hour >= 9.5 && hour <= 17.0) {
      loadFactor = 0.88;
    } else {
      loadFactor = 0.95;
    }
  }

  const predictedSpeed = Math.max(
    8,
    Math.min(segment.freeFlowSpeedKmh, Math.round(segment.freeFlowSpeedKmh * loadFactor))
  );

  const referenceDistKm =
    segment.roadClass === 'town_strip'
      ? 3.8
      : segment.roadClass === 'rural_plantation'
        ? 5.2
        : 12.0;
  const freeFlowMins = (referenceDistKm / Math.max(15, segment.freeFlowSpeedKmh)) * 60;
  const predictedMins = (referenceDistKm / Math.max(6, predictedSpeed)) * 60;
  const delayMins = Math.max(0, Math.round(predictedMins - freeFlowMins));

  const { condition, color, statusLabel } = classifyTrafficSpeed(
    predictedSpeed,
    segment.freeFlowSpeedKmh
  );

  const dayTypeLabel = isWeekend
    ? 'Weekend'
    : isFridayEvening
      ? 'Fri Evening'
      : 'Weekday';

  return {
    ...segment,
    speedKmh: predictedSpeed,
    delayMins,
    condition,
    color,
    statusLabel,
    confidence: segment.roadClass === 'rural_plantation' ? 0.84 : 0.89,
    dataSource: 'historical_predictive',
    fallbackReason:
      segment.roadClass === 'rural_plantation'
        ? `Historical ${dayTypeLabel} (${timeStr} MYT) rural plantation speed profile`
        : `Historical ${dayTypeLabel} (${timeStr} MYT) statistical speed profile`,
  };
}

/**
 * Fetches TomTom Flow Segment Data for a single highland coordinate probe.
 * Returns null if live telemetry is sparse, low-confidence, zero-speed, or unreachable,
 * allowing callers to fall back cleanly to historical average speed profiles.
 */
export async function fetchTomTomFlowSegment(
  lat: number,
  lon: number,
  apiKey: string,
  signal?: AbortSignal
): Promise<TomTomFlowCacheEntry | null> {
  const cleanKey = apiKey.trim();
  if (cleanKey.length <= 10) return null;

  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = flowProbeCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < FLOW_CACHE_TTL_MS) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      key: cleanKey,
      point: `${lat.toFixed(6)},${lon.toFixed(6)}`,
      unit: 'KMPH',
      thickness: '1',
    });

    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/relative0/10/json?${params.toString()}`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      return cached || null;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return cached || null;
    }

    const data = await res.json();
    const flow = data?.flowSegmentData;
    if (!flow) return cached || null;

    const currentSpeed = Number(flow.currentSpeed ?? 0);
    const freeFlowSpeed = Number(flow.freeFlowSpeed ?? 0);
    const rawConfidence = Number(flow.confidence ?? 0.35);
    const confidence = Number.isFinite(rawConfidence) ? Math.max(0, Math.min(1, rawConfidence)) : 0.35;
    const currentTravelTime = Number(flow.currentTravelTime || 0);
    const freeFlowTravelTime = Number(flow.freeFlowTravelTime || 0);
    const roadClosure = Boolean(flow.roadClosure);

    // Sparse telemetry guard: reject completely zero/invalid free-flow unless roadClosure is true,
    // while retaining low-confidence (< 0.5) readings so UI can label them "Estimated (Low Probe)".
    if (freeFlowSpeed <= 0 || (!roadClosure && currentSpeed <= 0)) {
      return cached || null;
    }

    const entry: TomTomFlowCacheEntry = {
      timestamp: Date.now(),
      currentSpeed: roadClosure ? Math.max(0, currentSpeed) : currentSpeed,
      freeFlowSpeed,
      confidence,
      currentTravelTime,
      freeFlowTravelTime,
      roadClosure,
    };

    flowProbeCache.set(cacheKey, entry);
    return entry;
  } catch {
    return cached || null;
  }
}

/**
 * Enriches all highland road & rural plantation segments using TomTom live probes where
 * confidence is sufficient, gracefully falling back to historical-predictive speed profiles
 * whenever rural telemetry is missing or sparse.
 */
export async function enrichSegmentsWithPredictiveFlow(
  baseSegments: PredictiveTrafficSegment[],
  targetDate: Date = new Date(),
  apiKey: string = getTomTomApiKey(),
  signal?: AbortSignal
): Promise<{
  segments: PredictiveTrafficSegment[];
  stats: PredictiveFlowSummaryStats;
}> {
  const isNearLiveWindow = Math.abs(targetDate.getTime() - Date.now()) < 20 * 60 * 1000;
  const canQueryLiveTomTom = Boolean(apiKey && apiKey.trim().length > 10 && isNearLiveWindow);

  // Start with deterministic historical-predictive evaluation for every stretch
  const historicalSegments = baseSegments.map((seg) =>
    evaluateHistoricalSegmentFlow(seg, targetDate)
  );

  if (!canQueryLiveTomTom) {
    const avgSpeed = Math.round(
      historicalSegments.reduce((acc, s) => acc + s.speedKmh, 0) /
        Math.max(1, historicalSegments.length)
    );
    return {
      segments: historicalSegments,
      stats: {
        totalSegments: historicalSegments.length,
        liveVerifiedCount: 0,
        historicalFallbackCount: historicalSegments.length,
        avgSpeedKmh: avgSpeed,
        activeTimeLabel: targetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        mode: 'smart_predictive',
      },
    };
  }

  let liveVerifiedCount = 0;

  // Query representative coordinate midpoints with concurrency cap
  const enriched = await Promise.all(
    historicalSegments.map(async (seg) => {
      const midIdx = Math.floor(seg.coordinates.length / 2);
      const probeCoord = seg.coordinates[midIdx] || seg.coordinates[0];
      if (!probeCoord) return seg;

      const live = await fetchTomTomFlowSegment(probeCoord[0], probeCoord[1], apiKey, signal);
      if (!live) {
        // Fallback intelligence: retain historical-predictive average speed instead of 0/blank
        return {
          ...seg,
          dataSource: 'historical_predictive' as const,
          fallbackReason:
            'TomTom live probe sparse/unverified for this highland stretch — using historical average speed',
        };
      }

      liveVerifiedCount += 1;
      const delayMins = Math.max(
        0,
        Math.round((live.currentTravelTime - live.freeFlowTravelTime) / 60)
      );
      const effectiveSpeed = live.roadClosure ? 5 : Math.max(5, Math.round(live.currentSpeed));
      const { condition, color, statusLabel } = classifyTrafficSpeed(
        effectiveSpeed,
        Math.max(seg.freeFlowSpeedKmh, live.freeFlowSpeed)
      );
      const isLowProbe = live.confidence < 0.5;

      return {
        ...seg,
        speedKmh: effectiveSpeed,
        delayMins: live.roadClosure ? Math.max(35, delayMins) : delayMins,
        condition: live.roadClosure ? 'gridlock' : condition,
        color: live.roadClosure ? '#dc2626' : color,
        statusLabel: live.roadClosure
          ? 'Road Blocked'
          : isLowProbe
            ? `${statusLabel} · Estimated (Low Probe)`
            : statusLabel,
        confidence: Number(live.confidence.toFixed(2)),
        dataSource: 'tomtom_live_flow' as const,
        fallbackReason: isLowProbe
          ? `Estimated (Low Probe) · TomTom confidence ${Math.round(live.confidence * 100)}%`
          : undefined,
      };
    })
  );

  const avgSpeed = Math.round(
    enriched.reduce((acc, s) => acc + s.speedKmh, 0) / Math.max(1, enriched.length)
  );

  return {
    segments: enriched,
    stats: {
      totalSegments: enriched.length,
      liveVerifiedCount,
      historicalFallbackCount: enriched.length - liveVerifiedCount,
      avgSpeedKmh: avgSpeed,
      activeTimeLabel: targetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      mode: liveVerifiedCount > 0 ? 'live_hybrid' : 'smart_predictive',
    },
  };
}

function parseTomTomManeuverIcon(instructionType?: string, maneuver?: string): string {
  const type = (instructionType || '').toUpperCase();
  const man = (maneuver || '').toUpperCase();

  if (type.includes('DEPART') || man.includes('DEPART')) return '🚗';
  if (type.includes('ARRIVE') || man.includes('ARRIVE')) return '🏁';
  if (man.includes('LEFT') || type.includes('LEFT')) return '⬅️';
  if (man.includes('RIGHT') || type.includes('RIGHT')) return '➡️';
  if (man.includes('ROUNDABOUT') || type.includes('ROUNDABOUT')) return '🔄';
  if (man.includes('BEAR') || man.includes('BEER') || man.includes('SLIGHT')) return '↗️';
  return '⬆️';
}

function approxDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Spatial-Temporal Predictive Travel Time Adjustment
 * Calculates realistic highland ETA factoring time-of-day, day-of-week, and
 * proximity of route geometry to known mountain passes & agro-market bottlenecks.
 */
export function computePredictiveRouteTravelTime(
  coordinates: [number, number][],
  baseDurationSecs: number,
  targetDate: Date = new Date()
): {
  adjustedDurationSecs: number;
  predictiveFactor: number;
  summaryNote: string;
} {
  const hour = targetDate.getHours() + targetDate.getMinutes() / 60;
  const day = targetDate.getDay();
  const isWeekend = day === 0 || day === 6;
  const isFridayEvening = day === 5 && hour >= 16;

  // Checkpoints where historical mountain speed drops occur
  const corridorMarkers: Array<{ lat: number; lon: number; label: string; weight: number }> = [
    { lat: 4.5028, lon: 101.4072, label: 'Kea Farm Agro Stretch', weight: 0.28 },
    { lat: 4.5162, lon: 101.4165, label: 'Boh Sg Palas Plantation Spur', weight: 0.16 },
    { lat: 4.4815, lon: 101.3855, label: 'Golden Hills / Brinchang', weight: 0.22 },
    { lat: 4.4715, lon: 101.3805, label: 'Tanah Rata Town', weight: 0.14 },
    { lat: 4.331, lon: 101.328, label: 'Lata Iskandar Hairpins', weight: 0.20 },
  ];

  let corridorPenalty = 0;
  const matchedZones: string[] = [];

  if (coordinates.length > 0) {
    // Sample every nth point for O(N) fast spatial intersection check
    const step = Math.max(1, Math.floor(coordinates.length / 45));
    corridorMarkers.forEach((zone) => {
      for (let i = 0; i < coordinates.length; i += step) {
        const pt = coordinates[i];
        if (approxDistanceKm(pt[0], pt[1], zone.lat, zone.lon) <= 1.8) {
          corridorPenalty += zone.weight;
          matchedZones.push(zone.label);
          break;
        }
      }
    });
  }

  let timeMultiplier = 1.05;
  if (hour >= 22.5 || hour < 6.0) {
    timeMultiplier = 0.96; // Clear highland night flow
  } else if (isWeekend && hour >= 9.5 && hour <= 17.0) {
    timeMultiplier = 1.28 + Math.min(0.45, corridorPenalty);
  } else if ((isWeekend || isFridayEvening) && hour >= 17.0 && hour <= 21.5) {
    timeMultiplier = 1.18 + Math.min(0.35, corridorPenalty * 0.85);
  } else if (hour >= 7.5 && hour <= 14.0) {
    timeMultiplier = 1.10 + Math.min(0.22, corridorPenalty * 0.6);
  } else {
    timeMultiplier = 1.04 + Math.min(0.15, corridorPenalty * 0.4);
  }

  const adjustedDurationSecs = Math.max(60, Math.round(baseDurationSecs * timeMultiplier));
  const zoneText =
    matchedZones.length > 0 ? ` (${matchedZones.slice(0, 2).join(', ')})` : '';
  const summaryNote =
    isWeekend && hour >= 9.5 && hour <= 17.5
      ? `Historical Weekend Peak model applied${zoneText}`
      : hour >= 22.5 || hour < 6.0
        ? `Historical Off-Peak Highland flow applied${zoneText}`
        : `Historical Time-of-Day statistical model applied${zoneText}`;

  return {
    adjustedDurationSecs,
    predictiveFactor: Number(timeMultiplier.toFixed(2)),
    summaryNote,
  };
}

/**
 * Queries TomTom Routing API v1 with Predictive & Historical Travel-Time Modeling:
 * - `traffic=true`
 * - `computeTravelTimeFor=all` (noTraffic, historicTraffic, liveTrafficIncidents)
 * - `departAt` (ISO timestamp for time-of-day & day-of-week traffic pattern matching)
 * - `sectionType=traffic`
 *
 * If live telemetry returns zero/sparse diff over rural roads, uses TomTom's
 * `historicTrafficTravelTimeInSeconds` blended with interior highland prediction.
 */
export async function fetchTomTomPredictiveRoute(
  origin: { lat: number; lng: number; name: string },
  destination: { lat: number; lng: number; name: string },
  apiKey: string,
  options: {
    language?: Language;
    departAt?: Date;
    signal?: AbortSignal;
  } = {}
): Promise<PredictiveRouteResult | null> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return null;

  const lang = options.language || 'en';
  const departDate = options.departAt || new Date();

  try {
    const params = new URLSearchParams({
      key: cleanKey,
      traffic: 'true',
      travelMode: 'car',
      routeType: 'fastest',
      instructionsType: 'text',
      computeTravelTimeFor: 'all',
      sectionType: 'traffic',
      departAt: departDate.toISOString(),
      language: lang === 'bm' ? 'ms-MY' : 'en-US',
    });

    const endpoint = `https://api.tomtom.com/routing/1/calculateRoute/${origin.lat},${origin.lng}:${destination.lat},${destination.lng}/json`;
    const response = await fetch(`${endpoint}?${params.toString()}`, {
      signal: options.signal,
    });

    if (!response.ok) {
      throw new Error(`TomTom Routing HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!data?.routes || data.routes.length === 0) {
      return null;
    }

    const route = data.routes[0];
    const summary = route.summary || {};

    const baseTravelSecs = Number(summary.travelTimeInSeconds || 0);
    const liveTrafficSecs = Number(
      summary.liveTrafficIncidentsTravelTimeInSeconds || baseTravelSecs
    );
    const historicTrafficSecs = Number(
      summary.historicTrafficTravelTimeInSeconds || baseTravelSecs
    );
    const noTrafficSecs = Number(summary.noTrafficTravelTimeInSeconds || baseTravelSecs);

    const points: Array<{ latitude: number; longitude: number }> =
      route.legs?.[0]?.points || [];
    const coordinates: [number, number][] = points.map((p) => [p.latitude, p.longitude]);

    // Check if TomTom returned live incident/traffic sections or relied strictly on historic flow
    const trafficSections: any[] = Array.isArray(route.sections)
      ? route.sections.filter((s: any) => s.sectionType === 'TRAFFIC')
      : [];
    const hasLiveTrafficVariation =
      trafficSections.length > 0 && Math.abs(liveTrafficSecs - noTrafficSecs) > 45;

    // Fallback intelligence: if live probe telemetry is sparse/unchanged from free-flow,
    // use TomTom's historicTrafficTravelTimeInSeconds or rural predictive adjustment.
    const localPrediction = computePredictiveRouteTravelTime(
      coordinates,
      historicTrafficSecs || baseTravelSecs,
      departDate
    );

    const bestPredictiveSecs = hasLiveTrafficVariation
      ? Math.max(liveTrafficSecs, Math.round((liveTrafficSecs + historicTrafficSecs) / 2))
      : Math.max(historicTrafficSecs, localPrediction.adjustedDurationSecs);

    const distanceKm = Number(((summary.lengthInMeters || 0) / 1000).toFixed(1));
    const durationMins = Math.max(1, Math.round(bestPredictiveSecs / 60));
    const historicDurationMins = Math.max(1, Math.round(historicTrafficSecs / 60));
    const noTrafficDurationMins = Math.max(1, Math.round(noTrafficSecs / 60));

    const instructions: any[] = route.guidance?.instructions || [];
    const steps: RouteStepData[] =
      instructions.length > 0
        ? instructions.map((inst) => ({
            instruction:
              inst.message ||
              (lang === 'bm' ? `Laluan ke ${destination.name}` : `Route to ${destination.name}`),
            distanceMeters: Math.round(inst.routeOffsetInMeters || 0),
            durationSecs: Math.round(inst.travelTimeInSeconds || 0),
            icon: parseTomTomManeuverIcon(inst.instructionType, inst.maneuver),
          }))
        : [
            {
              instruction: `Head towards ${destination.name}`,
              distanceMeters: summary.lengthInMeters || 0,
              durationSecs: bestPredictiveSecs,
              icon: '🚗',
            },
            {
              instruction: `Arrive at ${destination.name}`,
              distanceMeters: 0,
              durationSecs: 0,
              icon: '🏁',
            },
          ];

    return {
      originName: origin.name,
      originCoords: [origin.lat, origin.lng],
      destinationName: destination.name,
      destinationCoords: [destination.lat, destination.lng],
      distanceKm,
      durationMins,
      historicDurationMins,
      noTrafficDurationMins,
      aiAdjustedMins: durationMins,
      predictiveSource: hasLiveTrafficVariation
        ? 'tomtom_predictive_route'
        : 'historical_predictive',
      predictiveSummaryNote: hasLiveTrafficVariation
        ? 'TomTom Live + Historic Predictive Routing active'
        : `TomTom Historic Profile fallback (${localPrediction.summaryNote})`,
      steps,
      coordinates,
    };
  } catch (err) {
    console.warn('[tomtomTrafficService] TomTom Predictive Routing error:', err);
    return null;
  }
}

export interface CorridorProbeSpec {
  id: 'simpang-pulai' | 'tapah' | 'sungai-koyan';
  point: [number, number];
  historicalPeakKmh: number;
  historicalOffPeakKmh: number;
}

export const CORRIDOR_GATEWAY_PROBES: CorridorProbeSpec[] = [
  {
    id: 'simpang-pulai',
    point: [4.582, 101.312],
    historicalPeakKmh: 46,
    historicalOffPeakKmh: 58,
  },
  {
    id: 'tapah',
    point: [4.331, 101.328],
    historicalPeakKmh: 28,
    historicalOffPeakKmh: 40,
  },
  {
    id: 'sungai-koyan',
    point: [4.351, 101.528],
    historicalPeakKmh: 56,
    historicalOffPeakKmh: 68,
  },
];

// =========================================================================
// MODULE B: Telemetry Anomaly Detection (≥ 70% Speed Drop vs Historical Baseline)
// =========================================================================

export interface TelemetryCorridorMonitorSpec {
  id: string;
  name: string;
  corridor: PredictiveTrafficSegment['corridor'];
  roadClass: RoadClass;
  freeFlowSpeedKmh: number;
  probeLat: number;
  probeLng: number;
  routeOrigin: { lat: number; lng: number };
  routeDest: { lat: number; lng: number };
}

export const HIGHLAND_TELEMETRY_CORRIDORS: TelemetryCorridorMonitorSpec[] = [
  {
    id: 'telemetry-ringlet-tanah-rata',
    name: 'Ringlet – Tanah Rata (FT59)',
    corridor: 'tapah',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 52,
    probeLat: 4.4425,
    probeLng: 101.3792,
    routeOrigin: { lat: 4.4147, lng: 101.3820 },
    routeDest: { lat: 4.4715, lng: 101.3805 },
  },
  {
    id: 'telemetry-tanah-rata-brinchang',
    name: 'Tanah Rata – Brinchang (FT59)',
    corridor: 'central',
    roadClass: 'town_strip',
    freeFlowSpeedKmh: 46,
    probeLat: 4.4815,
    probeLng: 101.3855,
    routeOrigin: { lat: 4.4715, lng: 101.3805 },
    routeDest: { lat: 4.4905, lng: 101.3892 },
  },
  {
    id: 'telemetry-brinchang-kea-farm',
    name: 'Brinchang – Kea Farm (FT59)',
    corridor: 'central',
    roadClass: 'town_strip',
    freeFlowSpeedKmh: 42,
    probeLat: 4.4992,
    probeLng: 101.3995,
    routeOrigin: { lat: 4.4905, lng: 101.3892 },
    routeDest: { lat: 4.5028, lng: 101.4072 },
  },
  {
    id: 'telemetry-tapah-lata-iskandar',
    name: 'Tapah – Lata Iskandar (FT59)',
    corridor: 'tapah',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 46,
    probeLat: 4.3310,
    probeLng: 101.3280,
    routeOrigin: { lat: 4.2690, lng: 101.3070 },
    routeDest: { lat: 4.3895, lng: 101.3665 },
  },
  {
    id: 'telemetry-simpang-pulai-kg-raja',
    name: 'Simpang Pulai – Kampung Raja (FT185)',
    corridor: 'simpang-pulai',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 68,
    probeLat: 4.5820,
    probeLng: 101.3120,
    routeOrigin: { lat: 4.5852, lng: 101.2680 },
    routeDest: { lat: 4.5683, lng: 101.4087 },
  },
];

export interface TelemetrySpeedReading {
  corridorId: string;
  liveSpeedKmh: number;
  baselineSpeedKmh?: number;
  lat?: number;
  lng?: number;
  source?: string;
}

export const TELEMETRY_ANOMALY_DROP_THRESHOLD = 0.7;

/**
 * Evaluates live telemetry speeds against TomTom's historical predictive speed baselines
 * for the given hour and day-of-week.
 * If live speed drops by 70% or more compared to baseline (dropRatio >= 0.70),
 * emits a provisional 'Sudden Congestion / Potential Hazard' pin for the Leaflet map.
 */
export function detectTelemetrySpeedAnomalies(
  readings: TelemetrySpeedReading[],
  targetDate: Date = new Date(),
  corridors: TelemetryCorridorMonitorSpec[] = HIGHLAND_TELEMETRY_CORRIDORS
): CamgoHazard[] {
  const anomalies: CamgoHazard[] = [];
  const nowIso = targetDate.toISOString();

  readings.forEach((reading) => {
    const spec = corridors.find((c) => c.id === reading.corridorId);
    if (!spec) return;
    if (!Number.isFinite(reading.liveSpeedKmh) || reading.liveSpeedKmh < 0) return;

    const syntheticSeg: PredictiveTrafficSegment = {
      id: spec.id,
      name: spec.name,
      corridor: spec.corridor,
      roadClass: spec.roadClass,
      freeFlowSpeedKmh: spec.freeFlowSpeedKmh,
      speedKmh: spec.freeFlowSpeedKmh,
      condition: 'clear',
      color: '#10b981',
      statusLabel: 'Free Flow',
      delayMins: 0,
      confidence: 0.9,
      dataSource: 'historical_predictive',
      coordinates: [
        [spec.routeOrigin.lat, spec.routeOrigin.lng],
        [spec.probeLat, spec.probeLng],
        [spec.routeDest.lat, spec.routeDest.lng],
      ],
      advisory: '',
    };

    const historicalBaseline = evaluateHistoricalSegmentFlow(syntheticSeg, targetDate);
    const baselineSpeedKmh =
      typeof reading.baselineSpeedKmh === 'number' && reading.baselineSpeedKmh > 0
        ? reading.baselineSpeedKmh
        : historicalBaseline.speedKmh;

    if (baselineSpeedKmh <= 0) return;

    const dropRatio = (baselineSpeedKmh - reading.liveSpeedKmh) / baselineSpeedKmh;
    if (dropRatio >= TELEMETRY_ANOMALY_DROP_THRESHOLD) {
      const dropPercent = Math.min(99, Math.round(dropRatio * 100));
      anomalies.push({
        id: `telemetry-anom-${spec.id}`,
        title: `Sudden Congestion / Potential Hazard (${spec.name})`,
        titleBm: `Kesesakan Mengejut / Potensi Bahaya (${spec.name})`,
        description: `Provisional telemetry anomaly: live speed dropped ${dropPercent}% (${Math.round(
          reading.liveSpeedKmh
        )} km/h vs ${Math.round(baselineSpeedKmh)} km/h historical baseline for this hour/day). Check for stalled vehicles, slope debris, or sudden bottleneck.`,
        descriptionBm: `Anomali telemetri sementara: kelajuan semasa menjunam ${dropPercent}% (${Math.round(
          reading.liveSpeedKmh
        )} km/j berbanding garis dasar sejarah ${Math.round(
          baselineSpeedKmh
        )} km/j pada waktu ini). Berhati-hati kemungkinan halangan atau runtuhan.`,
        type: 'sudden_congestion',
        severity: dropPercent >= 85 ? 'critical' : 'high',
        location: spec.name,
        corridor: spec.corridor,
        milestoneKm: null,
        lat: reading.lat ?? spec.probeLat,
        lng: reading.lng ?? spec.probeLng,
        source: reading.source || 'TomTom Telemetry Anomaly Detector',
        status: 'active',
        stillThereVotes: 0,
        clearedVotes: 0,
        isProvisional: true,
        baselineSpeedKmh: Math.round(baselineSpeedKmh),
        liveSpeedKmh: Math.round(reading.liveSpeedKmh),
        speedDropPercent: dropPercent,
        extractionMethod: 'telemetry_anomaly',
        timestamp: nowIso,
        updatedAt: nowIso,
      });
    }
  });

  return anomalies;
}

/**
 * Monitors key Cameron Highlands corridors using TomTom Routing / Flow speed metrics
 * and compares live corridor speed against TomTom historical predictive baselines.
 */
export async function monitorCorridorTelemetryAnomalies(
  apiKey: string = getTomTomApiKey(),
  targetDate: Date = new Date(),
  signal?: AbortSignal
): Promise<{
  anomalies: CamgoHazard[];
  readings: TelemetrySpeedReading[];
  checkedCount: number;
}> {
  const cleanKey = apiKey.trim();
  const readings: TelemetrySpeedReading[] = [];

  if (cleanKey.length > 10) {
    await Promise.all(
      HIGHLAND_TELEMETRY_CORRIDORS.map(async (spec) => {
        try {
          // Query TomTom Routing API speed metrics comparing liveTrafficIncidents vs historicTraffic
          const params = new URLSearchParams({
            key: cleanKey,
            traffic: 'true',
            travelMode: 'car',
            computeTravelTimeFor: 'all',
            departAt: targetDate.toISOString(),
          });
          const url = `https://api.tomtom.com/routing/1/calculateRoute/${spec.routeOrigin.lat},${spec.routeOrigin.lng}:${spec.routeDest.lat},${spec.routeDest.lng}/json?${params.toString()}`;
          const res = await fetch(url, { signal });

          if (res.ok) {
            const data = await res.json();
            const summary = data?.routes?.[0]?.summary;
            if (summary?.lengthInMeters && summary?.liveTrafficIncidentsTravelTimeInSeconds) {
              const distKm = Number(summary.lengthInMeters) / 1000;
              const liveHours = Number(summary.liveTrafficIncidentsTravelTimeInSeconds) / 3600;
              const histHours =
                Number(summary.historicTrafficTravelTimeInSeconds || summary.noTrafficTravelTimeInSeconds || 0) /
                3600;

              const liveSpeedKmh = liveHours > 0 ? distKm / liveHours : 0;
              const baselineFromTomTom = histHours > 0 ? distKm / histHours : undefined;

              if (liveSpeedKmh > 0) {
                readings.push({
                  corridorId: spec.id,
                  liveSpeedKmh,
                  baselineSpeedKmh: baselineFromTomTom,
                  lat: spec.probeLat,
                  lng: spec.probeLng,
                  source: 'TomTom Routing Speed Telemetry',
                });
                return;
              }
            }
          }

          // Fallback to Flow Segment probe if routing summary lacks metric
          const flow = await fetchTomTomFlowSegment(spec.probeLat, spec.probeLng, cleanKey, signal);
          if (flow && flow.currentSpeed > 0) {
            readings.push({
              corridorId: spec.id,
              liveSpeedKmh: flow.currentSpeed,
              lat: spec.probeLat,
              lng: spec.probeLng,
              source: 'TomTom Flow Segment Probe',
            });
          }
        } catch {
          // Ignore transient network errors per corridor
        }
      })
    );
  }

  const anomalies = detectTelemetrySpeedAnomalies(readings, targetDate);
  return {
    anomalies,
    readings,
    checkedCount: HIGHLAND_TELEMETRY_CORRIDORS.length,
  };
}

// =========================================================================
// MODULE C: Incident-Aware Traffic Flow Impact & AI Prediction Helpers
// =========================================================================

export interface HazardImpactedSegment extends PredictiveTrafficSegment {
  incidentImpactCount?: number;
  impactingHazardTitles?: string[];
}

export interface HazardTrafficImpactPrediction {
  hazardId: string;
  affectedCorridor: string;
  affectedSegments: Array<{
    id: string;
    name: string;
    predictedSpeedKmh: number;
    baselineSpeedKmh: number;
    addedDelayMins: number;
    condition: TrafficCondition;
    color: string;
  }>;
  predictedSpeedKmh: number;
  baselineSpeedKmh: number;
  predictedDelayMins: number;
  congestionSpreadKm: number;
  flowTrend: 'worsening' | 'peaking' | 'stabilizing';
  recommendedBypass: string;
  recommendedBypassBm: string;
  summary: string;
  summaryBm: string;
  incidentAdvisory: IntraHighlandIncidentAdvisory;
  spatialTemporalModel: SpatialTemporalNetworkModel;
}

function getHazardImpactProfile(hazard: CamgoHazard): {
  speedMultiplier: number;
  extraDelayMins: number;
  radiusKm: number;
  spreadKm: number;
} {
  const sev = hazard.severity || 'moderate';
  const type = hazard.type;

  const isBlocking =
    type === 'landslide' ||
    type === 'roadblock' ||
    type === 'fallen_tree' ||
    type === 'road_closure' ||
    type === 'closure' ||
    type === 'flood_or_fallen_tree';

  if (sev === 'critical') {
    return {
      speedMultiplier: isBlocking ? 0.22 : 0.30,
      extraDelayMins: isBlocking ? 32 : 24,
      radiusKm: 4.5,
      spreadKm: isBlocking ? 4.2 : 3.1,
    };
  }
  if (sev === 'high') {
    return {
      speedMultiplier: isBlocking ? 0.38 : 0.45,
      extraDelayMins: isBlocking ? 20 : 15,
      radiusKm: 3.5,
      spreadKm: isBlocking ? 2.6 : 1.9,
    };
  }
  if (sev === 'moderate') {
    return {
      speedMultiplier: 0.65,
      extraDelayMins: 9,
      radiusKm: 2.5,
      spreadKm: 1.1,
    };
  }
  return {
    speedMultiplier: 0.82,
    extraDelayMins: 4,
    radiusKm: 1.8,
    spreadKm: 0.5,
  };
}

function minDistanceToSegmentKm(
  lat: number,
  lng: number,
  coordinates: [number, number][]
): number {
  if (!coordinates || coordinates.length === 0) return Infinity;
  let minKm = Infinity;
  for (let i = 0; i < coordinates.length; i++) {
    const pt = coordinates[i];
    const d = approxDistanceKm(lat, lng, pt[0], pt[1]);
    if (d < minKm) minKm = d;
  }
  return minKm;
}

const SEGMENT_TO_LIVE_ALERT_ID: Record<string, string> = {
  'central-kea-farm-gridlock': 'alert-kea-farm-gridlock',
  'interior-kea-farm-agro-spur': 'alert-kea-farm-gridlock',
  'central-golden-hills-brinchang': 'alert-golden-hills-pasarmalam',
  'central-tanah-rata-town': 'alert-tanah-rata-roundabout',
  'central-ringlet-tanah-rata': 'alert-tanah-rata-roundabout',
  'ft59-tapah-lowland': 'alert-tapah-lata-iskandar',
  'ft59-lata-iskandar-approach': 'alert-tapah-lata-iskandar',
  'ft59-lata-iskandar-choke': 'alert-tapah-lata-iskandar',
  'ft59-ascent-ringlet': 'alert-tapah-lata-iskandar',
  'ft185-flatland': 'alert-simpang-pulai-pos-slim',
  'ft185-pos-slim': 'alert-simpang-pulai-pos-slim',
  'ft185-blue-valley': 'alert-blue-valley-merge',
  'central-terla-raja': 'alert-blue-valley-merge',
  'ft102-csr-expressway': 'alert-sg-koyan-csr',
  'ft102-mountain-sweep': 'alert-sg-koyan-csr',
};

/**
 * Synchronizes map traffic segments with live /api/traffic-live telemetry alerts
 * so map polyline colors reflect real synced corridor status rather than stale defaults.
 */
export function applyLiveTrafficAlertsToSegments(
  segments: PredictiveTrafficSegment[],
  alerts: TrafficAlert[]
): PredictiveTrafficSegment[] {
  if (!Array.isArray(alerts) || alerts.length === 0) return segments;
  const hasLiveSynced = alerts.some((a) => Boolean(a?.source));
  if (!hasLiveSynced) return segments;

  const alertsById = new Map<string, TrafficAlert>();
  alerts.forEach((a) => {
    if (a?.id) alertsById.set(a.id, a);
  });

  return segments.map((seg) => {
    // Keep verified TomTom live probe data if already active
    if (seg.dataSource === 'tomtom_live_flow') return seg;

    const alertId = SEGMENT_TO_LIVE_ALERT_ID[seg.id];
    const alert = alertId ? alertsById.get(alertId) : undefined;
    if (!alert || !alert.source) return seg;

    // Only propagate Tanah Rata commercial delays to Ringlet valley stretch when severe
    if (
      seg.id === 'central-ringlet-tanah-rata' &&
      alert.status !== 'heavy' &&
      alert.status !== 'congested' &&
      alert.status !== 'closed'
    ) {
      const clearSpeed = Math.round(seg.freeFlowSpeedKmh * 0.9);
      return {
        ...seg,
        speedKmh: clearSpeed,
        delayMins: 0,
        condition: 'clear',
        color: '#10b981',
        statusLabel: 'Free Flow',
        confidence: 0.9,
        fallbackReason: `Synced via ${alert.source} (${alert.reportedTime || 'Live MYT'})`,
      };
    }

    // Foothill / ascent buffer segments step down one level from waterfall choke unless closed/heavy
    if (
      (seg.id === 'ft59-tapah-lowland' || seg.id === 'ft59-ascent-ringlet') &&
      alert.status === 'moderate'
    ) {
      const clearSpeed = Math.round(seg.freeFlowSpeedKmh * 0.88);
      return {
        ...seg,
        speedKmh: clearSpeed,
        delayMins: 1,
        condition: 'clear',
        color: '#10b981',
        statusLabel: 'Free Flow',
        confidence: 0.9,
        fallbackReason: `Synced via ${alert.source} (${alert.reportedTime || 'Live MYT'})`,
      };
    }

    const freeFlow = Math.max(18, seg.freeFlowSpeedKmh);
    let speedKmh = seg.speedKmh;
    let delayMins = Math.max(0, Number(alert.delayMinutes || 0));
    let condition: TrafficCondition = 'clear';
    let color = '#10b981';
    let statusLabel = 'Free Flow';

    if (alert.status === 'closed') {
      speedKmh = alert.speedKmh && alert.speedKmh > 0 ? alert.speedKmh : 8;
      delayMins = Math.max(30, delayMins || 35);
      condition = 'gridlock';
      color = '#dc2626';
      statusLabel = 'Road Disruption / Gridlock';
    } else if (alert.status === 'heavy' || alert.status === 'congested') {
      speedKmh =
        alert.speedKmh && alert.speedKmh > 0
          ? alert.speedKmh
          : Math.max(14, Math.round(freeFlow * 0.38));
      delayMins = Math.max(10, delayMins || 16);
      condition = speedKmh <= 12 ? 'gridlock' : 'heavy';
      color = condition === 'gridlock' ? '#dc2626' : '#ef4444';
      statusLabel = condition === 'gridlock' ? 'Critical Gridlock' : 'Heavy Delays';
    } else if (alert.status === 'moderate') {
      speedKmh =
        alert.speedKmh && alert.speedKmh > 0
          ? alert.speedKmh
          : Math.max(22, Math.round(freeFlow * 0.62));
      delayMins = Math.max(4, delayMins || 8);
      condition = 'moderate';
      color = '#f59e0b';
      statusLabel = 'Moderate Crawl';
    } else {
      speedKmh =
        alert.speedKmh && alert.speedKmh > 0
          ? Math.min(freeFlow, Math.max(Math.round(freeFlow * 0.78), alert.speedKmh))
          : Math.round(freeFlow * 0.9);
      delayMins = 0;
      condition = 'clear';
      color = '#10b981';
      statusLabel = 'Free Flow';
    }

    return {
      ...seg,
      speedKmh,
      delayMins,
      condition,
      color,
      statusLabel,
      confidence: 0.91,
      advisory: alert.message ? `${alert.message}` : seg.advisory,
      fallbackReason: `Synced via ${alert.source}${alert.reportedTime ? ` (${alert.reportedTime})` : ''}`,
    };
  });
}

/**
 * Dynamically adjusts road segments whenever active community/admin/telemetry incidents exist
 * near a highland stretch, turning affected routes amber/red/gridlock in real time.
 */
export function applyHazardImpactToSegments(
  segments: PredictiveTrafficSegment[],
  hazards: CamgoHazard[]
): HazardImpactedSegment[] {
  const activeHazards = hazards.filter(
    (h) =>
      h &&
      h.status !== 'cleared' &&
      !(h.corridorStatus === 'monitored' && h.severity === 'low') &&
      Number.isFinite(Number(h.lat)) &&
      Number.isFinite(Number(h.lng))
  );
  if (activeHazards.length === 0) return segments;

  return segments.map((seg) => {
    let minSpeedFactor = 1.0;
    let totalExtraDelay = 0;
    const matchedTitles: string[] = [];

    activeHazards.forEach((hazard) => {
      const hLat = Number(hazard.lat);
      const hLng = Number(hazard.lng);
      const profile = getHazardImpactProfile(hazard);
      const distKm = minDistanceToSegmentKm(hLat, hLng, seg.coordinates);

      const corridorMatches =
        hazard.corridor &&
        (hazard.corridor === seg.corridor ||
          (hazard.corridor === 'central_highlands' && seg.corridor === 'central'));

      if (distKm <= profile.radiusKm || (corridorMatches && distKm <= profile.radiusKm * 1.35)) {
        const proximityWeight = Math.max(0.4, 1 - distKm / (profile.radiusKm * 1.5));
        const adjustedFactor = 1 - (1 - profile.speedMultiplier) * proximityWeight;
        minSpeedFactor = Math.min(minSpeedFactor, adjustedFactor);
        totalExtraDelay += Math.round(profile.extraDelayMins * proximityWeight);
        matchedTitles.push(hazard.title);
      }
    });

    if (matchedTitles.length === 0) return seg;

    const impactedSpeed = Math.max(6, Math.round(seg.speedKmh * minSpeedFactor));
    const impactedDelay = seg.delayMins + totalExtraDelay;
    const { condition, color, statusLabel } = classifyTrafficSpeed(
      impactedSpeed,
      seg.freeFlowSpeedKmh
    );

    return {
      ...seg,
      speedKmh: impactedSpeed,
      delayMins: impactedDelay,
      condition,
      color,
      statusLabel,
      incidentImpactCount: matchedTitles.length,
      impactingHazardTitles: matchedTitles,
      advisory: `⚠️ Incident Alert (${matchedTitles[0]}): Flow slowed to ${impactedSpeed} km/h (+${totalExtraDelay}m queue). ${seg.advisory}`,
    };
  });
}

/**
 * Spatial-Temporal Incident Traffic Flow Predictor:
 * Evaluates road geometry, time-of-day load, and hazard severity to forecast bottleneck
 * speed, queue length, trend, and smart highland bypass routes.
 */
export function predictHazardTrafficImpact(
  hazard: CamgoHazard,
  segments: PredictiveTrafficSegment[],
  targetDate: Date = new Date(),
  allActiveHazards: CamgoHazard[] = []
): HazardTrafficImpactPrediction {
  const hLat = Number(hazard.lat) || CAMERON_TRAFFIC_CENTER.lat;
  const hLng = Number(hazard.lng) || CAMERON_TRAFFIC_CENTER.lon;
  const profile = getHazardImpactProfile(hazard);

  const hour = targetDate.getHours() + targetDate.getMinutes() / 60;
  const day = targetDate.getDay();
  const isWeekend = day === 0 || day === 6;

  // Time-of-day traffic pressure amplifies incident tailback during busy windows
  let demandMultiplier = 1.0;
  if (hour >= 22.0 || hour < 6.5) {
    demandMultiplier = 0.55;
  } else if (isWeekend && hour >= 9.5 && hour <= 17.5) {
    demandMultiplier = 1.35;
  } else if (hour >= 10.5 && hour <= 18.5) {
    demandMultiplier = 1.15;
  }

  const nearbySegments = segments
    .map((seg) => ({
      seg,
      distKm: minDistanceToSegmentKm(hLat, hLng, seg.coordinates),
    }))
    .sort((a, b) => a.distKm - b.distKm)
    .filter((entry, idx) => entry.distKm <= 6.5 || idx < 2);

  const affectedSegments = nearbySegments.slice(0, 3).map(({ seg, distKm }) => {
    const proximityWeight = Math.max(0.45, 1 - distKm / 7.0);
    const factor = 1 - (1 - profile.speedMultiplier) * proximityWeight;
    const predictedSpeed = Math.max(6, Math.round(seg.speedKmh * factor));
    const addedDelay = Math.max(
      2,
      Math.round(profile.extraDelayMins * proximityWeight * demandMultiplier)
    );
    const { condition, color } = classifyTrafficSpeed(predictedSpeed, seg.freeFlowSpeedKmh);
    return {
      id: seg.id,
      name: seg.name,
      predictedSpeedKmh: predictedSpeed,
      baselineSpeedKmh: seg.speedKmh,
      addedDelayMins: addedDelay,
      condition,
      color,
    };
  });

  const primary = affectedSegments[0];
  const predictedSpeedKmh = primary ? primary.predictedSpeedKmh : 18;
  const baselineSpeedKmh = primary ? primary.baselineSpeedKmh : 42;
  const predictedDelayMins = primary
    ? primary.addedDelayMins
    : Math.round(profile.extraDelayMins * demandMultiplier);
  const congestionSpreadKm = Number((profile.spreadKm * demandMultiplier).toFixed(1));

  const flowTrend: 'worsening' | 'peaking' | 'stabilizing' =
    hour >= 20.5 || hour < 6.0
      ? 'stabilizing'
      : isWeekend && hour >= 9.0 && hour <= 14.0
        ? 'worsening'
        : hour >= 14.0 && hour <= 18.5
          ? 'peaking'
          : 'stabilizing';

  const combinedHazards = [
    hazard,
    ...allActiveHazards.filter((item) => item && item.id !== hazard.id),
  ];

  // Derive corridor duration inputs from active traffic segments where available
  const segSpeedById = (ids: string[]): { currentSecs: number; freeSecs: number } | null => {
    const matched = segments.filter((s) => ids.includes(s.id));
    if (matched.length === 0) return null;
    const avgCur =
      matched.reduce((acc, s) => acc + Math.max(8, s.speedKmh), 0) / matched.length;
    const avgFree =
      matched.reduce((acc, s) => acc + Math.max(15, s.freeFlowSpeedKmh), 0) / matched.length;
    return {
      freeSecs: Math.round((45 / avgFree) * 3600),
      currentSecs: Math.round((45 / avgCur) * 3600),
    };
  };

  const sp = segSpeedById(['ft185-flatland', 'ft185-pos-slim', 'ft185-blue-valley']);
  const tp = segSpeedById(['ft59-tapah-lowland', 'ft59-lata-iskandar-choke', 'ft59-ascent-ringlet']);
  const sk = segSpeedById(['ft102-csr-expressway', 'ft102-mountain-sweep']);

  const spatialTemporalModel = evaluateSpatialTemporalNetwork({
    targetDate,
    hazards: combinedHazards,
    corridorInputs: [
      ...(sp
        ? [
            {
              corridorId: 'simpang_pulai_ft185' as const,
              currentDurationSecs: sp.currentSecs,
              freeFlowDurationSecs: sp.freeSecs,
              source: 'historical_baseline' as const,
            },
          ]
        : []),
      ...(tp
        ? [
            {
              corridorId: 'tapah_ft59' as const,
              currentDurationSecs: tp.currentSecs,
              freeFlowDurationSecs: tp.freeSecs,
              source: 'historical_baseline' as const,
            },
          ]
        : []),
      ...(sk
        ? [
            {
              corridorId: 'sungai_koyan_ft102' as const,
              currentDurationSecs: sk.currentSecs,
              freeFlowDurationSecs: sk.freeSecs,
              source: 'historical_baseline' as const,
            },
          ]
        : []),
    ],
  });

  const incidentAdvisory = evaluateIntraHighlandIncidentAdvisory({
    ...hazard,
    lat: hLat,
    lng: hLng,
  });

  const recommendedBypass = incidentAdvisory.exactReroute;
  const recommendedBypassBm = incidentAdvisory.exactRerouteBm;

  const affectedCorridor = primary ? primary.name : hazard.location || 'Cameron Highlands FT59 Spine';

  const trendTextEn =
    flowTrend === 'worsening'
      ? `Inflow wave peaking around ${spatialTemporalModel.peakWaveHorizon} at ${spatialTemporalModel.peakSpineNodeName} along FT59`
      : flowTrend === 'peaking'
        ? `Peak single-spine bottleneck active near ${affectedCorridor}`
        : 'Off-peak demand allows faster dispersal along FT59';
  const trendTextBm =
    flowTrend === 'worsening'
      ? `Gelombang aliran masuk memuncak sekitar ${spatialTemporalModel.peakWaveHorizon} di ${spatialTemporalModel.peakSpineNodeName} sepanjang FT59`
      : flowTrend === 'peaking'
        ? `Kesesakan tulang belakang tunggal FT59 berada di tahap puncak`
        : 'Aliran luar puncak membantu kesesakan FT59 surut lebih cepat';

  const summary = `${affectedCorridor} slowed from ${baselineSpeedKmh} km/h to ~${predictedSpeedKmh} km/h (+${predictedDelayMins}m delay, ~${congestionSpreadKm} km tailback). ${trendTextEn}.`;
  const summaryBm = `${affectedCorridor} perlahan dari ${baselineSpeedKmh} km/j ke ~${predictedSpeedKmh} km/j (+${predictedDelayMins}m lewat, barisan ~${congestionSpreadKm} km). ${trendTextBm}.`;

  return {
    hazardId: hazard.id,
    affectedCorridor,
    affectedSegments,
    predictedSpeedKmh,
    baselineSpeedKmh,
    predictedDelayMins,
    congestionSpreadKm,
    flowTrend,
    recommendedBypass,
    recommendedBypassBm,
    summary,
    summaryBm,
    incidentAdvisory,
    spatialTemporalModel,
  };
}

export type CoreCorridorStatus = 'Smooth' | 'Moderate' | 'Heavy' | 'Blocked';

export interface CoreCorridorCapsule {
  id: 'ringlet-tanah-rata' | 'brinchang-kea-farm' | 'simpang-pulai' | 'tapah-ringlet';
  name: string;
  shortTitle: string;
  corridorKey: 'central' | 'simpang-pulai' | 'tapah';
  midpoint: [number, number];
  zoom: number;
  status: CoreCorridorStatus;
  currentSpeed: number;
  freeFlowSpeed: number;
  delayMinutes: number;
  confidence: number;
  probeLabel: 'Live Probe' | 'Estimated (Low Probe)';
  summary: string;
}

const LAST_LIVE_TRAFFIC_STORAGE_KEY = 'camgo_last_live_traffic_v1';
let cachedTrafficPayload: any = null;
let trafficPayloadTimestamp = 0;
let lastTrafficErrorTimestamp = 0;
let trafficInFlightPromise: Promise<any> | null = null;
const TRAFFIC_TTL_MS = 300_000; // 5 minutes
const TRAFFIC_ERROR_COOLDOWN_MS = 300_000; // 5 minutes backoff on 404/5xx/HTML responses

function readPersistedTrafficPayload(): any | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_LIVE_TRAFFIC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.ok && Array.isArray(parsed.alerts) && parsed.alerts.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

function persistTrafficPayload(payload: any): void {
  try {
    if (typeof localStorage === 'undefined' || !payload) return;
    localStorage.setItem(LAST_LIVE_TRAFFIC_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function buildTrafficBaselineFallback() {
  const iso = new Date().toISOString();
  const corridorCapsules: CoreCorridorCapsule[] = [
    {
      id: 'ringlet-tanah-rata',
      name: 'Ringlet – Tanah Rata (FT59)',
      shortTitle: 'Ringlet – Tanah Rata',
      corridorKey: 'central',
      midpoint: [4.4445, 101.3792],
      zoom: 13,
      status: 'Smooth',
      currentSpeed: 41,
      freeFlowSpeed: 45,
      delayMinutes: 0,
      confidence: 0.38,
      probeLabel: 'Estimated (Low Probe)',
      summary: 'Highland baseline flow along Ringlet – Tanah Rata (FT59).',
    },
    {
      id: 'brinchang-kea-farm',
      name: 'Brinchang Town Center & Kea Farm (FT59)',
      shortTitle: 'Brinchang Town Center',
      corridorKey: 'central',
      midpoint: [4.5028, 101.4045],
      zoom: 14,
      status: 'Moderate',
      currentSpeed: 24,
      freeFlowSpeed: 38,
      delayMinutes: 8,
      confidence: 0.42,
      probeLabel: 'Estimated (Low Probe)',
      summary: 'Market & town approach active; watch midday pedestrian/stall slowdowns.',
    },
    {
      id: 'simpang-pulai',
      name: 'Simpang Pulai Route (FT185)',
      shortTitle: 'Simpang Pulai (FT185)',
      corridorKey: 'simpang-pulai',
      midpoint: [4.5680, 101.3650],
      zoom: 12,
      status: 'Smooth',
      currentSpeed: 54,
      freeFlowSpeed: 58,
      delayMinutes: 0,
      confidence: 0.41,
      probeLabel: 'Estimated (Low Probe)',
      summary: 'Wide multi-lane FT185 climb operating smoothly.',
    },
    {
      id: 'tapah-ringlet',
      name: 'Tapah – Ringlet Route (FT59)',
      shortTitle: 'Tapah – Ringlet (FT59)',
      corridorKey: 'tapah',
      midpoint: [4.3512, 101.3345],
      zoom: 12,
      status: 'Smooth',
      currentSpeed: 39,
      freeFlowSpeed: 45,
      delayMinutes: 3,
      confidence: 0.36,
      probeLabel: 'Estimated (Low Probe)',
      summary: 'Winding FT59 mountain ascent passable; watch wet hairpins near Lata Iskandar.',
    },
  ];

  return {
    ok: true,
    source: 'baseline_client_fallback',
    syncedAt: iso,
    corridorCapsules,
    gatewayUpdates: {
      ft185: { delayMins: 0, status: 'smooth', ascentSpeed: '~55 km/h', roadConditionEn: 'Wide Highway • Clear', roadConditionBm: 'Lebuhraya Luas • Lancar' },
      ft59: { delayMins: 10, status: 'smooth', ascentSpeed: '~35 km/h', roadConditionEn: 'Normal Flow / Peak Watch', roadConditionBm: 'Aliran Biasa / Pantauan' },
      ft102: { delayMins: 0, status: 'smooth', ascentSpeed: '~75 km/h', roadConditionEn: 'Clear CSR Highway', roadConditionBm: 'Lebuhraya CSR Lancar' },
      'ft185-lojing': { delayMins: 10, status: 'moderate', ascentSpeed: '~48 km/h', roadConditionEn: 'Check JKR Diversion Notice', roadConditionBm: 'Semak Lencongan JKR' },
    },
    alerts: [
      {
        id: 'alert-simpang-pulai-pos-slim',
        roadName: 'FT 185 (Simpang Pulai – Pos Slim)',
        route: 'FT 185 Simpang Pulai Corridor',
        location: 'FT185 Simpang Pulai – Pos Slim Pass',
        status: 'smooth',
        delayMinutes: 0,
        speedKmh: 58,
        message: 'Wide highland climb operating smoothly under baseline monitoring.',
        alternativeRoute: 'Use climbing lanes safely behind slow vehicles.',
        reportedTime: 'Baseline Live',
        updatedAt: iso,
        source: 'CamGo Baseline',
        coordinates: [4.568, 101.365],
      },
      {
        id: 'alert-tapah-lata-iskandar',
        roadName: 'FT 59 (Tapah – Ringlet)',
        route: 'FT 59 Tapah Corridor',
        location: 'FT59 Tapah – Lata Iskandar – Ringlet',
        status: 'smooth',
        delayMinutes: 3,
        speedKmh: 45,
        message: 'Winding pass open; watch wet corners near Lata Iskandar.',
        alternativeRoute: 'FT185 Simpang Pulai offers a wider alternative.',
        reportedTime: 'Baseline Live',
        updatedAt: iso,
        source: 'CamGo Baseline',
        coordinates: [4.3512, 101.3345],
      },
      {
        id: 'alert-blue-valley-merge',
        roadName: 'FT 185 (Blue Valley – Lojing)',
        route: 'FT 185 Lojing Corridor',
        location: 'Blue Valley Junction & FT185 Lojing Sec 84.15',
        status: 'moderate',
        delayMinutes: 10,
        speedKmh: 48,
        message: 'Diversion active near Section 84.15; route open under JKR monitoring.',
        alternativeRoute: 'FT102 Sungai Koyan – Ringlet for East Coast travel.',
        reportedTime: 'Baseline Live',
        updatedAt: iso,
        source: 'CamGo Baseline',
        coordinates: [4.6215, 101.4882],
      },
    ],
  };
}

export async function fetchLiveTrafficPayload(force = false): Promise<any> {
  const now = Date.now();
  if (!force && cachedTrafficPayload && now - trafficPayloadTimestamp < TRAFFIC_TTL_MS) {
    return cachedTrafficPayload;
  }
  const persistedFallback = cachedTrafficPayload || readPersistedTrafficPayload();
  if (!force && lastTrafficErrorTimestamp > 0 && now - lastTrafficErrorTimestamp < TRAFFIC_ERROR_COOLDOWN_MS) {
    return persistedFallback || buildTrafficBaselineFallback();
  }
  if (!force && trafficInFlightPromise) {
    return trafficInFlightPromise;
  }

  trafficInFlightPromise = (async () => {
    try {
      const storedTomTomKey = (typeof localStorage !== 'undefined' ? localStorage.getItem('tomtom_api_key') : '') || '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedTomTomKey) {
        headers['x-tomtom-key'] = storedTomTomKey.trim();
      }
      const res = await fetch('/api/traffic-live', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      if (res.status === 404 || res.status >= 500 || !res.ok) {
        lastTrafficErrorTimestamp = Date.now();
        return persistedFallback || buildTrafficBaselineFallback();
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        lastTrafficErrorTimestamp = Date.now();
        return persistedFallback || buildTrafficBaselineFallback();
      }
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.alerts) && data.alerts.length > 0) {
        cachedTrafficPayload = data;
        trafficPayloadTimestamp = Date.now();
        lastTrafficErrorTimestamp = 0;
        persistTrafficPayload(data);
        return data;
      }
      lastTrafficErrorTimestamp = Date.now();
      return persistedFallback || buildTrafficBaselineFallback();
    } catch {
      lastTrafficErrorTimestamp = Date.now();
      return persistedFallback || buildTrafficBaselineFallback();
    } finally {
      trafficInFlightPromise = null;
    }
  })();

  return trafficInFlightPromise;
}



