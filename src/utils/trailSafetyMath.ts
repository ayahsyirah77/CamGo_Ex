export const ACTIVE_BREADCRUMBS_STORAGE_KEY = 'camgo_active_trail_breadcrumbs';
export const CACHED_SUNSET_STORAGE_KEY = 'camgo_cached_sunset_myt_v1';

const EARTH_RADIUS_M = 6371000;
const MYT_OFFSET_MS = 8 * 3600_000; // Asia/Kuala_Lumpur UTC+8

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Pure client-side Haversine distance in meters between two [lat, lng] points.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Forward spherical compass bearing in degrees [0, 360) from point A to point B.
 */
export function calculateBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

/**
 * 8-point cardinal direction from bearing in degrees.
 */
export function bearingToCardinal(deg: number, isBm = false): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  const en = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const bm = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
  return isBm ? bm[idx] : en[idx];
}

export interface OffRouteEvaluation {
  distanceMeters: number;
  nearestPoint: [number, number];
  bearingToRouteDeg: number;
  cardinalDirection: string;
  segmentIndex: number;
}

/**
 * Shortest perpendicular Haversine distance from [lat, lng] to an active trail polyline ([lat, lng][]).
 * Also accepts GeoJSON [lng, lat][] lines via optional isGeoJsonLngLat flag.
 */
export function evaluateOffRouteDistance(
  currentPos: [number, number],
  polyline: [number, number][],
  options?: { isGeoJsonLngLat?: boolean; isBm?: boolean }
): OffRouteEvaluation {
  const [pLat, pLng] = currentPos;
  if (!Array.isArray(polyline) || polyline.length === 0) {
    return {
      distanceMeters: 0,
      nearestPoint: [pLat, pLng],
      bearingToRouteDeg: 0,
      cardinalDirection: 'N',
      segmentIndex: 0,
    };
  }

  const normalizeCoord = (pt: [number, number]): [number, number] =>
    options?.isGeoJsonLngLat ? [pt[1], pt[0]] : [pt[0], pt[1]];

  if (polyline.length === 1) {
    const [tLat, tLng] = normalizeCoord(polyline[0]);
    const dist = haversineMeters(pLat, pLng, tLat, tLng);
    const bearing = calculateBearingDegrees(pLat, pLng, tLat, tLng);
    return {
      distanceMeters: Math.round(dist),
      nearestPoint: [tLat, tLng],
      bearingToRouteDeg: Math.round(bearing),
      cardinalDirection: bearingToCardinal(bearing, options?.isBm),
      segmentIndex: 0,
    };
  }

  const cosLat = Math.cos(toRad(pLat));
  let minDistance = Infinity;
  let bestNearest: [number, number] = normalizeCoord(polyline[0]);
  let bestSegmentIndex = 0;

  for (let i = 0; i < polyline.length - 1; i++) {
    const [aLat, aLng] = normalizeCoord(polyline[i]);
    const [bLat, bLng] = normalizeCoord(polyline[i + 1]);

    // Local tangent plane coordinates centered at P in meters
    const ax = toRad(aLng - pLng) * EARTH_RADIUS_M * cosLat;
    const ay = toRad(aLat - pLat) * EARTH_RADIUS_M;
    const bx = toRad(bLng - pLng) * EARTH_RADIUS_M * cosLat;
    const by = toRad(bLat - pLat) * EARTH_RADIUS_M;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 1e-9) {
      t = (-ax * dx - ay * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }

    const cLat = aLat + t * (bLat - aLat);
    const cLng = aLng + t * (bLng - aLng);
    const dist = haversineMeters(pLat, pLng, cLat, cLng);

    if (dist < minDistance) {
      minDistance = dist;
      bestNearest = [cLat, cLng];
      bestSegmentIndex = i;
    }
  }

  const bearing = calculateBearingDegrees(
    pLat,
    pLng,
    bestNearest[0],
    bestNearest[1]
  );

  return {
    distanceMeters: Math.round(minDistance),
    nearestPoint: bestNearest,
    bearingToRouteDeg: Math.round(bearing),
    cardinalDirection: bearingToCardinal(bearing, options?.isBm),
    segmentIndex: bestSegmentIndex,
  };
}

/**
 * Distinct haptic pattern + Web Audio API chime for Off-Route Geofence warnings.
 */
export function triggerOffRouteGeofenceFeedback(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([300, 150, 300, 150, 600]);
    }
  } catch {
    // Ignore vibration denial
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;

    const notes = [880, 1174.66, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.19;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.24, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.17);
    });
  } catch {
    // Ignore Web Audio gesture restriction
  }
}

/**
 * Subtle warm Web Audio chime 30 minutes prior to safe turn-around time.
 */
export function triggerTurnAroundChime(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // Ignore vibration denial
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.35);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  } catch {
    // Ignore audio restriction
  }
}

export function cacheMalaysiaSunsetClock(sunsetClock: string): void {
  if (typeof window === 'undefined' || !sunsetClock) return;
  try {
    const todayKey = new Date(Date.now() + MYT_OFFSET_MS).toISOString().slice(0, 10);
    localStorage.setItem(
      CACHED_SUNSET_STORAGE_KEY,
      JSON.stringify({ date: todayKey, sunsetClock })
    );
  } catch {
    // Ignore storage error
  }
}

export function getCachedMalaysiaSunsetClock(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = localStorage.getItem(CACHED_SUNSET_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { date?: string; sunsetClock?: string };
    const todayKey = new Date(Date.now() + MYT_OFFSET_MS).toISOString().slice(0, 10);
    if (parsed?.date === todayKey && typeof parsed.sunsetClock === 'string') {
      return parsed.sunsetClock;
    }
  } catch {
    // Ignore parse error
  }
  return undefined;
}

/**
 * Formats a UTC ms epoch into Malaysia local time (Asia/Kuala_Lumpur) HH:MM AM/PM.
 */
export function formatMalaysiaClock(epochMs: number): string {
  const mytDate = new Date(epochMs + MYT_OFFSET_MS);
  const hour24 = mytDate.getUTCHours();
  const min = mytDate.getUTCMinutes();
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${period}`;
}

function parseClockToMytHourMin(clockStr?: string): { hour24: number; minute: number } {
  if (clockStr) {
    const m = clockStr.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (m) {
      let h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      const ampm = m[3]?.toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      if (Number.isFinite(h) && Number.isFinite(min) && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        return { hour24: h, minute: min };
      }
    }
  }
  return { hour24: 19, minute: 5 }; // ~19:05 MYT Cameron Highlands default sunset
}

export interface TurnAroundInput {
  currentCoords: [number, number];
  trailheadCoords: [number, number];
  currentAltitudeM?: number;
  trailheadAltitudeM?: number;
  cachedSunsetClock?: string;
  nowMs?: number;
}

export interface TurnAroundStatus {
  sunsetEpochMs: number;
  sunsetFormatted: string;
  secondsToSunset: number;
  countdownToSunset: string;
  distanceToTrailheadKm: number;
  estimatedDescentMinutes: number;
  latestTurnAroundEpochMs: number;
  turnAroundByFormatted: string;
  secondsUntilTurnAround: number;
  isTurnAroundWarning: boolean; // True within 30 mins of latest safe turn-around time
  isPastTurnAround: boolean;
  isAfterSunset: boolean;
}

/**
 * Computes conservative Turn-Around Time (TAT) & Sunset countdown in Asia/Kuala_Lumpur (MYT).
 * Uses ~2.2 km/h mountain descent speed + elevation adjustment + 30-minute safety buffer.
 */
export function computeTurnAroundStatus(input: TurnAroundInput): TurnAroundStatus {
  const nowMs = input.nowMs ?? Date.now();
  const { hour24, minute } = parseClockToMytHourMin(
    input.cachedSunsetClock || getCachedMalaysiaSunsetClock()
  );

  // Build today's MYT calendar date cleanly without timezone drift
  const mytNow = new Date(nowMs + MYT_OFFSET_MS);
  const year = mytNow.getUTCFullYear();
  const month = mytNow.getUTCMonth();
  const day = mytNow.getUTCDate();

  const sunsetEpochMs =
    Date.UTC(year, month, day, hour24, minute, 0, 0) - MYT_OFFSET_MS;

  const distM = haversineMeters(
    input.currentCoords[0],
    input.currentCoords[1],
    input.trailheadCoords[0],
    input.trailheadCoords[1]
  );
  const distanceToTrailheadKm = distM / 1000;

  // Conservative mountain winding-trail factor (~1.25x straight-line) at 2.2 km/h
  // plus vertical descent penalty (15 min per 300m drop remaining) + 30-min safety buffer.
  const effectiveDescentKm = distanceToTrailheadKm * 1.25;
  const horizontalMinutes = (effectiveDescentKm / 2.2) * 60;
  const altDiffM = Math.max(
    0,
    (input.currentAltitudeM ?? 1600) - (input.trailheadAltitudeM ?? 1450)
  );
  const elevationMinutes = (altDiffM / 300) * 15;
  const estimatedDescentMinutes = Math.max(
    30,
    Math.round(horizontalMinutes + elevationMinutes + 30)
  );

  const latestTurnAroundEpochMs =
    sunsetEpochMs - estimatedDescentMinutes * 60_000;

  const secondsToSunset = Math.floor((sunsetEpochMs - nowMs) / 1000);
  const secondsUntilTurnAround = Math.floor(
    (latestTurnAroundEpochMs - nowMs) / 1000
  );

  let countdownToSunset = 'After Dusk';
  if (secondsToSunset > 0) {
    const hrs = Math.floor(secondsToSunset / 3600);
    const mins = Math.floor((secondsToSunset % 3600) / 60);
    const secs = secondsToSunset % 60;
    countdownToSunset =
      hrs > 0
        ? `${hrs}h ${String(mins).padStart(2, '0')}m`
        : `${mins}m ${String(secs).padStart(2, '0')}s`;
  }

  return {
    sunsetEpochMs,
    sunsetFormatted: formatMalaysiaClock(sunsetEpochMs),
    secondsToSunset,
    countdownToSunset,
    distanceToTrailheadKm,
    estimatedDescentMinutes,
    latestTurnAroundEpochMs,
    turnAroundByFormatted: formatMalaysiaClock(latestTurnAroundEpochMs),
    secondsUntilTurnAround,
    isTurnAroundWarning: secondsUntilTurnAround <= 30 * 60,
    isPastTurnAround: secondsUntilTurnAround <= 0,
    isAfterSunset: secondsToSunset <= 0,
  };
}

/**
 * Persist recorded breadcrumbs as [lat, lng][] directly to localStorage.
 */
export function saveActiveBreadcrumbsToLocalStorage(
  points: Array<[number, number] | { lat: number; lng: number }>
): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized: [number, number][] = points
      .map((pt): [number, number] | null => {
        if (Array.isArray(pt) && pt.length >= 2) {
          const lat = Number(pt[0]);
          const lng = Number(pt[1]);
          return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
        }
        if (pt && typeof pt === 'object' && 'lat' in pt && 'lng' in pt) {
          const lat = Number(pt.lat);
          const lng = Number(pt.lng);
          return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
        }
        return null;
      })
      .filter((x): x is [number, number] => Boolean(x));

    localStorage.setItem(ACTIVE_BREADCRUMBS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota error
  }
}

export function loadActiveBreadcrumbsFromLocalStorage(): [number, number][] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACTIVE_BREADCRUMBS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((pt): [number, number] | null => {
        if (Array.isArray(pt) && pt.length >= 2) {
          const lat = Number(pt[0]);
          const lng = Number(pt[1]);
          return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
        }
        if (pt && typeof pt === 'object' && 'lat' in pt && 'lng' in pt) {
          const lat = Number(pt.lat);
          const lng = Number(pt.lng);
          return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
        }
        return null;
      })
      .filter((x): x is [number, number] => Boolean(x));
  } catch {
    return [];
  }
}

export function clearActiveBreadcrumbsLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_BREADCRUMBS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Initializes the reversed breadcrumb queue for "Retrace My Steps",
 * targeting the nearest prior breadcrumb waypoint at least 15 meters behind current position
 * (unless only the final trailhead waypoint remains).
 */
export function buildInitialBacktrackQueue(
  recordedBreadcrumbs: [number, number][],
  currentPos: [number, number]
): [number, number][] {
  if (!recordedBreadcrumbs || recordedBreadcrumbs.length === 0) return [];
  const reversed = [...recordedBreadcrumbs].reverse();

  while (reversed.length > 1) {
    const dist = haversineMeters(
      currentPos[0],
      currentPos[1],
      reversed[0][0],
      reversed[0][1]
    );
    if (dist < 15) {
      reversed.shift();
    } else {
      break;
    }
  }
  return reversed;
}

export interface BacktrackEvaluation {
  updatedQueue: [number, number][];
  nextWaypoint: [number, number] | null;
  distanceToNextMeters: number;
  totalReturnDistanceMeters: number;
  bearingToNextDeg: number;
  relativeBearingDeg: number;
  remainingWaypointsCount: number;
  arrivedAtTrailhead: boolean;
}

/**
 * Evaluates live backtrack progress:
 * - Auto-pops target breadcrumb once user is within 12 meters (advancing toward index [0]).
 * - Computes bearing, relative compass arrow angle, distance to next waypoint, and total return distance.
 */
export function evaluateBacktrackStep(
  queue: [number, number][],
  currentPos: [number, number],
  userHeadingDeg: number
): BacktrackEvaluation {
  const nextQueue = [...queue];

  while (nextQueue.length > 1) {
    const dist = haversineMeters(
      currentPos[0],
      currentPos[1],
      nextQueue[0][0],
      nextQueue[0][1]
    );
    if (dist <= 12) {
      nextQueue.shift();
    } else {
      break;
    }
  }

  if (nextQueue.length === 0) {
    return {
      updatedQueue: [],
      nextWaypoint: null,
      distanceToNextMeters: 0,
      totalReturnDistanceMeters: 0,
      bearingToNextDeg: 0,
      relativeBearingDeg: 0,
      remainingWaypointsCount: 0,
      arrivedAtTrailhead: true,
    };
  }

  const target = nextQueue[0];
  const distanceToNextMeters = Math.round(
    haversineMeters(currentPos[0], currentPos[1], target[0], target[1])
  );

  let totalReturnDistanceMeters = distanceToNextMeters;
  for (let i = 0; i < nextQueue.length - 1; i++) {
    totalReturnDistanceMeters += haversineMeters(
      nextQueue[i][0],
      nextQueue[i][1],
      nextQueue[i + 1][0],
      nextQueue[i + 1][1]
    );
  }
  totalReturnDistanceMeters = Math.round(totalReturnDistanceMeters);

  const bearingToNextDeg = Math.round(
    calculateBearingDegrees(currentPos[0], currentPos[1], target[0], target[1])
  );
  const relativeBearingDeg = Math.round(
    ((bearingToNextDeg - userHeadingDeg) % 360 + 360) % 360
  );

  return {
    updatedQueue: nextQueue,
    nextWaypoint: target,
    distanceToNextMeters,
    totalReturnDistanceMeters,
    bearingToNextDeg,
    relativeBearingDeg,
    remainingWaypointsCount: nextQueue.length,
    arrivedAtTrailhead: nextQueue.length === 1 && distanceToNextMeters <= 12,
  };
}
