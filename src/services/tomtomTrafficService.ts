import { CamgoHazard, Language, TrafficAlert } from '../types';
import {
  evaluateSpatialTemporalNetwork,
  evaluateIntraHighlandIncidentAdvisory,
  SpatialTemporalNetworkModel,
  IntraHighlandIncidentAdvisory,
} from './cameronTrafficModel';
import { deduplicateHazards } from './camgoHazardsService';
import { HIGHLAND_JUNCTIONS, HIGHLAND_ROAD_POLYLINES } from '../data/highlandRoadPolylines';

function normalizeHazardCorridorToSegmentCorridor(corridor?: string): string | null {
  const raw = String(corridor || '').toLowerCase().trim();
  if (!raw) return null;
  if (raw.includes('185') || raw.includes('simpang') || raw.includes('pulai') || raw.includes('lojing') || raw.includes('gua')) {
    return 'simpang-pulai';
  }
  if (raw.includes('59') || raw.includes('tapah')) return 'tapah';
  if (raw.includes('102') || raw.includes('koyan')) return 'sungai-koyan';
  if (raw.includes('central') || raw.includes('local') || raw.includes('brinchang') || raw.includes('tanah')) {
    return 'central';
  }
  return raw;
}

const ALERT_STATUS_RANK: Record<TrafficAlert['status'], number> = {
  smooth: 0,
  moderate: 1,
  heavy: 2,
  congested: 2,
  closed: 3,
};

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
    // Tanah Rata, Brinchang & Kea Farm (Tapak Bazar MDCH Pasar Malam) spine
    if (hour >= 18.0) {
      // Kea Farm Pasar Malam (relocated from Golden Hills) stays busy Fri/Sat evenings
      if (segment.id.includes('kea')) {
        loadFactor = isPasarMalamNight ? 0.56 : 0.88;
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
      const effectiveFreeFlow =
        live.freeFlowSpeed >= 15 ? live.freeFlowSpeed : seg.freeFlowSpeedKmh;
      const { condition, color, statusLabel } = classifyTrafficSpeed(
        effectiveSpeed,
        effectiveFreeFlow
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
    probeLat: 4.5829,
    probeLng: 101.3321,
    routeOrigin: { lat: 4.54068, lng: 101.12902 },
    routeDest: {
      lat: HIGHLAND_JUNCTIONS.blueValleyJunction[0],
      lng: HIGHLAND_JUNCTIONS.blueValleyJunction[1],
    },
  },
  {
    id: 'telemetry-kampung-raja-kea-farm',
    name: 'Kampung Raja – Kea Farm (FT59)',
    corridor: 'central',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 54,
    probeLat: 4.54576,
    probeLng: 101.41741,
    routeOrigin: {
      lat: HIGHLAND_JUNCTIONS.kampungRaja[0],
      lng: HIGHLAND_JUNCTIONS.kampungRaja[1],
    },
    routeDest: {
      lat: HIGHLAND_JUNCTIONS.keaFarm[0],
      lng: HIGHLAND_JUNCTIONS.keaFarm[1],
    },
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

export const HIGHWAY_TRAFFIC_SEGMENTS: PredictiveTrafficSegment[] = [
  // --- FT 185 Simpang Pulai Gateway ---
  {
    id: 'ft185-flatland',
    name: 'FT 185 Simpang Pulai Foothill Pass',
    corridor: 'simpang-pulai',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 92,
    color: '#10b981',
    speedKmh: 88,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 0,
    confidence: 0.91,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft185-flatland'],
    advisory: 'Wide dual-lane expressway approach. Historical free-flow profile stable.',
  },
  {
    id: 'ft185-pos-slim',
    name: 'FT 185 Pos Slim Mountain Ascent',
    corridor: 'simpang-pulai',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 62,
    color: '#f59e0b',
    speedKmh: 42,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 6,
    confidence: 0.88,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft185-pos-slim'],
    advisory: 'Moderate climb behind agricultural lorries along real FT185 switchbacks to Blue Valley Junction.',
  },
  {
    id: 'ft185-blue-valley',
    name: 'FT 59 / FT 185 Kampung Raja to Blue Valley',
    corridor: 'simpang-pulai',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 60,
    color: '#10b981',
    speedKmh: 54,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 1,
    confidence: 0.87,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft185-kampung-raja-junction'],
    advisory: 'Continuous FT59/FT185 link from Kampung Raja to Blue Valley Junction (connecting seamlessly onward via Lojing to Gua Musang).',
  },
  {
    id: 'ft185-lojing-gua-musang',
    name: 'FT 185 Blue Valley – Lojing – Gua Musang',
    corridor: 'simpang-pulai',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 84,
    color: '#10b981',
    speedKmh: 76,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 0,
    confidence: 0.88,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft185-lojing-gua-musang'],
    advisory: 'Second East-West Highway (FT185) connecting Blue Valley Junction via Lojing to Gua Musang, Kelantan (~100 km). Watch for mist and heavy lorries near Lojing.',
  },

  // --- FT 59 Tapah Gateway ---
  {
    id: 'ft59-tapah-lowland',
    name: 'FT 59 Tapah Foothill Approach',
    corridor: 'tapah',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 76,
    color: '#10b981',
    speedKmh: 72,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 0,
    confidence: 0.90,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft59-tapah-lowland'],
    advisory: 'NSE Exit 132 connection to foothills. Smooth weekday flow.',
  },
  {
    id: 'ft59-lata-iskandar-approach',
    name: 'FT 59 Lata Iskandar Mountain Hairpins',
    corridor: 'tapah',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 50,
    color: '#f59e0b',
    speedKmh: 36,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 7,
    confidence: 0.86,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft59-lata-iskandar-approach'],
    advisory: '300+ tight hairpin turns. Expect slower afternoon & weekend ascent speeds.',
  },
  {
    id: 'ft59-lata-iskandar-choke',
    name: 'FT 59 Lata Iskandar Waterfall Squeeze',
    corridor: 'tapah',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 44,
    color: '#ef4444',
    speedKmh: 20,
    condition: 'heavy',
    statusLabel: 'Heavy Delays',
    delayMins: 16,
    confidence: 0.85,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft59-lata-iskandar-choke'],
    advisory: 'Roadside fruit stalls and waterfall stops compress single-lane throughput.',
  },
  {
    id: 'ft59-ascent-ringlet',
    name: 'FT 59 Lata Iskandar to Ringlet Climb',
    corridor: 'tapah',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 48,
    color: '#f59e0b',
    speedKmh: 34,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 8,
    confidence: 0.86,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft59-ascent-ringlet'],
    advisory: 'Narrow mountain climb ascending into southern Ringlet basin.',
  },

  // --- FT 102 Gua Musang / Sg Koyan Central Spine Road ---
  {
    id: 'ft102-csr-expressway',
    name: 'FT 102 Central Spine Road (Raub / Sg Koyan)',
    corridor: 'sungai-koyan',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 98,
    color: '#10b981',
    speedKmh: 94,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 0,
    confidence: 0.92,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft102-csr-expressway'],
    advisory: 'Modern dual-carriageway with consistently clear historical travel speeds.',
  },
  {
    id: 'ft102-mountain-sweep',
    name: 'FT 102 Pos Betau & Lembah Bertam to Ringlet',
    corridor: 'sungai-koyan',
    roadClass: 'expressway',
    freeFlowSpeedKmh: 72,
    color: '#10b981',
    speedKmh: 64,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 2,
    confidence: 0.89,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['ft102-mountain-sweep'],
    advisory: 'Wide-radius sweeping curves via Lembah Bertam into Ringlet with lowest historical weekend delay.',
  },

  // --- Highland Central Valley Spine (FT 59 Intra-Highland) ---
  {
    id: 'central-ringlet-tanah-rata',
    name: 'Ringlet to Tanah Rata Valley Pass',
    corridor: 'central',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 48,
    color: '#10b981',
    speedKmh: 44,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 0,
    confidence: 0.88,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-ringlet-tanah-rata'],
    advisory: 'Steady valley traffic via Habu approaching Tanah Rata municipal center.',
  },
  {
    id: 'central-tanah-rata-town',
    name: 'Tanah Rata Town Commercial Strip',
    corridor: 'central',
    roadClass: 'town_strip',
    freeFlowSpeedKmh: 45,
    color: '#ef4444',
    speedKmh: 18,
    condition: 'heavy',
    statusLabel: 'Heavy Delays',
    delayMins: 10,
    confidence: 0.90,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-tanah-rata-town'],
    advisory: 'Commercial core traffic around bus terminal, taxi ranks, and cafés.',
  },
  {
    id: 'central-golden-hills-brinchang',
    name: 'Golden Hills to Brinchang Commercial Hub',
    corridor: 'central',
    roadClass: 'town_strip',
    freeFlowSpeedKmh: 45,
    color: '#ef4444',
    speedKmh: 16,
    condition: 'heavy',
    statusLabel: 'Heavy Delays',
    delayMins: 14,
    confidence: 0.89,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-golden-hills-brinchang'],
    advisory: 'Golden Hills residential link & Brinchang town turn-off delays during peak hours. (Pasar Malam has moved to Tapak Bazar MDCH Kea Farm.)',
  },
  {
    id: 'central-kea-farm-gridlock',
    name: 'Brinchang to Kea Farm Agro Market Spine',
    corridor: 'central',
    roadClass: 'town_strip',
    freeFlowSpeedKmh: 42,
    color: '#dc2626',
    speedKmh: 11,
    condition: 'gridlock',
    statusLabel: 'Critical Gridlock',
    delayMins: 24,
    confidence: 0.87,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-kea-farm-gridlock'],
    advisory: 'Highland market bottleneck; predictive curve slows sharply 10:00 AM–5:00 PM on weekends.',
  },
  {
    id: 'central-kea-tringkap',
    name: 'Kea Farm to Tringkap & Kuala Terla',
    corridor: 'central',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 54,
    color: '#f59e0b',
    speedKmh: 38,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 4,
    confidence: 0.85,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-kea-tringkap'],
    advisory: 'Agro-market traffic disperses north along vegetable valley bends.',
  },
  {
    id: 'central-terla-raja',
    name: 'Kuala Terla to Kampung Raja Hub',
    corridor: 'central',
    roadClass: 'mountain_pass',
    freeFlowSpeedKmh: 58,
    color: '#10b981',
    speedKmh: 52,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 1,
    confidence: 0.86,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['central-terla-raja'],
    advisory: 'Smooth route linking Northern Highlands to Blue Valley / Simpang Pulai exit.',
  },

  // --- Rural Highland Plantation & Interior Stretches (Sparse Live Probe Fallback Coverage) ---
  {
    id: 'interior-kea-farm-agro-spur',
    name: 'Kea Farm Interior Orchard & Berry Spur',
    corridor: 'interior',
    roadClass: 'rural_plantation',
    freeFlowSpeedKmh: 36,
    color: '#f59e0b',
    speedKmh: 24,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 7,
    confidence: 0.84,
    dataSource: 'historical_predictive',
    coordinates: [
      [4.5028, 101.4072],
      [4.5065, 101.4105],
      [4.5095, 101.4148],
    ],
    advisory: 'Rural agro-market spur with sparse GPS probes; uses historical harvest & tourist parking speeds.',
  },
  {
    id: 'interior-boh-sg-palas',
    name: 'Boh Tea Sungai Palas Estate Road',
    corridor: 'interior',
    roadClass: 'rural_plantation',
    freeFlowSpeedKmh: 34,
    color: '#f59e0b',
    speedKmh: 21,
    condition: 'heavy',
    statusLabel: 'Heavy Delays',
    delayMins: 9,
    confidence: 0.84,
    dataSource: 'historical_predictive',
    coordinates: [
      [4.5060, 101.4120],
      [4.5105, 101.4142],
      [4.5138, 101.4158],
      [4.5162, 101.4165],
    ],
    advisory: 'Narrow single-lane plantation passing road; predictive historical delays peak 10:00 AM–3:30 PM.',
  },
  {
    id: 'interior-mossy-forest-ridge',
    name: 'Gunung Brinchang & Mossy Forest Ridge Road',
    corridor: 'interior',
    roadClass: 'rural_plantation',
    freeFlowSpeedKmh: 30,
    color: '#10b981',
    speedKmh: 24,
    condition: 'moderate',
    statusLabel: 'Moderate Crawl',
    delayMins: 4,
    confidence: 0.83,
    dataSource: 'historical_predictive',
    coordinates: [
      [4.5125, 101.3910],
      [4.5180, 101.3885],
      [4.5240, 101.3850],
      [4.5278, 101.3822],
    ],
    advisory: 'High-altitude ridge track (~2,000m); cautious passing required around blind mist bends.',
  },
  {
    id: 'interior-habu-plantation',
    name: 'Habu Boh Tea & Highland Farm Backroad',
    corridor: 'interior',
    roadClass: 'rural_plantation',
    freeFlowSpeedKmh: 42,
    color: '#10b981',
    speedKmh: 36,
    condition: 'clear',
    statusLabel: 'Free Flow',
    delayMins: 1,
    confidence: 0.85,
    dataSource: 'historical_predictive',
    coordinates: HIGHLAND_ROAD_POLYLINES['interior-habu-plantation'],
    advisory: 'Local estate spur (not a through-bypass between Ringlet and Tanah Rata).',
  },
];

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
  'ft185-lojing-gua-musang': 'alert-blue-valley-merge',
  'central-kea-tringkap': 'alert-kampung-raja-kea-farm',
  'central-terla-raja': 'alert-kampung-raja-kea-farm',
  'ft102-csr-expressway': 'alert-sg-koyan-csr',
  'ft102-mountain-sweep': 'alert-sg-koyan-csr',
};

export const ALERT_TO_SEGMENT_IDS: Record<string, string[]> = {
  'alert-kea-farm-gridlock': ['central-kea-farm-gridlock', 'interior-kea-farm-agro-spur'],
  'alert-kampung-raja-kea-farm': ['central-kea-tringkap', 'central-terla-raja'],
  'alert-golden-hills-pasarmalam': ['central-golden-hills-brinchang'],
  'alert-tanah-rata-roundabout': ['central-ringlet-tanah-rata', 'central-tanah-rata-town'],
  'alert-tapah-lata-iskandar': [
    'ft59-lata-iskandar-choke',
    'ft59-lata-iskandar-approach',
    'ft59-ascent-ringlet',
    'ft59-tapah-lowland',
  ],
  'alert-simpang-pulai-pos-slim': ['ft185-pos-slim', 'ft185-flatland'],
  'alert-sg-koyan-csr': ['ft102-mountain-sweep', 'ft102-csr-expressway'],
  'alert-blue-valley-merge': ['ft185-blue-valley', 'ft185-lojing-gua-musang'],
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
    const alertId = SEGMENT_TO_LIVE_ALERT_ID[seg.id];
    const alert = alertId ? alertsById.get(alertId) : undefined;
    if (!alert || !alert.source) return seg;

    // Google Routes TRAFFIC_AWARE takes strict precedence over single-point TomTom probes.
    // Otherwise keep verified TomTom live probe data unless the alert reports a road closure.
    const isGoogleRoutesLive =
      typeof alert.source === 'string' && alert.source.includes('Google Routes Live');
    if (seg.dataSource === 'tomtom_live_flow' && alert.status !== 'closed' && !isGoogleRoutesLive) {
      return seg;
    }

    // Foothill buffer segments step down one level from waterfall choke unless closed/heavy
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
          ? Math.min(freeFlow, alert.speedKmh)
          : Math.max(14, Math.round(freeFlow * 0.38));
      delayMins = Math.max(10, delayMins || 16);
      condition = speedKmh <= 12 ? 'gridlock' : 'heavy';
      color = condition === 'gridlock' ? '#dc2626' : '#ef4444';
      statusLabel = condition === 'gridlock' ? 'Critical Gridlock' : 'Heavy Delays';
    } else if (alert.status === 'moderate') {
      speedKmh =
        alert.speedKmh && alert.speedKmh > 0
          ? Math.min(freeFlow, alert.speedKmh)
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
  const activeHazards = deduplicateHazards(
    hazards.filter(
      (h) =>
        h &&
        h.status !== 'cleared' &&
        h.active !== false &&
        !(h.corridorStatus === 'monitored' && h.severity === 'low') &&
        Number.isFinite(Number(h.lat)) &&
        Number.isFinite(Number(h.lng))
    )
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

      const normalizedHazardCorridor = normalizeHazardCorridorToSegmentCorridor(
        hazard.corridorDetail || hazard.corridor
      );
      const corridorMatches = Boolean(
        normalizedHazardCorridor && normalizedHazardCorridor === seg.corridor
      );

      if (distKm <= profile.radiusKm || (corridorMatches && distKm <= profile.radiusKm * 1.5)) {
        const proximityWeight = Math.max(0.4, 1 - distKm / (profile.radiusKm * 1.6));
        const adjustedFactor = 1 - (1 - profile.speedMultiplier) * proximityWeight;
        minSpeedFactor = Math.min(minSpeedFactor, adjustedFactor);
        totalExtraDelay += Math.round(profile.extraDelayMins * proximityWeight);
        if (hazard.title && !matchedTitles.includes(hazard.title)) {
          matchedTitles.push(hazard.title);
        }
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

const CONDITION_RANK: Record<TrafficCondition, number> = {
  clear: 0,
  moderate: 1,
  heavy: 2,
  gridlock: 3,
};

function conditionToAlertStatus(
  condition: TrafficCondition,
  hasBlockedHazard = false
): TrafficAlert['status'] {
  if (hasBlockedHazard) return 'closed';
  if (condition === 'gridlock' || condition === 'heavy') return 'heavy';
  if (condition === 'moderate') return 'moderate';
  return 'smooth';
}

function statusToBmLabel(status: TrafficAlert['status']): string {
  switch (status) {
    case 'closed':
      return 'Laluan Ditutup';
    case 'heavy':
    case 'congested':
      return 'Trafik Sangat Sesak';
    case 'moderate':
      return 'Pergerakan Perlahan';
    case 'smooth':
    default:
      return 'Lancar & Terkawal';
  }
}

function segmentToCapsuleStatus(condition: TrafficCondition, hasBlockedHazard = false): CoreCorridorStatus {
  if (hasBlockedHazard || condition === 'gridlock') return 'Blocked';
  if (condition === 'heavy') return 'Heavy';
  if (condition === 'moderate') return 'Moderate';
  return 'Smooth';
}

const CANONICAL_MONITORED_ALERT_TEMPLATES: Record<
  string,
  {
    roadName: string;
    route: string;
    location: string;
    coordinates: { lat: number; lng: number };
    alternativeRoute: string;
    alternativeRouteBm: string;
  }
> = {
  'alert-kea-farm-gridlock': {
    roadName: 'FT 59 (Brinchang – Kea Farm)',
    route: 'Highland Central Spine',
    location: 'Kea Farm Market & Nova Highland Approach',
    coordinates: { lat: 4.5028, lng: 101.4072 },
    alternativeRoute:
      'Visit Kea Farm before 9:30 AM or after 5:30 PM; park in Brinchang town during midday peak.',
    alternativeRouteBm:
      'Lawat Kea Farm sebelum 9:30 pagi atau selepas 5:30 petang; parkir di Brinchang pada waktu puncak tengah hari.',
  },
  'alert-kampung-raja-kea-farm': {
    roadName: 'FT 59 (Kampung Raja – Kea Farm)',
    route: 'Highland Central Spine',
    location: 'Kampung Raja – Kuala Terla – Tringkap – Kea Farm',
    coordinates: { lat: 4.536, lng: 101.418 },
    alternativeRoute:
      'Visit Kea Farm before 9:30 AM or pause at Tringkap / Rose Valley stalls outside peak agro-market hours.',
    alternativeRouteBm:
      'Lawat Kea Farm sebelum 9:30 pagi atau singgah di Tringkap / Rose Valley di luar waktu puncak pasar agro.',
  },
  'alert-golden-hills-pasarmalam': {
    roadName: 'FT 59 (Brinchang / Golden Hills Pasar Malam)',
    route: 'Highland Central Spine',
    location: 'Brinchang Town Center & Golden Hills Pasar Malam',
    coordinates: { lat: 4.4926, lng: 101.3886 },
    alternativeRoute:
      'Arrive before 4:30 PM or use Jalan Sungai Ruil (light vehicles only) outside peak market hours.',
    alternativeRouteBm:
      'Tiba sebelum 4:30 petang atau guna Jalan Sungai Ruil (kenderaan ringan sahaja) di luar waktu puncak pasar malam.',
  },
  'alert-tanah-rata-roundabout': {
    roadName: 'FT 59 (Ringlet – Tanah Rata)',
    route: 'Highland Central Spine',
    location: 'Ringlet – Tanah Rata Town Center & Terminal Roundabout',
    coordinates: { lat: 4.4715, lng: 101.3805 },
    alternativeRoute:
      'Use MDCH public bays away from Main Road frontage during commercial peak hours.',
    alternativeRouteBm:
      'Gunakan parkir awam MDCH jauh dari jalan utama semasa waktu puncak bandar.',
  },
  'alert-tapah-lata-iskandar': {
    roadName: 'FT 59 (Tapah – Ringlet)',
    route: 'Tapah Corridor (FT 59)',
    location: 'FT59 Tapah – Lata Iskandar – Ringlet',
    coordinates: { lat: 4.331, lng: 101.328 },
    alternativeRoute: 'Use FT185 Simpang Pulai or FT102 Sungai Koyan for a wider multi-lane climb.',
    alternativeRouteBm: 'Gunakan FT185 Simpang Pulai atau FT102 Sungai Koyan untuk laluan lebih lebar.',
  },
  'alert-simpang-pulai-pos-slim': {
    roadName: 'FT 185 (Simpang Pulai – Pos Slim)',
    route: 'Simpang Pulai Corridor (FT 185)',
    location: 'FT185 Simpang Pulai – Pos Slim Pass',
    coordinates: { lat: 4.56, lng: 101.22 },
    alternativeRoute:
      'Use dedicated uphill crawler passing lanes safely behind slow agricultural trucks.',
    alternativeRouteBm:
      'Gunakan lorong mendaki berkembar dengan selamat di belakang lori muatan perlahan.',
  },
  'alert-sg-koyan-csr': {
    roadName: 'FT 102 (Sungai Koyan – Ringlet)',
    route: 'Sungai Koyan Corridor (FT 102)',
    location: 'FT102 Sungai Koyan – Ringlet (CSR Entry)',
    coordinates: { lat: 4.351, lng: 101.528 },
    alternativeRoute: 'Best high-speed corridor for Southern Cameron Highlands (Ringlet / Tanah Rata).',
    alternativeRouteBm: 'Koridor terpantas untuk ke selatan Cameron Highlands (Ringlet / Tanah Rata).',
  },
  'alert-blue-valley-merge': {
    roadName: 'FT 185 (Blue Valley – Lojing)',
    route: 'FT 185 Lojing Corridor',
    location: 'Blue Valley Junction & FT185 Lojing Sec 84.15',
    coordinates: { lat: 4.6215, lng: 101.4882 },
    alternativeRoute: 'Use FT102 Sungai Koyan – Ringlet if East Coast slope diversions delay Lojing.',
    alternativeRouteBm: 'Gunakan FT102 Sungai Koyan – Ringlet jika lencongan Lojing melambatkan perjalanan.',
  },
};

const CORE_CORRIDOR_SPECS: Array<{
  id: CoreCorridorCapsule['id'];
  name: string;
  shortTitle: string;
  corridorKey: 'central' | 'simpang-pulai' | 'tapah' | 'sungai-koyan';
  midpoint: [number, number];
  zoom: number;
  segmentIds: string[];
  freeFlowFallbackKmh: number;
  keywords: string[];
}> = [
  {
    id: 'ringlet-tanah-rata',
    name: 'Ringlet – Tanah Rata (FT59)',
    shortTitle: 'Ringlet – Tanah Rata',
    corridorKey: 'central',
    midpoint: [4.4445, 101.3792],
    zoom: 13,
    segmentIds: ['central-ringlet-tanah-rata', 'central-tanah-rata-town'],
    freeFlowFallbackKmh: 45,
    keywords: ['ringlet', 'tanah rata', 'habu', 'boh', 'terminal'],
  },
  {
    id: 'brinchang-kea-farm',
    name: 'Brinchang Town Center & Kea Farm (FT59)',
    shortTitle: 'Brinchang – Kea Farm',
    corridorKey: 'central',
    midpoint: [4.5028, 101.4045],
    zoom: 14,
    segmentIds: ['central-golden-hills-brinchang', 'central-kea-farm-gridlock'],
    freeFlowFallbackKmh: 38,
    keywords: ['brinchang', 'kea farm', 'golden hills', 'pasar malam', 'bazar'],
  },
  {
    id: 'kampung-raja-kea-farm',
    name: 'Kampung Raja – Kea Farm (FT59)',
    shortTitle: 'Kampung Raja – Kea Farm',
    corridorKey: 'central',
    midpoint: [4.536, 101.418],
    zoom: 13,
    segmentIds: ['central-kea-tringkap', 'central-terla-raja'],
    freeFlowFallbackKmh: 52,
    keywords: ['kampung raja', 'kg raja', 'kuala terla', 'tringkap', 'lavender', 'rose valley'],
  },
  {
    id: 'simpang-pulai',
    name: 'Simpang Pulai Route (FT185)',
    shortTitle: 'Simpang Pulai (FT185)',
    corridorKey: 'simpang-pulai',
    midpoint: [4.568, 101.365],
    zoom: 12,
    segmentIds: ['ft185-flatland', 'ft185-pos-slim', 'ft185-blue-valley'],
    freeFlowFallbackKmh: 58,
    keywords: ['simpang pulai', 'ft185', 'pos slim', 'blue valley', 'kampung raja'],
  },
  {
    id: 'tapah-ringlet',
    name: 'Tapah – Ringlet Route (FT59)',
    shortTitle: 'Tapah – Ringlet (FT59)',
    corridorKey: 'tapah',
    midpoint: [4.3512, 101.3345],
    zoom: 12,
    segmentIds: ['ft59-lata-iskandar-approach', 'ft59-lata-iskandar-choke', 'ft59-ascent-ringlet'],
    freeFlowFallbackKmh: 45,
    keywords: ['tapah', 'lata iskandar', 'ft59', 'batu 22', 'batu 19'],
  },
  {
    id: 'sungai-koyan',
    name: 'Sungai Koyan – Ringlet (FT102)',
    shortTitle: 'Sungai Koyan (FT102)',
    corridorKey: 'sungai-koyan',
    midpoint: [4.351, 101.528],
    zoom: 11,
    segmentIds: ['ft102-mountain-sweep', 'ft102-csr-expressway'],
    freeFlowFallbackKmh: 75,
    keywords: ['sungai koyan', 'sg koyan', 'ft102', 'pos betau', 'csr'],
  },
];

export type GatewayPatchMap = Record<
  string,
  {
    delayMins?: number;
    status?: 'smooth' | 'moderate' | 'heavy';
    ascentSpeed?: string;
    roadConditionEn?: string;
    roadConditionBm?: string;
  }
>;

let sharedSyncedGatewayUpdates: GatewayPatchMap = {};
let sharedSyncedCorridorCapsules: CoreCorridorCapsule[] = [];

export function getSyncedGatewayUpdates(): GatewayPatchMap {
  return sharedSyncedGatewayUpdates;
}

export function setSyncedGatewayUpdates(next: GatewayPatchMap): void {
  if (next && typeof next === 'object') {
    sharedSyncedGatewayUpdates = next;
  }
}

export function getSyncedCorridorCapsules(): CoreCorridorCapsule[] {
  return sharedSyncedCorridorCapsules;
}

export function setSyncedCorridorCapsules(next: CoreCorridorCapsule[]): void {
  if (Array.isArray(next) && next.length > 0) {
    sharedSyncedCorridorCapsules = next;
  }
}

export function areTrafficAlertListsEquivalent(a: TrafficAlert[], b: TrafficAlert[]): boolean {
  if (a.length !== b.length) return false;
  const mapB = new Map<string, TrafficAlert>();
  b.forEach((item) => {
    if (item?.id) mapB.set(item.id, item);
  });
  return a.every((item) => {
    const other = mapB.get(item.id);
    if (!other) return false;
    return (
      item.status === other.status &&
      (item.speedKmh ?? null) === (other.speedKmh ?? null) &&
      (item.delayMinutes ?? 0) === (other.delayMinutes ?? 0) &&
      (item.message || '') === (other.message || '')
    );
  });
}

export function buildSyncedCorridorCapsulesFromSegments(
  segments: HazardImpactedSegment[],
  hazards: CamgoHazard[] = [],
  existingLiveCapsules: CoreCorridorCapsule[] = []
): CoreCorridorCapsule[] {
  const segById = new Map<string, HazardImpactedSegment>();
  segments.forEach((s) => segById.set(s.id, s));

  return CORE_CORRIDOR_SPECS.map((spec) => {
    const matchedSegs = spec.segmentIds
      .map((id) => segById.get(id))
      .filter((s): s is HazardImpactedSegment => Boolean(s));

    const worstSeg = matchedSegs.reduce<HazardImpactedSegment | undefined>((best, cur) => {
      if (!best) return cur;
      return CONDITION_RANK[cur.condition] > CONDITION_RANK[best.condition] ? cur : best;
    }, undefined);

    const corridorHazards = hazards.filter((h) => {
      if (!h || h.status === 'cleared') return false;
      const hLat = Number(h.lat);
      const hLng = Number(h.lng);
      const withinDist =
        Number.isFinite(hLat) &&
        Number.isFinite(hLng) &&
        hLat !== 0 &&
        approxDistanceKm(hLat, hLng, spec.midpoint[0], spec.midpoint[1]) <= 6.0;
      const blob = `${h.title || ''} ${h.location || ''} ${h.landmark || ''} ${h.corridor || ''}`.toLowerCase();
      return withinDist || spec.keywords.some((kw) => blob.includes(kw));
    });

    const hasBlockedHazard = corridorHazards.some(
      (h) => h.corridorStatus === 'closed' || h.type === 'road_closure'
    );
    const liveCap = existingLiveCapsules.find((c) => c.id === spec.id);

    const condition = worstSeg?.condition || 'clear';
    const hasClientLiveProbe = worstSeg?.dataSource === 'tomtom_live_flow';
    // Live server capsules (Google Routes TRAFFIC_AWARE / TomTom server probes) take strict
    // precedence over the static client baseline model. Only override for an active road closure.
    const preferServerCapsule = Boolean(liveCap) && !hasBlockedHazard;
    const status: CoreCorridorStatus = preferServerCapsule
      ? liveCap!.status
      : segmentToCapsuleStatus(condition, hasBlockedHazard);
    const currentSpeed = hasBlockedHazard
      ? Math.min(liveCap?.currentSpeed ?? worstSeg?.speedKmh ?? 8, 8)
      : preferServerCapsule
        ? liveCap!.currentSpeed
        : worstSeg?.speedKmh ?? liveCap?.currentSpeed ?? spec.freeFlowFallbackKmh;
    const freeFlowSpeed = preferServerCapsule
      ? liveCap!.freeFlowSpeed
      : worstSeg?.freeFlowSpeedKmh ?? liveCap?.freeFlowSpeed ?? spec.freeFlowFallbackKmh;
    const delayMinutes = hasBlockedHazard
      ? Math.max(liveCap?.delayMinutes ?? 0, worstSeg?.delayMins ?? 0, 45)
      : preferServerCapsule
        ? liveCap!.delayMinutes
        : worstSeg?.delayMins ?? liveCap?.delayMinutes ?? 0;
    const confidence = preferServerCapsule
      ? liveCap!.confidence
      : worstSeg?.confidence ?? liveCap?.confidence ?? 0.4;
    const probeLabel: 'Live Probe' | 'Estimated (Low Probe)' = preferServerCapsule
      ? liveCap!.probeLabel
      : hasClientLiveProbe && confidence >= 0.5
        ? 'Live Probe'
        : 'Estimated (Low Probe)';

    return {
      id: spec.id,
      name: spec.name,
      shortTitle: spec.shortTitle,
      corridorKey: spec.corridorKey,
      midpoint: spec.midpoint,
      zoom: spec.zoom,
      status,
      currentSpeed,
      freeFlowSpeed,
      delayMinutes,
      confidence: Number(confidence.toFixed(2)),
      probeLabel,
      summary: preferServerCapsule
        ? liveCap!.summary
        : worstSeg?.advisory ||
          liveCap?.summary ||
          `${spec.name} operating at ${currentSpeed} km/h (${status}).`,
    };
  });
}

export function buildSyncedGatewayUpdatesFromSegments(
  segments: HazardImpactedSegment[],
  existing: GatewayPatchMap = {}
): GatewayPatchMap {
  const segById = new Map<string, HazardImpactedSegment>();
  segments.forEach((s) => segById.set(s.id, s));

  const summarize = (ids: string[]) => {
    const matched = ids
      .map((id) => segById.get(id))
      .filter((s): s is HazardImpactedSegment => Boolean(s));
    if (matched.length === 0) return null;
    const worst = matched.reduce((best, cur) =>
      CONDITION_RANK[cur.condition] > CONDITION_RANK[best.condition] ? cur : best
    );
    const status: 'smooth' | 'moderate' | 'heavy' =
      worst.condition === 'gridlock' || worst.condition === 'heavy'
        ? 'heavy'
        : worst.condition === 'moderate'
          ? 'moderate'
          : 'smooth';
    return {
      status,
      delayMins: Math.max(...matched.map((m) => m.delayMins || 0)),
      ascentSpeed: `~${worst.speedKmh} km/h`,
    };
  };

  const sp = summarize(['ft185-flatland', 'ft185-pos-slim']);
  const tp = summarize(['ft59-lata-iskandar-choke', 'ft59-lata-iskandar-approach', 'ft59-ascent-ringlet']);
  const sk = summarize(['ft102-mountain-sweep', 'ft102-csr-expressway']);
  const bv = summarize(['ft185-blue-valley', 'ft185-lojing-gua-musang', 'central-terla-raja']);

  return {
    ...existing,
    ...(sp
      ? {
          ft185: {
            ...(existing.ft185 || {}),
            ...sp,
            roadConditionEn:
              sp.status === 'heavy'
                ? 'Heavy Delays • Watch Climb'
                : sp.status === 'moderate'
                  ? 'Steady / Slow Lorries'
                  : 'Wide Highway • Clear',
            roadConditionBm:
              sp.status === 'heavy'
                ? 'Sesak Teruk • Berhati-hati'
                : sp.status === 'moderate'
                  ? 'Stabil / Lori Perlahan'
                  : 'Lebuhraya Luas • Lancar',
          },
        }
      : {}),
    ...(tp
      ? {
          ft59: {
            ...(existing.ft59 || {}),
            ...tp,
            roadConditionEn:
              tp.status === 'heavy'
                ? 'Heavy Delays • Winding Climb'
                : tp.status === 'moderate'
                  ? 'Moderate Winding Crawl'
                  : 'Passable • Watch Hairpins',
            roadConditionBm:
              tp.status === 'heavy'
                ? 'Sesak Teruk • Selekoh Sempit'
                : tp.status === 'moderate'
                  ? 'Perlahan di Selekoh'
                  : 'Terkawal • Berhati-hati',
          },
        }
      : {}),
    ...(sk
      ? {
          ft102: {
            ...(existing.ft102 || {}),
            ...sk,
            roadConditionEn:
              sk.status === 'heavy'
                ? 'Incident Delays Active'
                : sk.status === 'moderate'
                  ? 'Moderate CSR Flow'
                  : 'Clear CSR Highway',
            roadConditionBm:
              sk.status === 'heavy'
                ? 'Kelewatan Insiden Aktif'
                : sk.status === 'moderate'
                  ? 'Aliran CSR Sederhana'
                  : 'Lebuhraya CSR Lancar',
          },
        }
      : {}),
    ...(bv
      ? {
          'ft185-lojing': {
            ...(existing['ft185-lojing'] || {}),
            ...bv,
            roadConditionEn:
              bv.status === 'heavy'
                ? 'Heavy Delays • Lojing Watch'
                : bv.status === 'moderate'
                  ? 'Moderate • Sec 84.15 Diversion'
                  : 'Normal Flow / Sec 84.15 Open',
            roadConditionBm:
              bv.status === 'heavy'
                ? 'Sesak Teruk • Pantauan Lojing'
                : bv.status === 'moderate'
                  ? 'Sederhana • Lencongan Sek 84.15'
                  : 'Aliran Biasa / Sek 84.15 Dibuka',
          },
        }
      : {}),
  };
}

/**
 * Reconciles TrafficAlert[] used by Live Highland Traffic with the exact
 * map traffic segments (including TomTom probes, time-of-day profiles, and active hazard impacts)
 * so Highland Navigation and Live Highland Traffic always show identical severity, speed, and delay.
 */
export function reconcileTrafficAlertsWithSegments(
  baseAlerts: TrafficAlert[],
  effectiveSegments: HazardImpactedSegment[],
  hazards: CamgoHazard[] = []
): TrafficAlert[] {
  const segById = new Map<string, HazardImpactedSegment>();
  effectiveSegments.forEach((s) => segById.set(s.id, s));

  const fallbackAlerts = buildTrafficBaselineFallback().alerts;
  const mergedById = new Map<string, TrafficAlert>();
  fallbackAlerts.forEach((item) => mergedById.set(item.id, item));
  baseAlerts.forEach((item) => {
    if (item?.id) mergedById.set(item.id, item);
  });

  const orderedIds = Object.keys(CANONICAL_MONITORED_ALERT_TEMPLATES);
  const extraAlerts = Array.from(mergedById.values()).filter(
    (a) => !CANONICAL_MONITORED_ALERT_TEMPLATES[a.id]
  );

  const nowIso = new Date().toISOString();

  const reconciledCanonical = orderedIds.map((alertId) => {
    const existing = mergedById.get(alertId);
    const tmpl = CANONICAL_MONITORED_ALERT_TEMPLATES[alertId];
    const segIds = ALERT_TO_SEGMENT_IDS[alertId] || [];
    const matchedSegs = segIds
      .map((id) => segById.get(id))
      .filter((s): s is HazardImpactedSegment => Boolean(s));

    if (matchedSegs.length === 0) {
      return (
        existing || {
          id: alertId,
          roadName: tmpl.roadName,
          route: tmpl.route,
          location: tmpl.location,
          status: 'smooth' as const,
          statusBm: 'Lancar & Terkawal',
          speedKmh: 40,
          delayMinutes: 0,
          message: `${tmpl.location} operating normally.`,
          alternativeRoute: tmpl.alternativeRoute,
          alternativeRouteBm: tmpl.alternativeRouteBm,
          reportedTime: 'Live Sync',
          updatedAt: nowIso,
          source: 'CamGo Unified Sync',
          coordinates: tmpl.coordinates,
        }
      );
    }

    const worstSeg = matchedSegs.reduce((best, cur) =>
      CONDITION_RANK[cur.condition] > CONDITION_RANK[best.condition] ? cur : best
    );

    const hasBlockedHazard = matchedSegs.some((seg) =>
      hazards.some((h) => {
        if (!h || h.status === 'cleared') return false;
        const isBlocking = h.corridorStatus === 'closed' || h.type === 'road_closure';
        if (!isBlocking) return false;
        const hLat = Number(h.lat);
        const hLng = Number(h.lng);
        return (
          Number.isFinite(hLat) &&
          Number.isFinite(hLng) &&
          minDistanceToSegmentKm(hLat, hLng, seg.coordinates) <= 4.5
        );
      })
    );

    const isLiveServerAlert =
      typeof existing?.source === 'string' &&
      (existing.source.includes('Google Routes Live') ||
        existing.source.includes('TomTom Live') ||
        existing.source.includes('Grounded AI'));

    const isGoogleRoutesAlert =
      typeof existing?.source === 'string' && existing.source.includes('Google Routes Live');

    // Never overwrite live server Google Routes TRAFFIC_AWARE alerts with a static baseline or
    // single-point client TomTom probe. Reconcile live alerts for active incidents/closures, or
    // when a non-Google server alert shares a corridor with an active live TomTom map segment.
    const hasLiveTomTomSegment = worstSeg.dataSource === 'tomtom_live_flow' && !isGoogleRoutesAlert;
    if (isLiveServerAlert && !hasBlockedHazard && !hasLiveTomTomSegment) {
      const hasIncidentImpact = matchedSegs.some((s) => (s.incidentImpactCount || 0) > 0);
      const hazardTitle = matchedSegs.find((s) => s.impactingHazardTitles?.length)?.impactingHazardTitles?.[0];
      const baseMsg = existing?.message || `${tmpl.location} traffic synced.`;
      const syncedMessage =
        hazardTitle && !baseMsg.includes(hazardTitle)
          ? `⚠️ ${hazardTitle}. ${baseMsg}`
          : baseMsg;

      if (hasIncidentImpact) {
        const impactedStatus = conditionToAlertStatus(worstSeg.condition, false);
        const currentRank = ALERT_STATUS_RANK[existing!.status] ?? 0;
        const impactedRank = ALERT_STATUS_RANK[impactedStatus] ?? 0;
        const shouldEscalate = impactedRank > currentRank;
        const nextStatus = shouldEscalate ? impactedStatus : existing!.status;
        const nextSpeed = shouldEscalate
          ? Math.max(5, Math.min(existing!.speedKmh || 999, Math.round(worstSeg.speedKmh)))
          : existing!.speedKmh;
        const nextDelay = Math.max(
          existing!.delayMinutes || 0,
          Math.round(Math.max(...matchedSegs.map((s) => s.delayMins || 0)))
        );

        return {
          ...existing!,
          id: alertId,
          status: nextStatus,
          statusBm: statusToBmLabel(nextStatus),
          speedKmh: nextSpeed,
          delayMinutes: nextDelay,
          message: syncedMessage,
          coordinates: existing?.coordinates || tmpl.coordinates,
        } as TrafficAlert;
      }

      return {
        ...existing!,
        id: alertId,
        statusBm: statusToBmLabel(existing!.status),
        message: syncedMessage,
        coordinates: existing?.coordinates || tmpl.coordinates,
      } as TrafficAlert;
    }

    const syncedStatus = conditionToAlertStatus(worstSeg.condition, hasBlockedHazard);
    const syncedSpeed = Math.max(5, Math.round(worstSeg.speedKmh));
    const syncedDelay = Math.max(
      0,
      Math.round(Math.max(...matchedSegs.map((s) => s.delayMins || 0)))
    );

    const hazardTitle = matchedSegs.find((s) => s.impactingHazardTitles?.length)?.impactingHazardTitles?.[0];
    const baseMsg = existing?.message || worstSeg.advisory || `${tmpl.location} traffic synced.`;
    const syncedMessage = hazardTitle
      ? baseMsg.includes(hazardTitle)
        ? baseMsg
        : `⚠️ ${hazardTitle}: ${syncedSpeed} km/h (+${syncedDelay}m delay). ${baseMsg}`
      : worstSeg.dataSource === 'tomtom_live_flow' && !baseMsg.includes('km/h')
        ? `TomTom Live: ${syncedSpeed} km/h (free-flow ${worstSeg.freeFlowSpeedKmh} km/h). ${baseMsg}`
        : baseMsg;

    return {
      ...(existing || {}),
      id: alertId,
      roadName: existing?.roadName || tmpl.roadName,
      route: existing?.route || tmpl.route,
      location: existing?.location || tmpl.location,
      status: syncedStatus,
      statusBm: statusToBmLabel(syncedStatus),
      speedKmh: syncedSpeed,
      delayMinutes: syncedDelay,
      message: syncedMessage,
      messageBm: existing?.messageBm,
      alternativeRoute: existing?.alternativeRoute || tmpl.alternativeRoute,
      alternativeRouteBm: existing?.alternativeRouteBm || tmpl.alternativeRouteBm,
      reportedTime: existing?.reportedTime || 'Synced Live',
      updatedAt: existing?.updatedAt || nowIso,
      source:
        worstSeg.dataSource === 'tomtom_live_flow'
          ? 'TomTom + Unified Sync'
          : existing?.source || 'CamGo Unified Sync',
      coordinates: existing?.coordinates || tmpl.coordinates,
    } as TrafficAlert;
  });

  return [...reconciledCanonical, ...extraAlerts];
}

export async function computeUnifiedTrafficSync(params: {
  baseAlerts: TrafficAlert[];
  hazards?: CamgoHazard[];
  targetDate?: Date;
  tomtomKey?: string;
  serverCorridorCapsules?: CoreCorridorCapsule[];
  serverGatewayUpdates?: GatewayPatchMap;
  signal?: AbortSignal;
}): Promise<{
  baseSegments: PredictiveTrafficSegment[];
  effectiveSegments: HazardImpactedSegment[];
  alerts: TrafficAlert[];
  corridorCapsules: CoreCorridorCapsule[];
  gatewayUpdates: GatewayPatchMap;
  stats: PredictiveFlowSummaryStats;
}> {
  const {
    baseAlerts,
    hazards = [],
    targetDate = new Date(),
    tomtomKey = getTomTomApiKey(),
    serverCorridorCapsules = [],
    serverGatewayUpdates = {},
    signal,
  } = params;

  const { segments, stats } = await enrichSegmentsWithPredictiveFlow(
    HIGHWAY_TRAFFIC_SEGMENTS,
    targetDate,
    tomtomKey,
    signal
  );

  const alertApplied = applyLiveTrafficAlertsToSegments(segments, baseAlerts);
  const effectiveSegments = applyHazardImpactToSegments(alertApplied, hazards);
  const alerts = reconcileTrafficAlertsWithSegments(baseAlerts, effectiveSegments, hazards);
  const effectiveServerCapsules =
    serverCorridorCapsules && serverCorridorCapsules.length > 0
      ? serverCorridorCapsules
      : sharedSyncedCorridorCapsules;
  const corridorCapsules = buildSyncedCorridorCapsulesFromSegments(
    effectiveSegments,
    hazards,
    effectiveServerCapsules
  );
  const computedGatewayUpdates = buildSyncedGatewayUpdatesFromSegments(
    effectiveSegments,
    sharedSyncedGatewayUpdates
  );
  // Preserve live server gatewayUpdates strictly over computed client baseline patches
  const hasServerGateways = serverGatewayUpdates && Object.keys(serverGatewayUpdates).length > 0;
  const gatewayUpdates: GatewayPatchMap = hasServerGateways
    ? { ...computedGatewayUpdates, ...serverGatewayUpdates }
    : Object.keys(sharedSyncedGatewayUpdates).length > 0
      ? { ...computedGatewayUpdates, ...sharedSyncedGatewayUpdates }
      : computedGatewayUpdates;

  setSyncedCorridorCapsules(corridorCapsules);
  setSyncedGatewayUpdates(gatewayUpdates);

  const syncedAvgSpeed = Math.round(
    effectiveSegments.reduce((acc, s) => acc + s.speedKmh, 0) /
      Math.max(1, effectiveSegments.length)
  );

  return {
    baseSegments: alertApplied,
    effectiveSegments,
    alerts,
    corridorCapsules,
    gatewayUpdates,
    stats: {
      ...stats,
      avgSpeedKmh: syncedAvgSpeed,
    },
  };
}

export interface CoreCorridorCapsule {
  id:
    | 'ringlet-tanah-rata'
    | 'brinchang-kea-farm'
    | 'kampung-raja-kea-farm'
    | 'simpang-pulai'
    | 'tapah-ringlet'
    | 'sungai-koyan';
  name: string;
  shortTitle: string;
  corridorKey: 'central' | 'simpang-pulai' | 'tapah' | 'sungai-koyan';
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
let trafficInFlightPromise: Promise<any> | null = null;
const TRAFFIC_TTL_MS = 45_000; // 45 seconds live freshness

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

export function buildTrafficBaselineFallback(targetDate: Date = new Date()) {
  const iso = targetDate.toISOString();
  const evaluatedSegments = HIGHWAY_TRAFFIC_SEGMENTS.map((seg) =>
    evaluateHistoricalSegmentFlow(seg, targetDate)
  );
  const segById = new Map<string, PredictiveTrafficSegment>();
  evaluatedSegments.forEach((s) => segById.set(s.id, s));

  const alerts: TrafficAlert[] = Object.keys(CANONICAL_MONITORED_ALERT_TEMPLATES).map((alertId) => {
    const tmpl = CANONICAL_MONITORED_ALERT_TEMPLATES[alertId];
    const segIds = ALERT_TO_SEGMENT_IDS[alertId] || [];
    const matched = segIds
      .map((id) => segById.get(id))
      .filter((s): s is PredictiveTrafficSegment => Boolean(s));
    const worstSeg = matched.reduce<PredictiveTrafficSegment | undefined>((best, cur) => {
      if (!best) return cur;
      return CONDITION_RANK[cur.condition] > CONDITION_RANK[best.condition] ? cur : best;
    }, undefined);
    const status = worstSeg ? conditionToAlertStatus(worstSeg.condition, false) : 'smooth';
    const speedKmh = worstSeg ? worstSeg.speedKmh : 42;
    const delayMinutes = matched.length > 0 ? Math.max(...matched.map((m) => m.delayMins || 0)) : 0;

    return {
      id: alertId,
      roadName: tmpl.roadName,
      route: tmpl.route,
      location: tmpl.location,
      status,
      statusBm: statusToBmLabel(status),
      delayMinutes,
      speedKmh,
      message: worstSeg?.advisory || `${tmpl.location} operating on highland baseline model.`,
      alternativeRoute: tmpl.alternativeRoute,
      alternativeRouteBm: tmpl.alternativeRouteBm,
      reportedTime: 'Baseline Live',
      updatedAt: iso,
      source: 'CamGo Highland Baseline',
      coordinates: tmpl.coordinates,
    };
  });

  const corridorCapsules = buildSyncedCorridorCapsulesFromSegments(evaluatedSegments, []);
  const gatewayUpdates = buildSyncedGatewayUpdatesFromSegments(evaluatedSegments, {});

  return {
    ok: true,
    source: 'baseline_client_fallback',
    syncedAt: iso,
    corridorCapsules,
    gatewayUpdates,
    alerts,
  };
}

export async function fetchLiveTrafficPayload(force = false): Promise<any> {
  const now = Date.now();
  if (!force && cachedTrafficPayload && now - trafficPayloadTimestamp < TRAFFIC_TTL_MS) {
    return cachedTrafficPayload;
  }
  const persistedRealPayload = (() => {
    const candidate = cachedTrafficPayload || readPersistedTrafficPayload();
    if (!candidate) return null;
    if (String(candidate.source || '').includes('baseline')) return null;
    return candidate;
  })();

  if (!force && trafficInFlightPromise) {
    return trafficInFlightPromise;
  }

  let requestPromise: Promise<any> | null = null;
  requestPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9500);
    const makeDegradedResponse = (reason: string) => {
      if (persistedRealPayload) {
        return {
          ...persistedRealPayload,
          degraded: true,
          degradedFallback: true,
          fallbackError: reason,
        };
      }
      return {
        ok: true,
        source: 'degraded_unavailable',
        syncedAt: new Date().toISOString(),
        alerts: [],
        corridorCapsules: [],
        gatewayUpdates: {},
        degraded: true,
        degradedFallback: true,
        fallbackError: reason,
      };
    };

    try {
      const storedTomTomKey =
        (typeof localStorage !== 'undefined' ? localStorage.getItem('tomtom_api_key') : '') || '';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      };
      if (storedTomTomKey) {
        headers['x-tomtom-key'] = storedTomTomKey.trim();
      }
      const querySuffix = force ? `?force=1&t=${Date.now()}` : `?t=${Math.floor(Date.now() / 30000)}`;
      const res = await fetch(`/api/traffic-live${querySuffix}`, {
        method: 'POST',
        headers,
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({ force }),
      });
      if (res.status === 404 || res.status >= 500 || !res.ok) {
        return makeDegradedResponse(`Live server responded HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        return makeDegradedResponse('Unexpected non-JSON response from /api/traffic-live');
      }
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.alerts) && data.alerts.length > 0) {
        if (!data.degraded) {
          cachedTrafficPayload = data;
          trafficPayloadTimestamp = Date.now();
          persistTrafficPayload(data);
        }
        return data;
      }
      return makeDegradedResponse(data?.error || 'Empty telemetry response');
    } catch (err: any) {
      return makeDegradedResponse(
        err?.name === 'AbortError'
          ? 'Live telemetry request timed out'
          : err?.message || 'Network unavailable'
      );
    } finally {
      clearTimeout(timeoutId);
      if (trafficInFlightPromise === requestPromise) {
        trafficInFlightPromise = null;
      }
    }
  })();

  trafficInFlightPromise = requestPromise;
  return requestPromise;
}



