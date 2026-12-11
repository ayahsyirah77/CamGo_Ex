import { EventNotification, GalleryItem } from '../types';

export const EVENT_EXPIRY_GRACE_MS = 24 * 60 * 60 * 1000;
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * Returns today's date string in YYYY-MM-DD format anchored to Malaysia time (UTC+8).
 */
export function getMalaysiaTodayYmd(referenceDate: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kuala_Lumpur',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(referenceDate);
  } catch {
    const myt = new Date(referenceDate.getTime() + MYT_OFFSET_MS);
    return myt.toISOString().slice(0, 10);
  }
}

function formatDateInMalaysiaYmd(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kuala_Lumpur',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const myt = new Date(date.getTime() + MYT_OFFSET_MS);
    return myt.toISOString().slice(0, 10);
  }
}

/**
 * Normalizes DD/MM/YYYY or DD-MM-YYYY into YYYY-MM-DD when unambiguous.
 */
function normalizeDmyToken(token: string): string | null {
  const m = token.match(/^(\d{2})[-/](\d{2})[-/](20\d{2})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Extracts the end date (YYYY-MM-DD) from an event's date string.
 * Supports single dates ("2026-12-05"), ranges ("2026-12-01 to 2026-12-05"),
 * slash dates ("YYYY/MM/DD" or "DD/MM/YYYY"), and natural dates containing a 4-digit year.
 */
export function getEventEndYmd(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // Match all ISO-like YYYY-MM-DD or YYYY/MM/DD dates; the last one represents the end date
  const isoMatches = trimmed.match(/\b(\d{4}[-/]\d{2}[-/]\d{2})\b/g);
  if (isoMatches && isoMatches.length > 0) {
    return isoMatches[isoMatches.length - 1].replace(/\//g, '-');
  }

  // Match DD/MM/YYYY or DD-MM-YYYY tokens
  const dmyMatches = trimmed.match(/\b(\d{2}[-/]\d{2}[-/]20\d{2})\b/g);
  if (dmyMatches && dmyMatches.length > 0) {
    const normalized = normalizeDmyToken(dmyMatches[dmyMatches.length - 1]);
    if (normalized) return normalized;
  }

  // Fallback for natural date ranges split by "to", "-", "–", or "hingga" when a 4-digit year is present
  if (/\b20\d{2}\b/.test(trimmed)) {
    const parts = trimmed.split(/\s+(?:to|-|–|hingga)\s+/i);
    const candidate = parts[parts.length - 1]?.trim();
    if (candidate) {
      const parsed = Date.parse(candidate);
      if (!Number.isNaN(parsed)) {
        return formatDateInMalaysiaYmd(new Date(parsed));
      }
    }
    const wholeParsed = Date.parse(trimmed);
    if (!Number.isNaN(wholeParsed)) {
      return formatDateInMalaysiaYmd(new Date(wholeParsed));
    }
  }

  return null;
}

/**
 * Computes the UTC millisecond timestamp at the exact end of a YYYY-MM-DD date
 * in Malaysia time (UTC+8), i.e., midnight (00:00:00.000 MYT) of the following day.
 */
export function getMalaysiaEndOfDayMs(ymd: string): number | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - MYT_OFFSET_MS;
}

/**
 * Returns the exact UTC millisecond timestamp at which an event/happening expires
 * (24 hours after the event/happening date or timestamp has passed).
 */
export function getEventExpirationTimestampMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // If explicit ISO datetime with time & offset/Z is given (e.g. "2026-12-10T18:00:00+08:00")
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed + EVENT_EXPIRY_GRACE_MS;
    }
  }

  const endYmd = getEventEndYmd(trimmed);
  if (!endYmd) return null;

  const endOfDayMs = getMalaysiaEndOfDayMs(endYmd);
  if (endOfDayMs === null) return null;

  return endOfDayMs + EVENT_EXPIRY_GRACE_MS;
}

/**
 * Returns true when 24 hours have passed since an event's end date/time.
 * Supports passing either a reference timestamp (ms) or a YYYY-MM-DD date string.
 */
export function isEventExpired(
  event: Pick<EventNotification, 'date'>,
  referenceNowOrYmd: number | string = Date.now()
): boolean {
  const expMs = getEventExpirationTimestampMs(event?.date);
  if (expMs === null) return false;

  if (typeof referenceNowOrYmd === 'number') {
    return referenceNowOrYmd >= expMs;
  }

  // If a YYYY-MM-DD string was passed, anchor to start of that Malaysia day
  const refStartMs = Date.parse(`${referenceNowOrYmd}T00:00:00+08:00`);
  if (!Number.isFinite(refStartMs)) {
    return Date.now() >= expMs;
  }
  return refStartMs >= expMs;
}

/**
 * Extracts the relevant happening/event date string from a GalleryItem.
 * Timeless scenic gallery photos without an event date never auto-expire.
 */
export function getGalleryItemEventDateStr(item?: Partial<GalleryItem> | null): string | null {
  if (!item) return null;

  const explicitDate =
    (typeof item.eventDateTo === 'string' && item.eventDateTo.trim()) ||
    (typeof item.eventDate === 'string' && item.eventDate.trim()) ||
    (typeof item.date === 'string' && item.date.trim()) ||
    '';

  if (explicitDate) return explicitDate;

  // Legacy Gallery items categorized as Events / Notice that embedded an ISO/year date in title/description
  const cat = (item.category || '').toLowerCase();
  if (cat.includes('event') || cat.includes('notice') || cat.includes('happening')) {
    const fromTitle = getEventEndYmd(item.title);
    if (fromTitle) return fromTitle;
    const fromDesc = getEventEndYmd(item.description);
    if (fromDesc) return fromDesc;
  }

  return null;
}

/**
 * Returns true when a Highland Gallery item has an event/happening date that
 * has passed by more than 24 hours.
 */
export function isGalleryItemExpired(
  item?: Partial<GalleryItem> | null,
  referenceNowMs: number = Date.now()
): boolean {
  const dateStr = getGalleryItemEventDateStr(item);
  if (!dateStr) return false;
  const expMs = getEventExpirationTimestampMs(dateStr);
  if (expMs === null) return false;
  return referenceNowMs >= expMs;
}

export function partitionEventsByExpiry(
  events: EventNotification[],
  referenceNowMs: number = Date.now()
): {
  active: EventNotification[];
  expired: EventNotification[];
} {
  const active: EventNotification[] = [];
  const expired: EventNotification[] = [];

  for (const evt of events) {
    if (!evt) continue;
    if (isEventExpired(evt, referenceNowMs)) {
      expired.push(evt);
    } else {
      active.push(evt);
    }
  }

  return { active, expired };
}

export function partitionGalleryByExpiry(
  items: GalleryItem[],
  referenceNowMs: number = Date.now()
): {
  active: GalleryItem[];
  expired: GalleryItem[];
} {
  const active: GalleryItem[] = [];
  const expired: GalleryItem[] = [];

  for (const item of items) {
    if (!item) continue;
    if (isGalleryItemExpired(item, referenceNowMs)) {
      expired.push(item);
    } else {
      active.push(item);
    }
  }

  return { active, expired };
}

