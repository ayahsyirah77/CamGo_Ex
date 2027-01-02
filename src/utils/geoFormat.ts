/**
 * Geospatial formatting, trail corridor geofencing, bearing & dead-zone vector helpers
 * for CamGo Highland Trails Safety & Live Monitoring Suite.
 */

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Formats Decimal Degrees cleanly, e.g. "4.52922, 101.36531"
 */
export function toDdString(lat: number, lng: number, decimals = 5): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'N/A';
  return `${lat.toFixed(decimals)}, ${lng.toFixed(decimals)}`;
}

/**
 * Formats Degrees-Minutes-Seconds for SAR / Bomba / APM dispatch,
 * e.g. `N 4° 31' 45.2", E 101° 21' 55.1"`
 */
export function toDmsString(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'N/A';

  const formatAxis = (val: number, pos: string, neg: string): string => {
    const dir = val >= 0 ? pos : neg;
    const abs = Math.abs(val);
    let deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    let min = Math.floor(minFloat);
    let sec = (minFloat - min) * 60;

    if (sec >= 59.95) {
      sec = 0;
      min += 1;
    }
    if (min >= 60) {
      min = 0;
      deg += 1;
    }
    return `${dir} ${deg}° ${min}' ${sec.toFixed(1)}"`;
  };

  return `${formatAxis(lat, 'N', 'S')}, ${formatAxis(lng, 'E', 'W')}`;
}

/**
 * Produces an unambiguous WGS84 coordinate dispatch block for Bomba / APM / Police
 * so decimal degrees vs. DMS are never confused over voice radio or WhatsApp.
 * Note: Official MRSO (GDM2000) grid conversion requires JUPEM 7-parameter datum transform.
 */
export function formatSarDispatchCoordinates(lat: number, lng: number, accuracyM?: number | null): {
  datum: 'WGS84';
  dd: string;
  dms: string;
  mapsUrl: string;
  radioBrief: string;
  mrsoNote: string;
} {
  const dd = toDdString(lat, lng, 6);
  const dms = toDmsString(lat, lng);
  const mapsUrl =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`
      : '';
  const accPart =
    typeof accuracyM === 'number' && Number.isFinite(accuracyM)
      ? ` (±${Math.round(accuracyM)}m)`
      : '';
  return {
    datum: 'WGS84',
    dd,
    dms,
    mapsUrl,
    radioBrief: `DATUM: WGS84${accPart} | DMS: ${dms} | DD: ${dd}`,
    mrsoNote: 'Use WGS84 DMS/DD above; convert via JUPEM if MRSO/GDM2000 grid sheet is requested.',
  };
}

/**
 * Returns great-circle Haversine distance in meters between two WGS84 points.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Infinity;
  }
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Formats distance cleanly for hiker/command UI ("420 m" or "1.8 km").
 */
export function formatDistanceCompact(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

/**
 * Computes initial compass bearing (0..360°) from point 1 to point 2.
 */
export function computeBearingDegrees(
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
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

/**
 * Converts bearing in degrees (0..360) to 8-point or 16-point compass cardinal.
 */
export function bearingToCompass(deg: number | null | undefined, use16 = false): string {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return 'N';
  const normalized = ((deg % 360) + 360) % 360;
  if (use16) {
    const dirs16 = [
      'N',
      'NNE',
      'NE',
      'ENE',
      'E',
      'ESE',
      'SE',
      'SSE',
      'S',
      'SSW',
      'SW',
      'WSW',
      'W',
      'WNW',
      'NW',
      'NNW',
    ];
    return dirs16[Math.round(normalized / 22.5) % 16];
  }
  const dirs8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs8[Math.round(normalized / 45) % 8];
}

/**
 * Projects a destination lat/lng point given a start point, bearing (deg),
 * and distance (meters). Used for dead-zone "expected return" heading vector arrows.
 */
export function projectDestinationPoint(
  lat: number,
  lng: number,
  bearingDeg: number,
  distanceMeters: number
): [number, number] {
  const delta = distanceMeters / EARTH_RADIUS_M;
  const theta = toRad(bearingDeg);
  const phi1 = toRad(lat);
  const lambda1 = toRad(lng);

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));

  const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
  const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
  const lambda2 = lambda1 + Math.atan2(y, x);

  return [toDeg(phi2), toDeg(lambda2)];
}

/**
 * Shortest distance in meters from a point P to line segment A-B using local
 * equirectangular projection (accurate to <0.1m across Cameron Highlands scales).
 */
export function pointToSegmentDistanceMeters(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const refLatRad = toRad((aLat + bLat + pLat) / 3);
  const mPerDegLat = 111132.92;
  const mPerDegLng = 111412.84 * Math.cos(refLatRad);

  const px = (pLng - aLng) * mPerDegLng;
  const py = (pLat - aLat) * mPerDegLat;
  const bx = (bLng - aLng) * mPerDegLng;
  const by = (bLat - aLat) * mPerDegLat;

  const segLenSq = bx * bx + by * by;
  if (segLenSq <= 1e-6) {
    return Math.hypot(px, py);
  }

  const t = Math.max(0, Math.min(1, (px * bx + py * by) / segLenSq));
  const projX = t * bx;
  const projY = t * by;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Minimum perpendicular distance in meters from [lat, lng] to a trail polyline.
 * Returns null if polyline is missing/empty.
 */
export function computeTrailDeviationMeters(
  lat: number,
  lng: number,
  trailCoords: [number, number][] | undefined | null
): number | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!trailCoords || trailCoords.length === 0) return null;
  if (trailCoords.length === 1) {
    return haversineDistanceMeters(lat, lng, trailCoords[0][0], trailCoords[0][1]);
  }

  let minDist = Infinity;
  for (let i = 0; i < trailCoords.length - 1; i++) {
    const a = trailCoords[i];
    const b = trailCoords[i + 1];
    const d = pointToSegmentDistanceMeters(lat, lng, a[0], a[1], b[0], b[1]);
    if (d < minDist) minDist = d;
  }
  return Number.isFinite(minDist) ? minDist : null;
}

/**
 * Determines whether a session's recent breadcrumbs indicate sustained off-trail drift:
 * > thresholdMeters (default 50m) for > minDurationMs (default 3 min).
 */
export function evaluateOffTrailStatus(
  trailCoords: [number, number][] | undefined | null,
  breadcrumbs: { lat: number; lng: number; timestamp?: string; recordedAt?: number }[],
  currentLat: number,
  currentLng: number,
  thresholdMeters = 50,
  minDurationMs = 3 * 60 * 1000
): {
  isOffTrail: boolean;
  deviationMeters: number | null;
  offTrailMinutes: number;
} {
  const currentDeviation = computeTrailDeviationMeters(currentLat, currentLng, trailCoords);
  if (currentDeviation === null || currentDeviation <= thresholdMeters) {
    return {
      isOffTrail: false,
      deviationMeters: currentDeviation,
      offTrailMinutes: 0,
    };
  }

  // Walk backwards through breadcrumbs while remaining > thresholdMeters off-trail
  let earliestOffMs = Date.now();
  let latestOffMs = Date.now();
  let consecutiveCount = 0;

  for (let i = breadcrumbs.length - 1; i >= 0; i--) {
    const pt = breadcrumbs[i];
    const d = computeTrailDeviationMeters(pt.lat, pt.lng, trailCoords);
    if (d === null || d <= thresholdMeters) break;
    const ms =
      typeof pt.recordedAt === 'number' && Number.isFinite(pt.recordedAt)
        ? pt.recordedAt
        : pt.timestamp
        ? Date.parse(pt.timestamp)
        : NaN;
    if (Number.isFinite(ms)) {
      if (consecutiveCount === 0) latestOffMs = ms;
      earliestOffMs = ms;
    }
    consecutiveCount += 1;
  }

  const durationMs = Math.max(0, latestOffMs - earliestOffMs);
  const offTrailMinutes = Math.round(durationMs / 60000);
  const isOffTrail =
    consecutiveCount >= 2 && durationMs >= minDurationMs;

  return {
    isOffTrail,
    deviationMeters: Math.round(currentDeviation),
    offTrailMinutes,
  };
}
