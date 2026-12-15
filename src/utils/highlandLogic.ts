import { OperatingHours, DayOfWeek, DaySchedule, CamgoHazard } from '../types';
export type { OperatingHours, DayOfWeek, DaySchedule };

export function parseElevationToMeters(elevationStr: string): number {
  const cleaned = elevationStr.replace(/[^0-9]/g, '');
  const parsed = parseInt(cleaned, 10);
  return isNaN(parsed) ? 0 : parsed;
}

export function getElevationTier(elevationStr: string): 'Peak' | 'Highland' | 'Valley' {
  const meters = parseElevationToMeters(elevationStr);
  if (meters >= 1800) return 'Peak';
  if (meters >= 1400) return 'Highland';
  return 'Valley';
}

export function formatTimeTo12Hour(time24: string): string {
  if (!time24 || time24 === '-' || !time24.includes(':')) return time24 || '-';
  const parts = time24.split(':');
  let h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return time24;
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12;
  if (h === 0) h = 12;
  const mm = m < 10 ? `0${m}` : `${m}`;
  return `${h}:${mm}${ampm}`;
}

export function getTodayDayName(): DayOfWeek {
  const dayNames: DayOfWeek[] = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return dayNames[new Date().getDay()];
}

export function getTodayDaySchedule(hours: OperatingHours): DaySchedule | null {
  if (!hours?.weeklySchedule || hours.weeklySchedule.length === 0) return null;
  const today = getTodayDayName();
  return hours.weeklySchedule.find((s) => s.day === today) || null;
}

export function isCurrentlyOpen(
  hours: OperatingHours,
  currentHourMinute?: string,
  targetDay?: DayOfWeek
): boolean {
  if (!hours) return false;
  if (hours.isOpen24Hours) return true;

  // Check weekly schedule if provided
  if (hours.weeklySchedule && hours.weeklySchedule.length > 0) {
    const day = targetDay || getTodayDayName();
    const daySched = hours.weeklySchedule.find((s) => s.day === day);
    if (daySched) {
      if (!daySched.isOpen) return false;
      const toMinutes = (timeStr: string): number => {
        const [h, m] = (timeStr || '').split(':').map((num) => parseInt(num, 10) || 0);
        return h * 60 + m;
      };

      const now = new Date();
      const current = currentHourMinute
        ? toMinutes(currentHourMinute)
        : now.getHours() * 60 + now.getMinutes();

      const from = toMinutes(daySched.from);
      const to = toMinutes(daySched.to);

      if (to < from) {
        return current >= from || current <= to;
      }
      return current >= from && current <= to;
    }
  }

  // Fallback to primary from/to
  if (!hours.isOpen) return false;

  const toMinutes = (timeStr: string): number => {
    const [h, m] = (timeStr || '').split(':').map((num) => parseInt(num, 10) || 0);
    return h * 60 + m;
  };

  const now = new Date();
  const current = currentHourMinute
    ? toMinutes(currentHourMinute)
    : now.getHours() * 60 + now.getMinutes();

  const from = toMinutes(hours.from);
  const to = toMinutes(hours.to);

  if (to < from) {
    // Overnight operation (e.g. 18:00 to 02:00)
    return current >= from || current <= to;
  }
  return current >= from && current <= to;
}

export function calculateTrafficSeverity(delayMinutes: number): 'smooth' | 'moderate' | 'heavy' {
  if (delayMinutes <= 5) return 'smooth';
  if (delayMinutes <= 20) return 'moderate';
  return 'heavy';
}

export function filterPlacesByQuery(
  places: Array<{ name: string; description: string; tags: string[]; township: string }>,
  query: string
): Array<any> {
  if (!query || query.trim() === '') return places;
  const q = query.toLowerCase().trim();
  return places.filter((p) => {
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.township.toLowerCase().includes(q) ||
      p.tags.some((t) => t.toLowerCase().includes(q))
    );
  });
}

export function calculateDistanceKm(
  coord1: { lat: number; lng: number },
  coord2: { lat: number; lng: number }
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((coord2.lat - coord1.lat) * Math.PI) / 180;
  const dLng = ((coord2.lng - coord1.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((coord1.lat * Math.PI) / 180) *
      Math.cos((coord2.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function calculateTravelTimeMins(distanceKm: number): number {
  if (distanceKm <= 0.1) return 0;
  const driveMinutes = Math.round((distanceKm / 28) * 60 + 4);
  return Math.max(3, driveMinutes);
}

export function formatOperatingHours(hours: OperatingHours): string {
  if (!hours) return 'Hours not available';
  if (hours.isOpen24Hours) return 'Open 24 Hours';
  if (!hours.isOpen) return 'Closed';

  const todaySched = getTodayDaySchedule(hours);
  if (todaySched) {
    if (!todaySched.isOpen) return 'Closed Today';
    return `${formatTimeTo12Hour(todaySched.from)} - ${formatTimeTo12Hour(todaySched.to)}`;
  }

  return `${formatTimeTo12Hour(hours.from)} - ${formatTimeTo12Hour(hours.to)}`;
}

export const CLEARED_VOTE_EXPIRY_THRESHOLD = 3;

export function applyHazardConsensusVote(
  hazard: CamgoHazard,
  vote: 'still_there' | 'cleared',
  expiryThreshold: number = CLEARED_VOTE_EXPIRY_THRESHOLD
): CamgoHazard {
  const nowIso = new Date().toISOString();
  if (vote === 'still_there') {
    return {
      ...hazard,
      stillThereVotes: (hazard.stillThereVotes || 0) + 1,
      status: 'active',
      updatedAt: nowIso,
    };
  }

  const nextCleared = (hazard.clearedVotes || 0) + 1;
  const expired = nextCleared >= expiryThreshold;
  return {
    ...hazard,
    clearedVotes: nextCleared,
    status: expired ? 'cleared' : 'active',
    updatedAt: nowIso,
    ...(expired ? { clearedAt: nowIso } : {}),
  };
}

export const SOS_BASE_BACKOFF_MS = 5000;
export const SOS_MAX_BACKOFF_MS = 300000;

export function calculateSosBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(1, Math.floor(attempts || 1));
  return Math.min(SOS_MAX_BACKOFF_MS, SOS_BASE_BACKOFF_MS * Math.pow(2, safeAttempts - 1));
}

export function buildNextSosRetryState<T extends { attempts?: number; status?: string }>(
  packet: T,
  errorMessage: string,
  nowMs: number = Date.now()
): T & {
  attempts: number;
  status: 'retry_scheduled';
  lastAttemptAt: number;
  nextRetryAt: number;
  lastError: string;
} {
  const nextAttempts = (packet.attempts || 0) + 1;
  const backoffMs = calculateSosBackoffMs(nextAttempts);
  return {
    ...packet,
    attempts: nextAttempts,
    status: 'retry_scheduled',
    lastAttemptAt: nowMs,
    nextRetryAt: nowMs + backoffMs,
    lastError: errorMessage,
  };
}

export const HAZARD_AUTO_EXPIRY_MS = 24 * 60 * 60 * 1000;

export function isContinuousHazardAlert(alert: any): boolean {
  if (!alert || typeof alert !== 'object') return false;
  if (alert.isContinuous === true || alert.isPersistent === true || alert.isOngoing === true) {
    return true;
  }
  if (alert.expiresAt === 'never' || alert.expiresAt === 0) {
    return true;
  }
  return false;
}

export function isHazardClearedOrResolved(alert: any): boolean {
  if (!alert || typeof alert !== 'object') return true;
  if (alert.active === false) return true;
  const st = String(alert.status || '').toLowerCase().trim();
  if (st === 'cleared' || st === 'resolved') return true;
  const cs = String(alert.corridorStatus || alert.laneState || '').toLowerCase().trim();
  if (cs === 'cleared') return true;
  return false;
}

function extractTimestampMs(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      return secs * 1000;
    }
    return null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'standby' || lower === 'live') return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1e12 ? asNum * 1000 : asNum;
    }
    // Avoid display-only localized strings without a 4-digit year (e.g. "Dec 11, 05:00 AM")
    if (!/\b20\d{2}\b/.test(trimmed)) return null;
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function getHazardPublicationMs(alert: any): number | null {
  if (!alert || typeof alert !== 'object') return null;
  const candidates = [
    alert.createdAt,
    alert.reportedAt,
    alert.timestamp,
    alert.lastVerified,
    alert.updatedAt,
  ];
  for (const raw of candidates) {
    const ms = extractTimestampMs(raw);
    if (ms !== null) return ms;
  }
  return null;
}

export function parseHazardExpiryTimestampMs(expiresAt: unknown): number | null {
  if (expiresAt === 'never' || expiresAt === 0) return null;
  if (typeof expiresAt === 'string' && expiresAt.trim() === '0') return null;
  return extractTimestampMs(expiresAt);
}

export function isHazardAlertExpired24h(alert: any, nowMs: number = Date.now()): boolean {
  if (!alert) return true;
  if (isHazardClearedOrResolved(alert)) return true;

  // Continuous / ongoing warnings stay visible past 24h until manually cleared or resolved
  if (isContinuousHazardAlert(alert)) {
    return false;
  }

  // Baseline agency standby monitors stay active
  if (typeof alert.referenceNo === 'string' && alert.referenceNo.startsWith('CH-MONITOR-')) {
    return false;
  }

  const pubMs = getHazardPublicationMs(alert);
  if (pubMs !== null && nowMs - pubMs >= HAZARD_AUTO_EXPIRY_MS) {
    return true;
  }

  if (alert.expiresAt !== undefined && alert.expiresAt !== null) {
    const expMs = parseHazardExpiryTimestampMs(alert.expiresAt);
    if (expMs !== null && expMs <= nowMs) return true;
  }

  return false;
}

