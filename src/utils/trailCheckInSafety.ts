/**
 * CamGo Trails Check-In & Fault-Simulation Safety Helpers
 *
 * Pure, testable guards for:
 *  - Malaysian phone & email inline validation
 *  - Transit/car speed anomaly detection (> 8 m/s ≈ 28.8 km/h)
 *  - Strict GPS reliability gate for off-trail & 5-minute stillness timers (accuracy <= 35m & speed <= 8 m/s)
 *  - Trailhead return / exit check-out reminder evaluation
 *  - Pre-check-in skip preference storage key
 */

import { distanceMeters } from './trailLocationService';

export const SKIP_PERM_INTRO_KEY = 'camgo_trails_skip_perm_intro';
export const STRICT_SAFETY_ACCURACY_M = 35;
export const TRANSIT_SPEED_THRESHOLD_MPS = 8.0; // ~28.8 km/h (car/highway speed anomaly)
export const TRAILHEAD_EXIT_RADIUS_M = 120;
export const MIN_HIKE_OUTBOUND_M = 250;

export interface ValidationResult {
  valid: boolean;
  normalized: string;
  errorEn?: string;
  errorBm?: string;
}

/**
 * Validates Malaysian mobile / landline numbers (`01X-XXXXXXX`, `011-XXXXXXXX`,
 * `+601...`, `03/05-XXXXXXXX`) and national emergency numbers (`999`/`112`).
 */
export function validateMalaysianPhone(raw: string): ValidationResult {
  const trimmed = (raw || '').trim();
  const compact = trimmed.replace(/[\s\-().]/g, '');
  if (!compact) {
    return {
      valid: false,
      normalized: '',
      errorEn: 'Enter an emergency contact phone number (e.g. 012-3456789 or +60123456789).',
      errorBm: 'Masukkan nombor telefon kecemasan (cth. 012-3456789 atau +60123456789).',
    };
  }
  if (compact === '999' || compact === '112' || compact === '994') {
    return { valid: true, normalized: compact };
  }
  // Malaysian mobile: 01x (9–11 digits) or +601x / 601x
  const isMyMobileLocal = /^01[0-9]{8,9}$/.test(compact);
  const isMyMobileIntl = /^(\+?60)1[0-9]{8,9}$/.test(compact);
  // Malaysian landline: 0[3-9] + 7–8 digits or +60[3-9]...
  const isMyLandlineLocal = /^0[3-9][0-9]{7,8}$/.test(compact);
  const isMyLandlineIntl = /^(\+?60)[3-9][0-9]{7,8}$/.test(compact);
  // Foreign emergency contacts with explicit E.164 country code (e.g. Singapore +65)
  const isIntlE164 = /^\+[1-9][0-9]{7,14}$/.test(compact);

  if (isMyMobileLocal || isMyLandlineLocal) {
    return { valid: true, normalized: `+60${compact.slice(1)}` };
  }
  if (isMyMobileIntl || isMyLandlineIntl) {
    return { valid: true, normalized: compact.startsWith('+') ? compact : `+${compact}` };
  }
  if (isIntlE164) {
    return { valid: true, normalized: compact };
  }

  return {
    valid: false,
    normalized: compact,
    errorEn: 'Invalid format. Use Malaysian format like 012-3456789 or +60123456789.',
    errorBm: 'Format tidak sah. Guna format Malaysia seperti 012-3456789 atau +60123456789.',
  };
}

/**
 * Validates an optional email address using a strict, safe regex.
 * Blank string is treated as valid (optional field).
 */
export function validateOptionalEmail(raw: string): ValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  const emailRegex = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
  if (!emailRegex.test(trimmed) || trimmed.length > 160) {
    return {
      valid: false,
      normalized: trimmed,
      errorEn: 'Enter a valid email address (e.g. family@example.com).',
      errorBm: 'Masukkan alamat e-mel yang sah (cth. keluarga@example.com).',
    };
  }
  return { valid: true, normalized: trimmed.toLowerCase() };
}

/**
 * Detects highway / car / hotel-shuttle driving speed (> 8 m/s ≈ 28.8 km/h).
 */
export function evaluateTransitSpeedAnomaly(
  reportedSpeedMps?: number | null,
  impliedSpeedMps?: number | null
): { isVehicleSpeed: boolean; speedMps: number; speedKmh: number } {
  const candidates = [reportedSpeedMps, impliedSpeedMps].filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
  );
  const speedMps = candidates.length > 0 ? Math.max(...candidates) : 0;
  return {
    isVehicleSpeed: speedMps > TRANSIT_SPEED_THRESHOLD_MPS,
    speedMps,
    speedKmh: Math.round(speedMps * 3.6),
  };
}

/**
 * Fault-simulation guard #3 (Canopy Multipath Jump):
 * Rejects fixes with accuracy > 35m OR implied speed > 8 m/s before running
 * off-trail warnings or resetting the 5-minute stillness / inactivity timer.
 */
export function isFixReliableForSafetyTimers(
  accuracyM?: number | null,
  impliedSpeedMps?: number | null
): { reliable: boolean; reason?: 'low_accuracy' | 'speed_spike' } {
  if (typeof accuracyM === 'number' && Number.isFinite(accuracyM) && accuracyM > STRICT_SAFETY_ACCURACY_M) {
    return { reliable: false, reason: 'low_accuracy' };
  }
  if (
    typeof impliedSpeedMps === 'number' &&
    Number.isFinite(impliedSpeedMps) &&
    impliedSpeedMps > TRANSIT_SPEED_THRESHOLD_MPS
  ) {
    return { reliable: false, reason: 'speed_spike' };
  }
  return { reliable: true };
}

/**
 * Evaluates whether the hiker likely finished their hike and returned to the
 * trailhead or drove away, so we prompt a 1-tap "I'm Safe / Check Out" reminder.
 */
export function evaluateTrailheadExitReminder(params: {
  currentLat: number;
  currentLng: number;
  trailheadLat: number;
  trailheadLng: number;
  maxDistanceFromTrailheadM: number;
  sustainedRoadSpeedHits: number;
  elapsedMinutes: number;
}): { shouldRemind: boolean; reason: 'trailhead_return' | 'road_speed' | null } {
  if (params.sustainedRoadSpeedHits >= 2 && params.elapsedMinutes >= 5) {
    return { shouldRemind: true, reason: 'road_speed' };
  }
  if (params.maxDistanceFromTrailheadM >= MIN_HIKE_OUTBOUND_M && params.elapsedMinutes >= 10) {
    const distFromHead = distanceMeters(
      params.currentLat,
      params.currentLng,
      params.trailheadLat,
      params.trailheadLng
    );
    if (distFromHead <= TRAILHEAD_EXIT_RADIUS_M) {
      return { shouldRemind: true, reason: 'trailhead_return' };
    }
  }
  return { shouldRemind: false, reason: null };
}
