/**
 * Lightweight client-side NOAA solar sunset approximation for Cameron Highlands
 * (4.47°N, 101.38°E, UTC+8 MYT). Zero network/API calls.
 */

export const CAMERON_LAT = 4.47;
export const CAMERON_LNG = 101.38;
export const MYT_OFFSET_MINUTES = 8 * 60; // UTC+8
export const DAYLIGHT_BUFFER_MINUTES = 45;

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

function getDayOfYear(date: Date): number {
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / 86_400_000);
}

export interface SafeReturnClockResult {
  sunsetEpochMs: number;
  sunsetFormatted: string; // e.g. "19:14"
  sunsetFormatted12h: string; // e.g. "7:14 PM"
  latestTurnaroundEpochMs: number;
  latestTurnaroundFormatted: string;
  projectedReturnEpochMs: number;
  projectedReturnFormatted: string;
  minutesToSunset: number;
  minutesToTurnaround: number;
  isTurnaroundReached: boolean;
  isProjectedPastSunset: boolean;
  isAfterSunset: boolean;
  bufferMinutes: number;
}

export function formatMytHHMM(epochMs: number): string {
  const d = new Date(epochMs + MYT_OFFSET_MINUTES * 60_000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatMyt12h(epochMs: number): string {
  const d = new Date(epochMs + MYT_OFFSET_MINUTES * 60_000);
  const h24 = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
}

/**
 * Computes today's approximate sunset epoch ms in MYT for lat/lng.
 * Produces ~19:00–19:22 MYT across the year in Cameron Highlands.
 */
export function computeCameronSunsetEpochMs(
  nowMs: number = Date.now(),
  lat: number = CAMERON_LAT,
  lng: number = CAMERON_LNG
): number {
  const mytNow = new Date(nowMs + MYT_OFFSET_MINUTES * 60_000);
  const year = mytNow.getUTCFullYear();
  const month = mytNow.getUTCMonth();
  const day = mytNow.getUTCDate();
  const utcDateForDoy = new Date(Date.UTC(year, month, day));
  const doy = getDayOfYear(utcDateForDoy);

  // Fractional year (radians) at solar noon
  const gamma = ((2 * Math.PI) / 365) * (doy - 1);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const zenith = degToRad(90.833);
  const latRad = degToRad(lat);
  const cosHa =
    Math.cos(zenith) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);
  const clampedCos = Math.max(-1, Math.min(1, cosHa));
  const haDeg = radToDeg(Math.acos(clampedCos));

  // Sunset in UTC minutes from midnight
  const sunsetUtcMinutes = 720 - 4 * (lng - haDeg) - eqTime;

  // Guard against minor edge-case drift while staying strictly solar-derived
  const utcMidnightMs = Date.UTC(year, month, day, 0, 0, 0, 0);
  return utcMidnightMs + Math.round(sunsetUtcMinutes * 60_000);
}

/**
 * Evaluates the Safe Return Clock using active hike start time, estimated trail duration (hours),
 * and a minimum 45-minute daylight buffer prior to sunset.
 */
export function evaluateSafeReturnClock(input: {
  hikeStartMs: number;
  estDurationHours: number;
  nowMs?: number;
  bufferMinutes?: number;
}): SafeReturnClockResult {
  const nowMs = input.nowMs ?? Date.now();
  const bufferMinutes = input.bufferMinutes ?? DAYLIGHT_BUFFER_MINUTES;
  const estDurationMs = Math.max(0.5, input.estDurationHours || 2) * 3600_000;

  const sunsetEpochMs = computeCameronSunsetEpochMs(nowMs);
  // Half of total round-trip duration is expected descent return duration
  const returnLegMs = Math.max(30 * 60_000, Math.round(estDurationMs * 0.5));
  const latestTurnaroundEpochMs =
    sunsetEpochMs - (bufferMinutes * 60_000 + returnLegMs);
  const projectedReturnEpochMs = input.hikeStartMs + estDurationMs;

  const minutesToSunset = Math.floor((sunsetEpochMs - nowMs) / 60_000);
  const minutesToTurnaround = Math.floor((latestTurnaroundEpochMs - nowMs) / 60_000);

  return {
    sunsetEpochMs,
    sunsetFormatted: formatMytHHMM(sunsetEpochMs),
    sunsetFormatted12h: formatMyt12h(sunsetEpochMs),
    latestTurnaroundEpochMs,
    latestTurnaroundFormatted: formatMyt12h(latestTurnaroundEpochMs),
    projectedReturnEpochMs,
    projectedReturnFormatted: formatMyt12h(projectedReturnEpochMs),
    minutesToSunset,
    minutesToTurnaround,
    isTurnaroundReached: nowMs >= latestTurnaroundEpochMs,
    isProjectedPastSunset: projectedReturnEpochMs > sunsetEpochMs - bufferMinutes * 60_000,
    isAfterSunset: nowMs >= sunsetEpochMs,
    bufferMinutes,
  };
}
