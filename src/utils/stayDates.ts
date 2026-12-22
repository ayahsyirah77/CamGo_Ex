/**
 * Pure, dependency-free UTC date helpers for stay night expansion.
 * Safe to import from both Vite client bundles and Vercel Node ESM serverless functions.
 */

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MAX_EXPANDED_NIGHTS = 366;

/**
 * Single source of truth for unit_availability/{unitCode} document keys.
 * Trims surrounding whitespace and normalizes to uppercase (e.g. " ch-1 " -> "CH-1").
 */
export function normalizeUnitCode(code?: string | null): string {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

function parseUtcMidnightMs(isoDate: string): number | null {
  if (typeof isoDate !== 'string') return null;
  const match = ISO_DATE_REGEX.exec(isoDate.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function formatUtcIsoDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Expands check-in (inclusive) to check-out (exclusive) into UTC YYYY-MM-DD night keys.
 * Returns null if dates are invalid or check-out <= check-in.
 */
export function expandStayNights(
  checkInISO: string,
  checkOutISO: string,
  maxNights: number = MAX_EXPANDED_NIGHTS
): string[] | null {
  const startMs = parseUtcMidnightMs(checkInISO);
  const endMs = parseUtcMidnightMs(checkOutISO);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return null;
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const totalNights = Math.round((endMs - startMs) / DAY_MS);
  if (totalNights <= 0 || totalNights > maxNights) {
    return null;
  }

  const nights: string[] = [];
  for (let i = 0; i < totalNights; i++) {
    nights.push(formatUtcIsoDate(startMs + i * DAY_MS));
  }
  return nights;
}
