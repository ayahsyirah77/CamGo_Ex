import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences } from './_aiRouter.js';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
} from './_security.js';

interface WaypointSpec {
  id: string;
  roadName: string;
  route: string;
  location: string;
  coords: [number, number];
  gatewayId?: 'ft185' | 'ft59' | 'ft102' | 'ft185-lojing';
  freeFlowFallbackKmh: number;
  defaultBypass: string;
}

const MONITORED_WAYPOINTS: WaypointSpec[] = [
  {
    id: 'alert-kea-farm-gridlock',
    roadName: 'FT 59 (Brinchang – Kea Farm)',
    route: 'FT 59 Central Spine',
    location: 'Kea Farm Market & Nova Highland Approach',
    coords: [4.5028, 101.4072],
    freeFlowFallbackKmh: 38,
    defaultBypass: 'Visit Kea Farm before 9:30 AM or use Habu BOH / Tanah Rata stops during midday peak',
  },
  {
    id: 'alert-tapah-lata-iskandar',
    roadName: 'FT 59 (Tapah – Ringlet)',
    route: 'FT 59 Tapah Corridor',
    location: 'FT59 Tapah – Lata Iskandar – Ringlet',
    coords: [4.331, 101.328],
    gatewayId: 'ft59',
    freeFlowFallbackKmh: 45,
    defaultBypass: 'Use FT185 Simpang Pulai or FT102 Sungai Koyan for wider multi-lane climb',
  },
  {
    id: 'alert-golden-hills-pasarmalam',
    roadName: 'FT 59 (Brinchang / Golden Hills Pasar Malam)',
    route: 'FT 59 Brinchang – Golden Hills',
    location: 'Brinchang Town Center & Golden Hills Pasar Malam',
    coords: [4.4926, 101.3886],
    freeFlowFallbackKmh: 36,
    defaultBypass: 'Use Jalan Sungai Ruil / Golden Hills (light vehicles) between Tanah Rata and Brinchang or park before 4:30 PM',
  },
  {
    id: 'alert-simpang-pulai-pos-slim',
    roadName: 'FT 185 (Simpang Pulai – Pos Slim)',
    route: 'FT 185 Simpang Pulai Corridor',
    location: 'FT185 Simpang Pulai – Pos Slim Pass',
    coords: [4.56, 101.22],
    gatewayId: 'ft185',
    freeFlowFallbackKmh: 58,
    defaultBypass: 'Stay in left lane on steep climbs behind agricultural trucks; FT102 available for south/east trips',
  },
  {
    id: 'alert-sg-koyan-csr',
    roadName: 'FT 102 (Sungai Koyan – Ringlet)',
    route: 'FT 102 Sungai Koyan Corridor',
    location: 'FT102 Sungai Koyan – Ringlet (CSR Entry)',
    coords: [4.351, 101.528],
    gatewayId: 'ft102',
    freeFlowFallbackKmh: 75,
    defaultBypass: 'FT185 Simpang Pulai for northern NSE routing',
  },
  {
    id: 'alert-tanah-rata-roundabout',
    roadName: 'FT 59 (Ringlet – Tanah Rata)',
    route: 'FT 59 Tanah Rata',
    location: 'Ringlet – Tanah Rata Town Center & Terminal Roundabout',
    coords: [4.4715, 101.3805],
    freeFlowFallbackKmh: 45,
    defaultBypass: 'Park at MDCH public bays away from Main Road frontage during lunch rush',
  },
  {
    id: 'alert-kampung-raja-kea-farm',
    roadName: 'FT 59 (Kampung Raja – Kea Farm)',
    route: 'FT 59 Northern Spine',
    location: 'Kampung Raja – Kuala Terla – Tringkap – Kea Farm',
    coords: [4.536, 101.418],
    freeFlowFallbackKmh: 52,
    defaultBypass: 'Approach Kea Farm before 9:30 AM or use Kampung Raja/Tringkap farm parking bays during peak market hours',
  },
  {
    id: 'alert-blue-valley-merge',
    roadName: 'FT 185 (Blue Valley – Lojing)',
    route: 'FT 185 Lojing Corridor',
    location: 'Blue Valley Junction & FT185 Lojing Sec 84.15',
    coords: [4.6215, 101.4882],
    gatewayId: 'ft185-lojing',
    freeFlowFallbackKmh: 55,
    defaultBypass: 'Use FT102 Sungai Koyan – Ringlet if East Coast slope diversions delay Lojing',
  },
];

interface CoreCorridorSpec {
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
  origin: [number, number];
  destination: [number, number];
  distanceKmFallback: number;
  zoom: number;
  freeFlowFallbackKmh: number;
  matchingAlertId: string;
}

const CORE_CORRIDORS: CoreCorridorSpec[] = [
  {
    id: 'ringlet-tanah-rata',
    name: 'Ringlet – Tanah Rata (FT59)',
    shortTitle: 'Ringlet – Tanah Rata',
    corridorKey: 'central',
    midpoint: [4.4445, 101.3792],
    origin: [4.4147, 101.3820],
    destination: [4.4715, 101.3805],
    distanceKmFallback: 9.8,
    zoom: 13,
    freeFlowFallbackKmh: 45,
    matchingAlertId: 'alert-tanah-rata-roundabout',
  },
  {
    id: 'brinchang-kea-farm',
    name: 'Brinchang Town Center & Kea Farm (FT59)',
    shortTitle: 'Brinchang – Kea Farm',
    corridorKey: 'central',
    midpoint: [4.4965, 101.3965],
    origin: [4.4885, 101.3872],
    destination: [4.5045, 101.4075],
    distanceKmFallback: 4.1,
    zoom: 14,
    freeFlowFallbackKmh: 38,
    matchingAlertId: 'alert-golden-hills-pasarmalam',
  },
  {
    id: 'kampung-raja-kea-farm',
    name: 'Kampung Raja – Kea Farm (FT59)',
    shortTitle: 'Kampung Raja – Kea Farm',
    corridorKey: 'central',
    midpoint: [4.536, 101.418],
    origin: [4.5683, 101.4087],
    destination: [4.5028, 101.4072],
    distanceKmFallback: 10.6,
    zoom: 13,
    freeFlowFallbackKmh: 52,
    matchingAlertId: 'alert-kampung-raja-kea-farm',
  },
  {
    id: 'simpang-pulai',
    name: 'Simpang Pulai Route (FT185)',
    shortTitle: 'Simpang Pulai (FT185)',
    corridorKey: 'simpang-pulai',
    midpoint: [4.5680, 101.3650],
    origin: [4.5335, 101.1610],
    destination: [4.5683, 101.4087],
    distanceKmFallback: 42.0,
    zoom: 12,
    freeFlowFallbackKmh: 58,
    matchingAlertId: 'alert-simpang-pulai-pos-slim',
  },
  {
    id: 'tapah-ringlet',
    name: 'Tapah – Ringlet Route (FT59)',
    shortTitle: 'Tapah – Ringlet (FT59)',
    corridorKey: 'tapah',
    midpoint: [4.3512, 101.3345],
    origin: [4.2055, 101.2665],
    destination: [4.4147, 101.3820],
    distanceKmFallback: 41.0,
    zoom: 12,
    freeFlowFallbackKmh: 45,
    matchingAlertId: 'alert-tapah-lata-iskandar',
  },
  {
    id: 'sungai-koyan',
    name: 'Sungai Koyan – Ringlet (FT102)',
    shortTitle: 'Sungai Koyan (FT102)',
    corridorKey: 'sungai-koyan',
    midpoint: [4.3510, 101.5280],
    origin: [4.2450, 101.6620],
    destination: [4.4147, 101.3820],
    distanceKmFallback: 52.0,
    zoom: 11,
    freeFlowFallbackKmh: 75,
    matchingAlertId: 'alert-sg-koyan-csr',
  },
];

type CorridorCapsuleStatus = 'Smooth' | 'Moderate' | 'Heavy' | 'Blocked';

interface SensorReading {
  waypointId: string;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  roadClosure: boolean;
  delayMinutes: number;
  congestionRatio?: number;
  status: 'smooth' | 'moderate' | 'heavy' | 'closed';
  capsuleStatus: CorridorCapsuleStatus;
  confidence: number;
  probeLabel: 'Live Probe' | 'Estimated (Low Probe)';
  provider: 'tomtom' | 'google_routes';
}

function getMalaysiaNowInfo() {
  const now = new Date();
  const formattedMyt = now.toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const timeShortMyt = now.toLocaleTimeString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  const hourNum = Number(parts.find((p) => p.type === 'hour')?.value || 12) % 24;
  const minNum = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';
  const isFriday = weekday === 'Fri';

  return {
    iso: now.toISOString(),
    formattedMyt,
    timeShortMyt,
    hourFloat: hourNum + minNum / 60,
    isWeekend,
    isFriday,
  };
}

function toCapsuleStatus(status: string): CorridorCapsuleStatus {
  const s = String(status || '').toLowerCase();
  if (s === 'closed' || s === 'blocked' || s === 'gridlock') return 'Blocked';
  if (s === 'heavy' || s === 'congested') return 'Heavy';
  if (s === 'moderate') return 'Moderate';
  return 'Smooth';
}

function classifySensorSpeed(
  currentSpeedKmh: number,
  freeFlowSpeedKmh: number,
  delayMinutes: number,
  roadClosure = false
): 'smooth' | 'moderate' | 'heavy' | 'closed' {
  if (roadClosure || currentSpeedKmh <= 5) return 'closed';
  const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;
  if (
    currentSpeedKmh <= 12 ||
    ratio < 0.5 ||
    currentSpeedKmh < 18 ||
    (freeFlowSpeedKmh >= 50 && currentSpeedKmh < 24)
  ) {
    return 'heavy';
  }
  if (ratio < 0.74 || (freeFlowSpeedKmh >= 60 && currentSpeedKmh < 44) || delayMinutes >= 8) {
    return 'moderate';
  }
  return 'smooth';
}

function computeBaselineForWaypoint(
  wp: WaypointSpec,
  nowInfo: ReturnType<typeof getMalaysiaNowInfo>
): { status: 'smooth' | 'moderate' | 'heavy'; speedKmh: number; delayMinutes: number } {
  const { hourFloat, isWeekend, isFriday } = nowInfo;
  let loadFactor = 0.92;

  if (hourFloat >= 22.0 || hourFloat < 6.5) {
    loadFactor = 0.95;
  } else if (wp.id === 'alert-kea-farm-gridlock' || wp.id === 'alert-golden-hills-pasarmalam') {
    if (isWeekend && hourFloat >= 10.0 && hourFloat <= 17.0) {
      loadFactor = wp.id === 'alert-kea-farm-gridlock' ? 0.44 : 0.56;
    } else if ((isWeekend || isFriday) && hourFloat >= 17.0 && hourFloat <= 21.3) {
      loadFactor = 0.58;
    } else if (hourFloat >= 11.5 && hourFloat <= 15.0) {
      loadFactor = 0.72;
    } else {
      loadFactor = 0.86;
    }
  } else if (wp.id === 'alert-tanah-rata-roundabout') {
    if (isWeekend && hourFloat >= 10.5 && hourFloat <= 16.5) loadFactor = 0.65;
    else if (hourFloat >= 12.0 && hourFloat <= 14.5) loadFactor = 0.75;
    else loadFactor = 0.89;
  } else if (wp.id === 'alert-tapah-lata-iskandar') {
    if (isWeekend && hourFloat >= 9.5 && hourFloat <= 16.5) loadFactor = 0.62;
    else if (isFriday && hourFloat >= 16.0 && hourFloat <= 20.5) loadFactor = 0.72;
    else loadFactor = 0.86;
  } else if (wp.id === 'alert-simpang-pulai-pos-slim') {
    loadFactor = isWeekend && hourFloat >= 10.0 && hourFloat <= 16.0 ? 0.78 : 0.9;
  } else {
    loadFactor = isWeekend && hourFloat >= 10.5 && hourFloat <= 16.5 ? 0.82 : 0.92;
  }

  const speedKmh = Math.max(10, Math.round(wp.freeFlowFallbackKmh * loadFactor));
  const refKm = wp.id.includes('kea') || wp.id.includes('golden') || wp.id.includes('tanah') ? 4.2 : 14;
  const freeMins = (refKm / Math.max(15, wp.freeFlowFallbackKmh)) * 60;
  const curMins = (refKm / Math.max(8, speedKmh)) * 60;
  const delayMinutes = Math.max(0, Math.round(curMins - freeMins));
  const status =
    loadFactor < 0.52 ? 'heavy' : loadFactor < 0.74 || delayMinutes >= 5 ? 'moderate' : 'smooth';

  return { status, speedKmh, delayMinutes };
}

type TomTomStatus =
  | 'missing_key'
  | 'ok'
  | 'rate_limited'
  | 'unauthorized'
  | 'timeout'
  | 'error';

interface TomTomProbeOutcome {
  reading: SensorReading | null;
  status: Exclude<TomTomStatus, 'missing_key'>;
  httpStatus: number | null;
}

interface TomTomFetchDiagnostics {
  readings: Map<string, SensorReading>;
  status: TomTomStatus;
  httpStatus: number | null;
}

async function fetchTomTomPointReading(
  id: string,
  coords: [number, number],
  freeFlowFallbackKmh: number,
  apiKey: string
): Promise<TomTomProbeOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${coords[0]},${coords[1]}&unit=KMPH&key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!resp.ok) {
      if (resp.status === 429) {
        return { reading: null, status: 'rate_limited', httpStatus: resp.status };
      }
      if (resp.status === 401 || resp.status === 403) {
        return { reading: null, status: 'unauthorized', httpStatus: resp.status };
      }
      return { reading: null, status: 'error', httpStatus: resp.status };
    }
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return { reading: null, status: 'error', httpStatus: resp.status };
    }

    const json: any = await resp.json();
    const seg = json?.flowSegmentData;
    if (!seg || typeof seg.currentSpeed !== 'number') {
      return { reading: null, status: 'error', httpStatus: resp.status };
    }

    const rawConfidence =
      typeof seg.confidence === 'number' && Number.isFinite(seg.confidence)
        ? Math.max(0, Math.min(1, seg.confidence))
        : 0.35;
    const isLowProbe = rawConfidence < 0.5;
    const freeFlowSpeedKmh = Math.max(15, Math.round(seg.freeFlowSpeed || freeFlowFallbackKmh));
    const roadClosure = Boolean(seg.roadClosure);
    const currentSpeedKmh =
      seg.currentSpeed > 0 || roadClosure
        ? Math.max(0, Math.round(seg.currentSpeed))
        : Math.round(freeFlowSpeedKmh * 0.85);
    const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;

    const currentTt = Number(seg.currentTravelTime || 0);
    const freeTt = Number(seg.freeFlowTravelTime || 0);
    let delayMinutes =
      currentTt > freeTt && currentTt > 0 ? Math.max(1, Math.round((currentTt - freeTt) / 60)) : 0;
    if (delayMinutes === 0 && ratio < 0.75) {
      delayMinutes = Math.round((1 - ratio) * 28);
    }

    const status = classifySensorSpeed(currentSpeedKmh, freeFlowSpeedKmh, delayMinutes, roadClosure);

    return {
      reading: {
        waypointId: id,
        currentSpeedKmh,
        freeFlowSpeedKmh,
        roadClosure,
        delayMinutes: roadClosure ? Math.max(45, delayMinutes) : delayMinutes,
        status,
        capsuleStatus: toCapsuleStatus(status),
        confidence: Number(rawConfidence.toFixed(2)),
        probeLabel: isLowProbe ? 'Estimated (Low Probe)' : 'Live Probe',
        provider: 'tomtom',
      },
      status: 'ok',
      httpStatus: resp.status,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === 'AbortError') ||
      (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError');
    return {
      reading: null,
      status: isAbort ? 'timeout' : 'error',
      httpStatus: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTomTomFlowForWaypoints(apiKey: string): Promise<TomTomFetchDiagnostics> {
  const results = new Map<string, SensorReading>();
  if (!apiKey) {
    return {
      readings: results,
      status: 'missing_key',
      httpStatus: null,
    };
  }

  const targets: Array<{ id: string; coords: [number, number]; freeFlowFallbackKmh: number }> = [
    ...MONITORED_WAYPOINTS.map((wp) => ({
      id: wp.id,
      coords: wp.coords,
      freeFlowFallbackKmh: wp.freeFlowFallbackKmh,
    })),
    ...CORE_CORRIDORS.map((c) => ({
      id: `corridor:${c.id}`,
      coords: c.midpoint,
      freeFlowFallbackKmh: c.freeFlowFallbackKmh,
    })),
  ];

  const settled = await Promise.allSettled(
    targets.map(async (t) => ({
      id: t.id,
      outcome: await fetchTomTomPointReading(t.id, t.coords, t.freeFlowFallbackKmh, apiKey),
    }))
  );

  const outcomes: TomTomProbeOutcome[] = [];
  for (const entry of settled) {
    if (entry.status === 'fulfilled') {
      outcomes.push(entry.value.outcome);
      if (entry.value.outcome.reading) {
        results.set(entry.value.id, entry.value.outcome.reading);
      }
    } else {
      outcomes.push({ reading: null, status: 'error', httpStatus: null });
    }
  }

  if (results.size > 0) {
    const okOutcome = outcomes.find((o) => o.status === 'ok');
    return {
      readings: results,
      status: 'ok',
      httpStatus: okOutcome?.httpStatus ?? 200,
    };
  }

  const priority: Array<Exclude<TomTomStatus, 'missing_key' | 'ok'>> = [
    'unauthorized',
    'rate_limited',
    'timeout',
    'error',
  ];
  for (const candidate of priority) {
    const match = outcomes.find((o) => o.status === candidate);
    if (match) {
      return {
        readings: results,
        status: match.status,
        httpStatus: match.httpStatus,
      };
    }
  }

  return {
    readings: results,
    status: 'error',
    httpStatus: null,
  };
}

interface GoogleRoutesProbeOutcome {
  corridorId: string;
  matchingAlertId: string;
  reading: SensorReading | null;
  status: Exclude<TomTomStatus, 'missing_key'>;
  httpStatus: number | null;
  error: string | null;
}

interface GoogleRoutesFetchDiagnostics {
  readings: Map<string, SensorReading>;
  status: TomTomStatus;
  httpStatus: number | null;
  error: string | null;
}

function sanitizeGoogleError(raw: unknown, apiKey: string): string {
  let msg = String(raw || '').replace(/\s+/g, ' ').trim();
  if (apiKey) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  return msg.slice(0, 200) || 'Unknown Google Routes error';
}

function classifyCongestionRatio(ratio: number): 'smooth' | 'moderate' | 'heavy' {
  if (ratio > 1.4) return 'heavy';
  if (ratio >= 1.15) return 'moderate';
  return 'smooth';
}

async function fetchGoogleRoutesCorridorProbes(
  apiKey: string
): Promise<GoogleRoutesFetchDiagnostics> {
  const results = new Map<string, SensorReading>();
  if (!apiKey) {
    return {
      readings: results,
      status: 'missing_key',
      httpStatus: null,
      error: 'Missing GOOGLE_ROUTES_API_KEY',
    };
  }

  const settled = await Promise.allSettled(
    CORE_CORRIDORS.map(async (corridor): Promise<GoogleRoutesProbeOutcome> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const resp = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters',
          },
          body: JSON.stringify({
            origin: {
              location: {
                latLng: { latitude: corridor.origin[0], longitude: corridor.origin[1] },
              },
            },
            destination: {
              location: {
                latLng: { latitude: corridor.destination[0], longitude: corridor.destination[1] },
              },
            },
            travelMode: 'DRIVE',
            routingPreference: 'TRAFFIC_AWARE',
          }),
        });

        if (!resp.ok) {
          const errBody: any = await resp.json().catch(() => null);
          const googleStatus = errBody?.error?.status ? ` (${errBody.error.status})` : '';
          const googleMsg = errBody?.error?.message
            ? `: ${errBody.error.message}`
            : '';
          const formattedError = sanitizeGoogleError(
            `HTTP ${resp.status}${googleStatus}${googleMsg}`,
            apiKey
          );
          if (resp.status === 429) {
            return {
              corridorId: corridor.id,
              matchingAlertId: corridor.matchingAlertId,
              reading: null,
              status: 'rate_limited',
              httpStatus: resp.status,
              error: formattedError,
            };
          }
          if (resp.status === 401 || resp.status === 403) {
            return {
              corridorId: corridor.id,
              matchingAlertId: corridor.matchingAlertId,
              reading: null,
              status: 'unauthorized',
              httpStatus: resp.status,
              error: formattedError,
            };
          }
          return {
            corridorId: corridor.id,
            matchingAlertId: corridor.matchingAlertId,
            reading: null,
            status: 'error',
            httpStatus: resp.status,
            error: formattedError,
          };
        }

        const data: any = await resp.json().catch(() => null);
        const route = data?.routes?.[0];
        if (!route?.duration) {
          return {
            corridorId: corridor.id,
            matchingAlertId: corridor.matchingAlertId,
            reading: null,
            status: 'error',
            httpStatus: resp.status,
            error: 'No routes returned by Google Routes API',
          };
        }

        const parseDurationSecs = (val: unknown): number => {
          const match = String(val || '').match(/^(\d+(?:\.\d+)?)s$/);
          return match ? Math.max(1, Math.round(Number(match[1]))) : 0;
        };

        const curSecs = parseDurationSecs(route.duration);
        const staticSecs = parseDurationSecs(route.staticDuration) || curSecs;
        const distMeters = Number(route.distanceMeters) || corridor.distanceKmFallback * 1000;
        if (curSecs <= 0 || staticSecs <= 0 || distMeters <= 0) {
          return {
            corridorId: corridor.id,
            matchingAlertId: corridor.matchingAlertId,
            reading: null,
            status: 'error',
            httpStatus: resp.status,
            error: 'Invalid duration or distance in Google Routes response',
          };
        }

        const distKm = distMeters / 1000;
        const congestionRatio = Number((curSecs / staticSecs).toFixed(2));
        const currentSpeedKmh = Math.max(6, Math.min(110, Math.round((distKm / curSecs) * 3600)));
        const freeFlowSpeedKmh = Math.max(
          15,
          Math.min(110, Math.round((distKm / staticSecs) * 3600))
        );
        const delayMinutes = Math.max(0, Math.round((curSecs - staticSecs) / 60));
        const status = classifyCongestionRatio(congestionRatio);

        const reading: SensorReading = {
          waypointId: `corridor:${corridor.id}`,
          currentSpeedKmh,
          freeFlowSpeedKmh,
          roadClosure: false,
          delayMinutes,
          congestionRatio,
          status,
          capsuleStatus: toCapsuleStatus(status),
          confidence: 0.92,
          probeLabel: 'Live Probe',
          provider: 'google_routes',
        };
        return {
          corridorId: corridor.id,
          matchingAlertId: corridor.matchingAlertId,
          reading,
          status: 'ok',
          httpStatus: resp.status,
          error: null,
        };
      } catch (err) {
        const isAbort =
          (err instanceof Error && err.name === 'AbortError') ||
          (typeof err === 'object' &&
            err !== null &&
            (err as { name?: string }).name === 'AbortError');
        return {
          corridorId: corridor.id,
          matchingAlertId: corridor.matchingAlertId,
          reading: null,
          status: isAbort ? 'timeout' : 'error',
          httpStatus: null,
          error: isAbort
            ? 'Google Routes request timed out after 3500ms'
            : sanitizeGoogleError(
                err instanceof Error ? err.message : 'Google Routes network failure',
                apiKey
              ),
        };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const outcomes: GoogleRoutesProbeOutcome[] = [];
  for (const entry of settled) {
    if (entry.status === 'fulfilled') {
      outcomes.push(entry.value);
      if (entry.value.reading) {
        results.set(`corridor:${entry.value.corridorId}`, entry.value.reading);
        results.set(entry.value.matchingAlertId, {
          ...entry.value.reading,
          waypointId: entry.value.matchingAlertId,
        });
      }
    } else {
      outcomes.push({
        corridorId: '',
        matchingAlertId: '',
        reading: null,
        status: 'error',
        httpStatus: null,
        error: sanitizeGoogleError(entry.reason, apiKey),
      });
    }
  }

  if (results.size > 0) {
    const okOutcome = outcomes.find((o) => o.status === 'ok');
    return {
      readings: results,
      status: 'ok',
      httpStatus: okOutcome?.httpStatus ?? 200,
      error: null,
    };
  }

  const priority: Array<Exclude<TomTomStatus, 'missing_key' | 'ok'>> = [
    'unauthorized',
    'rate_limited',
    'timeout',
    'error',
  ];
  for (const candidate of priority) {
    const match = outcomes.find((o) => o.status === candidate);
    if (match) {
      return {
        readings: results,
        status: match.status,
        httpStatus: match.httpStatus,
        error: match.error || `Google Routes failed (${match.status})`,
      };
    }
  }

  return {
    readings: results,
    status: 'error',
    httpStatus: null,
    error: 'Google Routes returned no corridor readings',
  };
}

async function fetchLiveTrafficHeadlines(): Promise<
  Array<{ title: string; link: string; pubDate: string; source: string }>
> {
  const queries = [
    '"Cameron Highlands" (trafik OR sesak OR kemalangan OR "tanah runtuh" OR "jalan ditutup" OR Lojing OR Tapah OR "Simpang Pulai") when:3d',
    '"Kea Farm" OR Brinchang OR "Tanah Rata" OR "Sungai Koyan" trafik Cameron Highlands when:3d',
  ];
  const collected: Array<{ title: string; link: string; pubDate: string; source: string }> = [];
  const seen = new Set<string>();

  await Promise.allSettled(
    queries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ms&gl=MY&ceid=MY:ms`;
        const resp = await fetch(rssUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'CamGo-TrafficTelemetry/1.0' },
        });
        clearTimeout(timer);
        if (!resp.ok) return;
        const xml = await resp.text();
        const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];
        for (const itemXml of itemMatches.slice(0, 6)) {
          const title = (
            itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || ''
          ).trim();
          const link = (itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
          const pubDate = (itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '').trim();
          const source = (
            itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || 'Google News MY'
          ).trim();
          const cleanTitle = title.replace(/<[^>]+>/g, '').trim();
          if (cleanTitle && !seen.has(cleanTitle)) {
            seen.add(cleanTitle);
            collected.push({ title: cleanTitle, link, pubDate, source });
          }
        }
      } catch {
        // non-fatal RSS timeout
      }
    })
  );

  return collected.slice(0, 8);
}

function buildCoreCorridorCapsules(
  resolvedAlerts: any[],
  sensorReadings: Map<string, SensorReading>
) {
  const alertById = new Map<string, any>();
  resolvedAlerts.forEach((a) => {
    if (a?.id) alertById.set(String(a.id), a);
  });

  return CORE_CORRIDORS.map((corridor) => {
    const sensor = sensorReadings.get(`corridor:${corridor.id}`);
    const matchingAlert = alertById.get(corridor.matchingAlertId);
    const currentSpeed = sensor
      ? sensor.currentSpeedKmh
      : Number.isFinite(Number(matchingAlert?.speedKmh)) && Number(matchingAlert.speedKmh) > 0
        ? Math.round(Number(matchingAlert.speedKmh))
        : corridor.freeFlowFallbackKmh;
    const freeFlowSpeed = sensor ? sensor.freeFlowSpeedKmh : corridor.freeFlowFallbackKmh;
    const delayMinutes = sensor
      ? sensor.delayMinutes
      : Math.max(0, Number(matchingAlert?.delayMinutes || 0));
    const status: CorridorCapsuleStatus = sensor
      ? sensor.capsuleStatus
      : toCapsuleStatus(matchingAlert?.status || 'smooth');
    const confidence = sensor ? sensor.confidence : 0.4;
    const probeLabel: 'Live Probe' | 'Estimated (Low Probe)' =
      sensor && sensor.confidence >= 0.5 ? 'Live Probe' : 'Estimated (Low Probe)';

    return {
      id: corridor.id,
      name: corridor.name,
      shortTitle: corridor.shortTitle,
      corridorKey: corridor.corridorKey,
      midpoint: corridor.midpoint,
      zoom: corridor.zoom,
      status,
      currentSpeed,
      freeFlowSpeed,
      delayMinutes,
      confidence,
      probeLabel,
      summary: String(
        matchingAlert?.message ||
          `${corridor.name} operating at ${currentSpeed} km/h (${probeLabel}).`
      ),
    };
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const handlerStartMs = Date.now();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-tomtom-key'
  );
  // Strict no-store so live traffic is never served stale by CDN/Edge/Proxy/Browser caches
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const rl = checkRateLimit(`traffic-live:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return res
      .status(429)
      .json({ ok: false, error: 'Too many live traffic requests. Please try again shortly.' });
  }

  const nowInfo = getMalaysiaNowInfo();
  const headerKey =
    typeof req.headers['x-tomtom-key'] === 'string' ? req.headers['x-tomtom-key'].trim() : '';
  const bodyKey = typeof req.body?.tomtomKey === 'string' ? req.body.tomtomKey.trim() : '';
  const candidateKey =
    headerKey ||
    bodyKey ||
    (process.env.TOMTOM_API_KEY || process.env.VITE_TOMTOM_API_KEY || '').trim();
  const tomtomKey = /^[a-zA-Z0-9_\-]{10,128}$/.test(candidateKey) ? candidateKey : '';

  const googleRoutesKey = (
    process.env.GOOGLE_ROUTES_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  const hasAiKey = Boolean(
    (process.env.GEMINI_API_KEY || '').trim() || (process.env.GROQ_API_KEY || '').trim()
  );

  // Launch optional Gemini Search enrichment IN PARALLEL with TomTom (3.5s) + RSS (2.5s)
  // so the total serverless execution budget always completes cleanly under 5-6 seconds.
  const aiEnrichmentPromise = hasAiKey
    ? (async () => {
        const aiPrompt = `Current Malaysia Time (MYT): ${nowInfo.formattedMyt} (${nowInfo.iso}).
Provide concise live road condition notes for these 8 Cameron Highlands corridors:
${MONITORED_WAYPOINTS.map((w) => `* ${w.id} -> ${w.roadName} @ ${w.location}`).join('\n')}

Check current conditions in Malaysia time (${nowInfo.formattedMyt}) for FT59 Tapah–Ringlet–Tanah Rata–Brinchang–Golden Hills–Kea Farm–Kampung Raja, FT185 Simpang Pulai–Lojing, and FT102 Sungai Koyan.
Return ONLY valid JSON:
{
  "alerts": [
    { "id": "alert-kea-farm-gridlock", "status": "smooth | moderate | heavy | closed", "delayMinutes": 0, "speedKmh": 32, "message": "Concise status note", "alternativeRoute": "Practical bypass or timing advice" }
  ],
  "gatewayUpdates": {
    "ft185": { "delayMins": 0, "status": "smooth | moderate | heavy", "ascentSpeed": "~45 km/h", "roadConditionEn": "Wide Highway • Clear", "roadConditionBm": "Lebuhraya Luas • Lancar" }
  }
}`;
        const aiRes = await runCamGoAI({
          prompt: aiPrompt,
          systemInstruction:
            'You are the CamGo live highland road telemetry engine. Return concise valid JSON grounded in real Cameron Highlands road conditions.',
          tools: [{ googleSearch: {} }],
          thinkingLevel: 'low',
          timeoutMs: 3500,
        });
        const cleanedAiText = stripMarkdownCodeFences(aiRes.text);
        const firstBrace = cleanedAiText.indexOf('{');
        const lastBrace = cleanedAiText.lastIndexOf('}');
        const jsonSlice =
          firstBrace !== -1 && lastBrace > firstBrace
            ? cleanedAiText.slice(firstBrace, lastBrace + 1)
            : cleanedAiText;
        const parsed: any = JSON.parse(jsonSlice);
        return { parsed, aiRes };
      })()
    : Promise.resolve(null);

  let sensorReadings = new Map<string, SensorReading>();
  let tomtomCount = 0;
  let tomtomStatus: TomTomStatus = tomtomKey ? 'error' : 'missing_key';
  let tomtomHttpStatus: number | null = null;
  let googleRoutesCount = 0;
  let googleRoutesStatus: TomTomStatus = googleRoutesKey ? 'error' : 'missing_key';
  let googleRoutesHttpStatus: number | null = null;
  let googleRoutesError: string | null = googleRoutesKey ? null : 'Missing GOOGLE_ROUTES_API_KEY';
  let liveHeadlines: Array<{ title: string; link: string; pubDate: string; source: string }> = [];
  let aiPayload: { parsed: any; aiRes: any } | null = null;

  try {
    const [tRes, hRes, gRes, aiResSettled] = await Promise.allSettled([
      fetchTomTomFlowForWaypoints(tomtomKey),
      fetchLiveTrafficHeadlines(),
      fetchGoogleRoutesCorridorProbes(googleRoutesKey),
      aiEnrichmentPromise,
    ]);

    if (tRes.status === 'fulfilled') {
      sensorReadings = tRes.value.readings;
      tomtomCount = sensorReadings.size;
      tomtomStatus = tRes.value.status;
      tomtomHttpStatus = tRes.value.httpStatus;
    }
    if (hRes.status === 'fulfilled') {
      liveHeadlines = hRes.value;
    }
    if (gRes.status === 'fulfilled') {
      googleRoutesStatus = gRes.value.status;
      googleRoutesHttpStatus = gRes.value.httpStatus;
      googleRoutesError = gRes.value.error;
      if (gRes.value.readings.size > 0) {
        // Google Routes TRAFFIC_AWARE takes strict precedence over TomTom estimates
        // for covered Cameron Highlands corridors so real congestion is never masked.
        gRes.value.readings.forEach((reading, key) => {
          sensorReadings.set(key, reading);
          googleRoutesCount += 1;
        });
      }
    } else {
      googleRoutesStatus = 'error';
      googleRoutesError = sanitizeGoogleError(gRes.reason, googleRoutesKey);
    }
    if (aiResSettled.status === 'fulfilled' && aiResSettled.value) {
      aiPayload = aiResSettled.value;
    }
  } catch (err) {
    if (!googleRoutesError && googleRoutesStatus !== 'ok') {
      googleRoutesError = sanitizeGoogleError(
        err instanceof Error ? err.message : 'Parallel telemetry fetch failed',
        googleRoutesKey
      );
    }
  }

  const isDegraded = googleRoutesStatus !== 'ok';

  const buildDebugPayload = (corridorsReturned: number, degraded: boolean) => ({
    googleRoutesKeyConfigured: Boolean(googleRoutesKey),
    googleRoutesStatus,
    googleRoutesHttpStatus,
    googleRoutesError,
    tomtomKeyConfigured: Boolean(tomtomKey),
    tomtomStatus,
    tomtomHttpStatus,
    corridorsReturned,
    degraded,
    durationMs: Date.now() - handlerStartMs,
    timestamp: new Date().toISOString(),
  });

  // Merge parallel results with strict sensor > AI > RSS > MYT baseline precedence
  if (aiPayload?.parsed) {
    try {
      const { parsed, aiRes } = aiPayload;
      const rawAlerts: any[] = Array.isArray(parsed?.alerts) ? parsed.alerts : [];
      const byId = new Map<string, any>();
      for (const item of rawAlerts) {
        if (item?.id) byId.set(String(item.id), item);
      }

      const alerts = MONITORED_WAYPOINTS.map((wp) => {
        const aiItem = byId.get(wp.id) || {};
        const sensor = sensorReadings.get(wp.id);

        const resolvedStatus = sensor
          ? sensor.status
          : ['smooth', 'moderate', 'heavy', 'congested', 'closed'].includes(aiItem.status)
            ? aiItem.status
            : computeBaselineForWaypoint(wp, nowInfo).status;
        const resolvedDelay = sensor
          ? sensor.delayMinutes
          : Math.max(0, Math.min(180, Number(aiItem.delayMinutes) || 0));
        const resolvedSpeed = sensor
          ? sensor.currentSpeedKmh
          : Number.isFinite(Number(aiItem.speedKmh)) && Number(aiItem.speedKmh) > 0
            ? Math.round(Number(aiItem.speedKmh))
            : computeBaselineForWaypoint(wp, nowInfo).speedKmh;

        const sensorTag =
          sensor?.provider === 'google_routes'
            ? 'Google Routes Live'
            : sensor
              ? 'TomTom Live'
              : '';

        return {
          id: wp.id,
          roadName: String(aiItem.roadName || wp.roadName),
          route: String(aiItem.route || wp.route),
          location: String(aiItem.location || wp.location),
          status: resolvedStatus,
          delayMinutes: resolvedDelay,
          speedKmh: resolvedSpeed,
          message: sensor
            ? `${sensorTag}: ${sensor.currentSpeedKmh} km/h (free-flow ${sensor.freeFlowSpeedKmh} km/h). ${String(aiItem.message || '').trim()}`.trim()
            : String(aiItem.message || `${wp.location} checked at ${nowInfo.timeShortMyt} MYT.`).trim(),
          alternativeRoute: String(aiItem.alternativeRoute || wp.defaultBypass),
          reportedTime: sensor
            ? `${sensorTag} • ${nowInfo.timeShortMyt} MYT`
            : String(aiItem.reportedTime || `${nowInfo.timeShortMyt} MYT`),
          updatedAt: nowInfo.iso,
          source: sensor ? `${sensorTag} + Grounded AI` : `Live Sync (${aiRes.model})`,
          coordinates: wp.coords,
        };
      });

      const corridorCapsules = buildCoreCorridorCapsules(alerts, sensorReadings);

      const groundingChunks: any[] = aiRes.groundingMetadata?.groundingChunks || [];
      const groundingSources = groundingChunks
        .filter((c) => c?.web?.uri)
        .map((c) => ({
          title: String(c.web.title || 'Road Advisory Source'),
          url: String(c.web.uri),
        }))
        .slice(0, 6);

      const rssSources = liveHeadlines
        .filter((h) => h.link)
        .slice(0, 3)
        .map((h) => ({ title: `${h.source}: ${h.title}`.slice(0, 80), url: h.link }));

      const mergedSources = [...groundingSources, ...rssSources].slice(0, 6);

      const gatewayUpdates = { ...(parsed?.gatewayUpdates || {}) };
      MONITORED_WAYPOINTS.forEach((wp) => {
        if (!wp.gatewayId) return;
        const sensor = sensorReadings.get(wp.id);
        if (sensor) {
          gatewayUpdates[wp.gatewayId] = {
            ...(gatewayUpdates[wp.gatewayId] || {}),
            delayMins: sensor.delayMinutes,
            status: sensor.status === 'closed' ? 'heavy' : sensor.status,
            ascentSpeed: `${sensor.currentSpeedKmh} km/h`,
          };
        }
      });

      return res.status(200).json({
        ok: true,
        degraded: isDegraded,
        alerts,
        corridorCapsules,
        gatewayUpdates,
        groundingSources: mergedSources,
        source:
          googleRoutesCount > 0
            ? 'google_routes+ai_grounding'
            : tomtomCount > 0
              ? 'tomtom+ai_grounding'
              : 'ai_grounding',
        model: aiRes.model,
        tomtomActive: tomtomCount > 0,
        googleRoutesActive: googleRoutesCount > 0,
        googleRoutesError,
        elapsedMs: Date.now() - handlerStartMs,
        syncedAt: nowInfo.iso,
        syncedMytTime: nowInfo.timeShortMyt,
        debug: buildDebugPayload(corridorCapsules.length, isDegraded),
      });
    } catch {
      // Fall through cleanly to fast sensor + RSS + MYT baseline synthesis below
    }
  }

  // Deterministic sensor + RSS + Malaysia-time highland baseline synthesis (never exceeds 10s Vercel limit)
  const alerts = MONITORED_WAYPOINTS.map((wp) => {
    const sensor = sensorReadings.get(wp.id);
    const baseline = computeBaselineForWaypoint(wp, nowInfo);
    const matchingNews = liveHeadlines.find((h) => {
      const text = h.title.toLowerCase();
      return (
        (wp.id.includes('tapah') &&
          (text.includes('tapah') || text.includes('ft59') || text.includes('iskandar'))) ||
        (wp.id.includes('simpang') &&
          (text.includes('simpang pulai') || text.includes('ft185') || text.includes('pos slim'))) ||
        (wp.id.includes('lojing') || wp.id.includes('blue')
          ? text.includes('lojing') || text.includes('gua musang')
          : false) ||
        (wp.id.includes('koyan') && text.includes('koyan')) ||
        (wp.id.includes('kea') &&
          !wp.id.includes('kampung') &&
          (text.includes('kea farm') || text.includes('brinchang'))) ||
        (wp.id.includes('golden') && text.includes('brinchang')) ||
        (wp.id.includes('kampung') &&
          (text.includes('kampung raja') || text.includes('tringkap') || text.includes('kuala terla'))) ||
        (wp.id.includes('tanah') && text.includes('tanah rata'))
      );
    });

    const sensorLabel =
      sensor?.provider === 'google_routes'
        ? 'Google Routes Live'
        : sensor
          ? 'TomTom Live'
          : '';
    const resolvedStatus = sensor
      ? sensor.status
      : matchingNews && baseline.status === 'smooth'
        ? 'moderate'
        : baseline.status;
    const resolvedDelay = sensor
      ? sensor.delayMinutes
      : matchingNews
        ? Math.max(12, baseline.delayMinutes)
        : baseline.delayMinutes;
    const resolvedSpeed = sensor ? sensor.currentSpeedKmh : baseline.speedKmh;

    return {
      id: wp.id,
      roadName: wp.roadName,
      route: wp.route,
      location: wp.location,
      status: resolvedStatus,
      delayMinutes: resolvedDelay,
      speedKmh: resolvedSpeed,
      message: sensor
        ? `${sensorLabel} speed ${sensor.currentSpeedKmh} km/h (free-flow ${sensor.freeFlowSpeedKmh} km/h) · ${sensor.probeLabel}.`
        : matchingNews
          ? `Recent report (${matchingNews.source}): ${matchingNews.title}`
          : `${wp.location} averaging ~${resolvedSpeed} km/h at ${nowInfo.timeShortMyt} MYT.`,
      alternativeRoute: wp.defaultBypass,
      reportedTime: sensor
        ? `${sensorLabel} • ${nowInfo.timeShortMyt} MYT`
        : `MYT Sync • ${nowInfo.timeShortMyt}`,
      updatedAt: nowInfo.iso,
      source: sensor
        ? sensorLabel
        : liveHeadlines.length > 0
          ? 'Google News RSS + MYT Model'
          : 'CamGo Highland Telemetry Model',
      coordinates: wp.coords,
    };
  });

  const corridorCapsules = buildCoreCorridorCapsules(alerts, sensorReadings);

  const gatewayPatchFor = (
    wpId: string,
    gatewayId: 'ft185' | 'ft59' | 'ft102' | 'ft185-lojing',
    fallbackEn: string,
    fallbackBm: string
  ) => {
    const matching = alerts.find((a) => a.id === wpId);
    const delayMins = Number(matching?.delayMinutes || 0);
    const status = matching?.status === 'closed' ? 'heavy' : (matching?.status || 'smooth');
    return {
      [gatewayId]: {
        delayMins,
        status,
        ascentSpeed: `~${matching?.speedKmh || 45} km/h`,
        roadConditionEn:
          status === 'heavy'
            ? 'Heavy Congestion • Delay Active'
            : status === 'moderate'
              ? 'Moderate Traffic Crawl'
              : fallbackEn,
        roadConditionBm:
          status === 'heavy'
            ? 'Sesak Teruk • Kelewatan Aktif'
            : status === 'moderate'
              ? 'Aliran Perlahan Sederhana'
              : fallbackBm,
      },
    };
  };

  return res.status(200).json({
    ok: true,
    degraded: isDegraded,
    alerts,
    corridorCapsules,
    gatewayUpdates: {
      ...gatewayPatchFor('alert-simpang-pulai-pos-slim', 'ft185', 'Wide Highway • Clear', 'Lebuhraya Luas • Lancar'),
      ...gatewayPatchFor('alert-tapah-lata-iskandar', 'ft59', 'Normal Flow / Winding Climb', 'Aliran Biasa / Selekoh'),
      ...gatewayPatchFor('alert-sg-koyan-csr', 'ft102', 'Clear CSR Highway', 'Lebuhraya CSR Lancar'),
      ...gatewayPatchFor('alert-blue-valley-merge', 'ft185-lojing', 'Normal Flow', 'Aliran Biasa'),
    },
    groundingSources: liveHeadlines.slice(0, 4).map((h) => ({
      title: `${h.source}: ${h.title}`.slice(0, 80),
      url: h.link,
    })),
    source:
      googleRoutesCount > 0
        ? 'google_routes_live'
        : tomtomCount > 0
          ? 'tomtom_fallback'
          : liveHeadlines.length > 0
            ? 'live_rss'
            : 'highland_myt_model',
    model:
      googleRoutesCount > 0
        ? 'google-routes-v2'
        : tomtomCount > 0
          ? 'tomtom-live-v4'
          : 'camgo-myt-model',
    tomtomActive: tomtomCount > 0,
    googleRoutesActive: googleRoutesCount > 0,
    googleRoutesError,
    elapsedMs: Date.now() - handlerStartMs,
    syncedAt: nowInfo.iso,
    syncedMytTime: nowInfo.timeShortMyt,
    debug: buildDebugPayload(corridorCapsules.length, isDegraded),
  });
}
