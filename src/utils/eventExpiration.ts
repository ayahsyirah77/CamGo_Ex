import { EventNotification } from '../types';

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
    const myt = new Date(referenceDate.getTime() + 8 * 60 * 60 * 1000);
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
    const myt = new Date(date.getTime() + 8 * 60 * 60 * 1000);
    return myt.toISOString().slice(0, 10);
  }
}

/**
 * Extracts the end date (YYYY-MM-DD) from an event's date string.
 * Supports single dates ("2026-12-05"), ranges ("2026-12-01 to 2026-12-05"),
 * slash dates ("YYYY/MM/DD"), and natural dates containing a 4-digit year.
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

  // Fallback for natural date ranges split by "to", "-", or "–" when a 4-digit year is present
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
 * Returns true when an event's end date is strictly before today's date in Malaysia.
 * Events ending today remain active until the day concludes.
 */
export function isEventExpired(
  event: Pick<EventNotification, 'date'>,
  todayYmd: string = getMalaysiaTodayYmd()
): boolean {
  const endYmd = getEventEndYmd(event?.date);
  if (!endYmd) return false;
  return endYmd < todayYmd;
}

export function partitionEventsByExpiry(
  events: EventNotification[],
  todayYmd: string = getMalaysiaTodayYmd()
): {
  active: EventNotification[];
  expired: EventNotification[];
} {
  const active: EventNotification[] = [];
  const expired: EventNotification[] = [];

  for (const evt of events) {
    if (!evt) continue;
    if (isEventExpired(evt, todayYmd)) {
      expired.push(evt);
    } else {
      active.push(evt);
    }
  }

  return { active, expired };
}
