/**
 * Shared RFC 5545 iCal (.ics) Parser, Server-Side Fetcher & Safe Diff Reconciler
 * Note: Uses `.js` extension on relative imports so Vercel Node ESM runtime resolves cleanly.
 */
import { expandStayNights } from './stayDates.js';

export interface ParsedIcalResult {
  icalBlockedDates: string[];
  eventCount: number;
  skippedEventCount: number;
}

export interface FetchIcalOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxNightsPerEvent?: number;
}

export interface IcalDiffResult {
  removedIcalDates: string[];
  addedIcalDates: string[];
  retainedIcalDates: string[];
  nextIcalDates: string[];
}

export interface ReconcileIcalResult {
  blockedDates: string[];
  icalBlockedDates: string[];
  diff: IcalDiffResult;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_MAX_NIGHTS_PER_EVENT = 366;

/**
 * Unfolds RFC 5545 folded lines (CRLF/LF followed by single space or tab).
 */
function unfoldIcalLines(icsText: string): string[] {
  const normalized = icsText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unfolded = normalized.replace(/\n[ \t]/g, '');
  return unfolded.split('\n');
}

/**
 * Converts an iCal DTSTART / DTEND property value into a UTC YYYY-MM-DD date string.
 * Handles VALUE=DATE (YYYYMMDD), UTC (YYYYMMDDTHHMMSSZ), and floating datetimes (YYYYMMDDTHHMMSS).
 */
function parseIcalDateValue(rawValue: string): string | null {
  const cleaned = rawValue.trim();
  const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(cleaned);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
  }

  const dateTimeMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(cleaned);
  if (dateTimeMatch) {
    const year = dateTimeMatch[1];
    const month = dateTimeMatch[2];
    const day = dateTimeMatch[3];
    return `${year}-${month}-${day}`;
  }

  return null;
}

function addDaysToIsoDate(isoDate: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Parses VEVENT blocks from an RFC 5545 .ics calendar string into sorted unique blocked night keys.
 * Skips CANCELLED and TRANSPARENT events. Falls back to 1 night when DTEND is omitted.
 */
export function parseIcalBlockedNights(
  icsText: string,
  maxNightsPerEvent: number = DEFAULT_MAX_NIGHTS_PER_EVENT
): ParsedIcalResult {
  if (typeof icsText !== 'string' || !icsText.trim()) {
    return { icalBlockedDates: [], eventCount: 0, skippedEventCount: 0 };
  }

  const lines = unfoldIcalLines(icsText);
  const blockedSet = new Set<string>();

  let inEvent = false;
  let eventCount = 0;
  let skippedEventCount = 0;

  let dtStart: string | null = null;
  let dtEnd: string | null = null;
  let status = '';
  let transp = '';

  const finalizeEvent = () => {
    eventCount += 1;
    if (status === 'CANCELLED' || transp === 'TRANSPARENT' || !dtStart) {
      skippedEventCount += 1;
      return;
    }

    const effectiveEnd = dtEnd || addDaysToIsoDate(dtStart, 1);
    if (!effectiveEnd) {
      skippedEventCount += 1;
      return;
    }

    const nights = expandStayNights(dtStart, effectiveEnd, maxNightsPerEvent);
    if (!nights || nights.length === 0) {
      skippedEventCount += 1;
      return;
    }

    for (const night of nights) {
      blockedSet.add(night);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      dtStart = null;
      dtEnd = null;
      status = '';
      transp = '';
      continue;
    }

    if (upper === 'END:VEVENT') {
      if (inEvent) {
        finalizeEvent();
      }
      inEvent = false;
      continue;
    }

    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const propHeader = line.slice(0, colonIdx).toUpperCase();
    const propName = propHeader.split(';')[0];
    const propValue = line.slice(colonIdx + 1).trim();

    if (propName === 'DTSTART') {
      dtStart = parseIcalDateValue(propValue);
    } else if (propName === 'DTEND') {
      dtEnd = parseIcalDateValue(propValue);
    } else if (propName === 'STATUS') {
      status = propValue.toUpperCase();
    } else if (propName === 'TRANSP') {
      transp = propValue.toUpperCase();
    }
  }

  return {
    icalBlockedDates: Array.from(blockedSet).sort(),
    eventCount,
    skippedEventCount,
  };
}

/**
 * Fetches an external HTTPS .ics feed server-side with AbortController timeout and byte cap.
 */
export async function fetchIcalBlockedNights(
  icalUrl: string,
  options: FetchIcalOptions = {}
): Promise<ParsedIcalResult> {
  const trimmedUrl = (icalUrl || '').trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmedUrl);
  } catch {
    throw new Error('Invalid iCal URL format.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('Only HTTPS iCal (.ics) feed URLs are allowed.');
  }

  const host = parsedUrl.hostname.toLowerCase();
  const isBlockedHost =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (isBlockedHost) {
    throw new Error('Private or internal iCal hostnames are not allowed.');
  }

  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const maxBytes =
    typeof options.maxBytes === 'number' && options.maxBytes > 0
      ? options.maxBytes
      : DEFAULT_MAX_BYTES;
  const maxNightsPerEvent =
    typeof options.maxNightsPerEvent === 'number' && options.maxNightsPerEvent > 0
      ? options.maxNightsPerEvent
      : DEFAULT_MAX_NIGHTS_PER_EVENT;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(parsedUrl.toString(), {
      method: 'GET',
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`iCal host returned HTTP ${response.status}.`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
        throw new Error(`iCal feed exceeds maximum allowed size (${maxBytes} bytes).`);
      }
    }

    const reader = response.body?.getReader();
    let icsText = '';
    if (reader) {
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            reader.cancel().catch(() => {});
            throw new Error(`iCal feed exceeds maximum allowed size (${maxBytes} bytes).`);
          }
          chunks.push(value);
        }
      }
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      icsText = new TextDecoder('utf-8').decode(combined);
    } else {
      icsText = await response.text();
      if (icsText.length > maxBytes) {
        throw new Error(`iCal feed exceeds maximum allowed size (${maxBytes} bytes).`);
      }
    }

    if (!/BEGIN:VCALENDAR/i.test(icsText)) {
      throw new Error('URL did not return a valid iCalendar (.ics) feed.');
    }

    return parseIcalBlockedNights(icsText, maxNightsPerEvent);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Computes added, removed, and retained external iCal blocked dates.
 */
export function diffIcalBlockedDates(
  previousIcalDates: string[] = [],
  currentIcalDates: string[] = []
): IcalDiffResult {
  const prevSet = new Set(previousIcalDates);
  const currSet = new Set(currentIcalDates);

  const removedIcalDates: string[] = [];
  const retainedIcalDates: string[] = [];
  const addedIcalDates: string[] = [];

  for (const d of prevSet) {
    if (currSet.has(d)) {
      retainedIcalDates.push(d);
    } else {
      removedIcalDates.push(d);
    }
  }

  for (const d of currSet) {
    if (!prevSet.has(d)) {
      addedIcalDates.push(d);
    }
  }

  removedIcalDates.sort();
  retainedIcalDates.sort();
  addedIcalDates.sort();

  return {
    removedIcalDates,
    addedIcalDates,
    retainedIcalDates,
    nextIcalDates: Array.from(currSet).sort(),
  };
}

/**
 * Safely reconciles unit blockedDates with incoming iCal dates:
 * - Removes ONLY stale external holds (present in previousIcalDates but absent in incomingIcalDates)
 * - Preserves manual vendor blocks untouched
 * - Merges all incoming iCal blocked dates
 */
export function reconcileUnitAvailabilityWithIcal(params: {
  currentBlockedDates: string[];
  previousIcalDates: string[];
  incomingIcalDates: string[];
}): ReconcileIcalResult {
  const diff = diffIcalBlockedDates(params.previousIcalDates, params.incomingIcalDates);
  const removedSet = new Set(diff.removedIcalDates);

  const merged = new Set<string>();
  for (const d of params.currentBlockedDates) {
    if (!removedSet.has(d)) {
      merged.add(d);
    }
  }
  for (const d of diff.nextIcalDates) {
    merged.add(d);
  }

  return {
    blockedDates: Array.from(merged).sort(),
    icalBlockedDates: diff.nextIcalDates,
    diff,
  };
}
