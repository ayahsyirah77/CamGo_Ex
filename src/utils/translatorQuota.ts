/**
 * Client-side rate limiter & daily scan quota tracker for CamGo Menu & Signboard Translator.
 * Persists strictly to `localStorage` (`camgo_translator_quota_v1`) with ZERO Firestore reads/writes.
 */

export const TRANSLATOR_QUOTA_STORAGE_KEY = 'camgo_translator_quota_v1';
export const TRANSLATOR_MAX_SCANS_PER_MINUTE = 8;
export const TRANSLATOR_MAX_SCANS_PER_DAY = 40;
export const TRANSLATOR_MINUTE_WINDOW_MS = 60_000;

interface StoredTranslatorQuota {
  date: string; // YYYY-MM-DD (local calendar date)
  dailyCount: number;
  recentTimestamps: number[]; // ms epoch timestamps within rolling 60s window
}

export interface TranslatorQuotaStatus {
  date: string;
  usedToday: number;
  remainingToday: number;
  dailyCap: number;
  usedInLastMinute: number;
  remainingInMinute: number;
  perMinuteCap: number;
  isDailyLimitReached: boolean;
  isMinuteLimitReached: boolean;
  minuteCooldownSeconds: number;
}

export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readStoredQuota(nowMs: number): StoredTranslatorQuota {
  const today = getLocalDateKey(nowMs);
  const fallback: StoredTranslatorQuota = {
    date: today,
    dailyCount: 0,
    recentTimestamps: [],
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(TRANSLATOR_QUOTA_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredTranslatorQuota>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const cutoff = nowMs - TRANSLATOR_MINUTE_WINDOW_MS;
    const recent = Array.isArray(parsed.recentTimestamps)
      ? parsed.recentTimestamps.filter(
          (ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= nowMs + 5000
        )
      : [];

    // Automatically reset daily counter when the local calendar date rolls over
    if (parsed.date !== today) {
      return {
        date: today,
        dailyCount: 0,
        recentTimestamps: recent,
      };
    }

    return {
      date: today,
      dailyCount:
        typeof parsed.dailyCount === 'number' && Number.isFinite(parsed.dailyCount) && parsed.dailyCount >= 0
          ? Math.floor(parsed.dailyCount)
          : 0,
      recentTimestamps: recent,
    };
  } catch {
    return fallback;
  }
}

function writeStoredQuota(state: StoredTranslatorQuota): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TRANSLATOR_QUOTA_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function getTranslatorQuotaStatus(nowMs: number = Date.now()): TranslatorQuotaStatus {
  const state = readStoredQuota(nowMs);
  const usedToday = Math.min(TRANSLATOR_MAX_SCANS_PER_DAY, state.dailyCount);
  const remainingToday = Math.max(0, TRANSLATOR_MAX_SCANS_PER_DAY - usedToday);
  const usedInLastMinute = state.recentTimestamps.length;
  const remainingInMinute = Math.max(0, TRANSLATOR_MAX_SCANS_PER_MINUTE - usedInLastMinute);

  let minuteCooldownSeconds = 0;
  if (usedInLastMinute >= TRANSLATOR_MAX_SCANS_PER_MINUTE && state.recentTimestamps.length > 0) {
    const oldest = Math.min(...state.recentTimestamps);
    const waitMs = Math.max(0, oldest + TRANSLATOR_MINUTE_WINDOW_MS - nowMs);
    minuteCooldownSeconds = Math.max(1, Math.ceil(waitMs / 1000));
  }

  return {
    date: state.date,
    usedToday,
    remainingToday,
    dailyCap: TRANSLATOR_MAX_SCANS_PER_DAY,
    usedInLastMinute,
    remainingInMinute,
    perMinuteCap: TRANSLATOR_MAX_SCANS_PER_MINUTE,
    isDailyLimitReached: usedToday >= TRANSLATOR_MAX_SCANS_PER_DAY,
    isMinuteLimitReached: usedInLastMinute >= TRANSLATOR_MAX_SCANS_PER_MINUTE,
    minuteCooldownSeconds,
  };
}

/**
 * Increment both the rolling 60s window and daily counter.
 * Call ONLY after a real outgoing scan succeeds (never on skipped, duplicate, frozen, or aborted frames).
 */
export function recordSuccessfulTranslatorScan(nowMs: number = Date.now()): TranslatorQuotaStatus {
  const state = readStoredQuota(nowMs);
  const next: StoredTranslatorQuota = {
    date: getLocalDateKey(nowMs),
    dailyCount: state.dailyCount + 1,
    recentTimestamps: [...state.recentTimestamps, nowMs],
  };
  writeStoredQuota(next);
  return getTranslatorQuotaStatus(nowMs);
}
