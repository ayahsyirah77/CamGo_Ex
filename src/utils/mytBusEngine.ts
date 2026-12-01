import {
  ALL_BUS_ROUTE_ENTRIES,
  BUS_SCHEDULES,
  BusDirection,
  BusRouteEntry,
  BusScheduleRoute,
  BusScheduleWindowId,
  DEC_2026_BUS_ROUTES,
  STANDARD_BUS_ROUTES,
  TANAH_RATA_BUS_TERMINAL,
} from '../data/busSchedules';

export interface MalaysiaTimeParts {
  hour: number;
  minute: number;
  second: number;
  minutesSinceMidnight: number;
  clock24h: string;
  clock12h: string;
  mytDateIso: string;
  dateLabelEn: string;
  dateLabelBm: string;
}

export interface EvaluatedDepartureSlot {
  time24h: string;
  time12h: string;
  minutesSinceMidnight: number;
  status: 'departed' | 'next' | 'upcoming';
  isTomorrow: boolean;
  minutesUntil: number;
  isBoardingSoon: boolean;
  countdownEn: string;
  countdownBm: string;
}

export interface NextDepartingBusSummary {
  route: BusScheduleRoute;
  direction: BusDirection;
  destinationEn: string;
  destinationBm: string;
  originEn: string;
  originBm: string;
  time24h: string;
  time12h: string;
  minutesUntil: number;
  isTomorrow: boolean;
  isBoardingSoon: boolean;
  countdownEn: string;
  countdownBm: string;
}

export interface NextEntryBusSummary {
  entry: BusRouteEntry;
  time24h: string;
  time12h: string;
  minutesUntil: number;
  isTomorrow: boolean;
  isBoardingSoon: boolean;
  countdownEn: string;
  countdownBm: string;
}

const OFFLINE_BUS_CACHE_KEY = 'camgo_bus_schedule_offline_v2';
const OFFLINE_IDB_NAME = 'camgo_offline_transport_db';
const OFFLINE_IDB_STORE = 'bus_schedules';

/**
 * Strictly parses current Malaysia Time (Asia/Kuala_Lumpur) using Intl.DateTimeFormat
 * so schedule countdowns never shift even if the traveler's phone is set to another timezone.
 */
export function getMalaysiaTimeParts(date: Date = new Date()): MalaysiaTimeParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';

  const isoParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const getIsoPart = (type: Intl.DateTimeFormatPartTypes) =>
    isoParts.find((p) => p.type === type)?.value || '';
  const mytDateIso = `${getIsoPart('year')}-${getIsoPart('month')}-${getIsoPart('day')}`;

  let hour = Number(getPart('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(getPart('minute')) || 0;
  const second = Number(getPart('second')) || 0;
  const minutesSinceMidnight = hour * 60 + minute;

  const pad = (n: number) => String(n).padStart(2, '0');
  const clock24h = `${pad(hour)}:${pad(minute)}`;
  const clock12h = format24hTo12h(clock24h);
  const dateLabelEn = `${getPart('weekday')}, ${getPart('day')} ${getPart('month')} ${getPart('year')}`;
  const dateLabelBm = `${getPart('day')} ${getPart('month')} ${getPart('year')}`;

  return {
    hour,
    minute,
    second,
    minutesSinceMidnight,
    clock24h,
    clock12h,
    mytDateIso,
    dateLabelEn,
    dateLabelBm,
  };
}

/**
 * Automatically selects the 02 Dec – 08 Dec 2026 schedule window if the current
 * Malaysia date falls inside 2026-12-02 .. 2026-12-08 inclusive.
 */
export function getDefaultBusScheduleWindow(date: Date = new Date()): BusScheduleWindowId {
  const { mytDateIso } = getMalaysiaTimeParts(date);
  if (mytDateIso >= '2026-12-02' && mytDateIso <= '2026-12-08') {
    return 'dec_02_08_2026';
  }
  return 'standard';
}

export function getRoutesForScheduleWindow(windowId: BusScheduleWindowId): BusRouteEntry[] {
  return windowId === 'dec_02_08_2026' ? DEC_2026_BUS_ROUTES : STANDARD_BUS_ROUTES;
}

export function getNextDepartingBusFromEntries(
  entries: BusRouteEntry[],
  now: Date = new Date()
): NextEntryBusSummary | null {
  if (!entries || entries.length === 0) return null;
  const myt = getMalaysiaTimeParts(now);

  const todayCandidates: NextEntryBusSummary[] = [];
  const tomorrowCandidates: NextEntryBusSummary[] = [];

  for (const entry of entries) {
    for (const time24h of entry.departureTimes) {
      const mins = parseTime24hToMinutes(time24h);
      if (mins >= myt.minutesSinceMidnight) {
        const diff = mins - myt.minutesSinceMidnight;
        const labels = formatCountdownLabels(diff, false);
        todayCandidates.push({
          entry,
          time24h,
          time12h: format24hTo12h(time24h),
          minutesUntil: diff,
          isTomorrow: false,
          ...labels,
        });
      } else {
        const diffTomorrow = 24 * 60 - myt.minutesSinceMidnight + mins;
        const labels = formatCountdownLabels(diffTomorrow, true);
        tomorrowCandidates.push({
          entry,
          time24h,
          time12h: format24hTo12h(time24h),
          minutesUntil: diffTomorrow,
          isTomorrow: true,
          ...labels,
        });
      }
    }
  }

  if (todayCandidates.length > 0) {
    todayCandidates.sort((a, b) => a.minutesUntil - b.minutesUntil);
    return todayCandidates[0];
  }

  if (tomorrowCandidates.length > 0) {
    tomorrowCandidates.sort((a, b) => a.minutesUntil - b.minutesUntil);
    return tomorrowCandidates[0];
  }

  return null;
}

export function cacheBusEntriesOffline(entries: BusRouteEntry[] = ALL_BUS_ROUTE_ENTRIES): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      OFFLINE_BUS_CACHE_KEY,
      JSON.stringify({
        version: 2,
        cachedAt: new Date().toISOString(),
        terminal: TANAH_RATA_BUS_TERMINAL,
        entries,
      })
    );
  } catch {
    // ignore storage quota
  }
}

export function parseTime24hToMinutes(time24h: string): number {
  const [hStr, mStr] = (time24h || '00:00').split(':');
  const h = Math.max(0, Math.min(23, Number(hStr) || 0));
  const m = Math.max(0, Math.min(59, Number(mStr) || 0));
  return h * 60 + m;
}

export function format24hTo12h(time24h: string): string {
  const [hStr, mStr] = (time24h || '00:00').split(':');
  const h = Number(hStr) || 0;
  const m = String(Number(mStr) || 0).padStart(2, '0');
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${m} ${suffix}`;
}

export function formatCountdownLabels(minutesUntil: number, isTomorrow: boolean): {
  isBoardingSoon: boolean;
  countdownEn: string;
  countdownBm: string;
} {
  if (isTomorrow) {
    const hrs = Math.floor(minutesUntil / 60);
    const mins = minutesUntil % 60;
    return {
      isBoardingSoon: false,
      countdownEn: hrs > 0 ? `Tomorrow · in ${hrs}h ${mins}m` : `Tomorrow · in ${mins}m`,
      countdownBm: hrs > 0 ? `Esok · ${hrs}j ${mins}m lagi` : `Esok · ${mins}m lagi`,
    };
  }
  if (minutesUntil <= 15) {
    return {
      isBoardingSoon: true,
      countdownEn: minutesUntil <= 1 ? 'Boarding Now' : `Boarding Soon (${minutesUntil}m)`,
      countdownBm: minutesUntil <= 1 ? 'Sedang Naik' : `Naik Segera (${minutesUntil}m)`,
    };
  }
  if (minutesUntil < 60) {
    return {
      isBoardingSoon: false,
      countdownEn: `Departs in ${minutesUntil}m`,
      countdownBm: `Berlepas dlm ${minutesUntil}m`,
    };
  }
  const hrs = Math.floor(minutesUntil / 60);
  const mins = minutesUntil % 60;
  return {
    isBoardingSoon: false,
    countdownEn: mins > 0 ? `Departs in ${hrs}h ${mins}m` : `Departs in ${hrs}h`,
    countdownBm: mins > 0 ? `Berlepas dlm ${hrs}j ${mins}m` : `Berlepas dlm ${hrs}j`,
  };
}

/**
 * Evaluates all departure slots for a single route in the chosen direction against MYT.
 * Automatically rolls over to tomorrow's earliest slot after today's final departure passes.
 */
export function evaluateRouteDepartures(
  departureTimes: string[],
  mytNow: MalaysiaTimeParts
): {
  slots: EvaluatedDepartureSlot[];
  nextSlot: EvaluatedDepartureSlot | null;
  allDepartedToday: boolean;
} {
  const sorted = [...departureTimes].sort(
    (a, b) => parseTime24hToMinutes(a) - parseTime24hToMinutes(b)
  );
  if (sorted.length === 0) {
    return { slots: [], nextSlot: null, allDepartedToday: false };
  }

  const firstUpcomingIdx = sorted.findIndex(
    (t) => parseTime24hToMinutes(t) >= mytNow.minutesSinceMidnight
  );

  const allDepartedToday = firstUpcomingIdx === -1;

  const slots: EvaluatedDepartureSlot[] = sorted.map((time24h, idx) => {
    const mins = parseTime24hToMinutes(time24h);
    const isTomorrow = allDepartedToday && idx === 0;
    const status: EvaluatedDepartureSlot['status'] = allDepartedToday
      ? idx === 0
        ? 'next'
        : 'departed'
      : idx < firstUpcomingIdx
      ? 'departed'
      : idx === firstUpcomingIdx
      ? 'next'
      : 'upcoming';

    const minutesUntil = isTomorrow
      ? 24 * 60 - mytNow.minutesSinceMidnight + mins
      : Math.max(0, mins - mytNow.minutesSinceMidnight);

    const { isBoardingSoon, countdownEn, countdownBm } = formatCountdownLabels(
      minutesUntil,
      isTomorrow
    );

    return {
      time24h,
      time12h: format24hTo12h(time24h),
      minutesSinceMidnight: mins,
      status,
      isTomorrow,
      minutesUntil,
      isBoardingSoon,
      countdownEn,
      countdownBm,
    };
  });

  const nextSlot = slots.find((s) => s.status === 'next') || null;
  return { slots, nextSlot, allDepartedToday };
}

/**
 * Finds the very next departing bus across a list of routes in Malaysia Time (MYT).
 * If every departure today has already left (e.g. after 18:15 / 18:30), cleanly rolls over
 * to tomorrow's earliest departure (e.g. 08:00 AM / 07:15 AM) so the banner is always helpful.
 */
export function getNextDepartingBus(
  routes: BusScheduleRoute[] = BUS_SCHEDULES,
  direction: BusDirection = 'from_cameron',
  now: Date = new Date()
): NextDepartingBusSummary | null {
  if (!routes || routes.length === 0) return null;
  const myt = getMalaysiaTimeParts(now);

  const todayCandidates: NextDepartingBusSummary[] = [];
  const tomorrowCandidates: NextDepartingBusSummary[] = [];

  for (const route of routes) {
    const leg = direction === 'from_cameron' ? route.fromCameron : route.toCameron;
    for (const time24h of leg.departureTimes) {
      const mins = parseTime24hToMinutes(time24h);
      if (mins >= myt.minutesSinceMidnight) {
        const diff = mins - myt.minutesSinceMidnight;
        const labels = formatCountdownLabels(diff, false);
        todayCandidates.push({
          route,
          direction,
          destinationEn: leg.destinationEn,
          destinationBm: leg.destinationBm,
          originEn: leg.originEn,
          originBm: leg.originBm,
          time24h,
          time12h: format24hTo12h(time24h),
          minutesUntil: diff,
          isTomorrow: false,
          ...labels,
        });
      } else {
        const diffTomorrow = 24 * 60 - myt.minutesSinceMidnight + mins;
        const labels = formatCountdownLabels(diffTomorrow, true);
        tomorrowCandidates.push({
          route,
          direction,
          destinationEn: leg.destinationEn,
          destinationBm: leg.destinationBm,
          originEn: leg.originEn,
          originBm: leg.originBm,
          time24h,
          time12h: format24hTo12h(time24h),
          minutesUntil: diffTomorrow,
          isTomorrow: true,
          ...labels,
        });
      }
    }
  }

  if (todayCandidates.length > 0) {
    todayCandidates.sort((a, b) => a.minutesUntil - b.minutesUntil);
    return todayCandidates[0];
  }

  if (tomorrowCandidates.length > 0) {
    // Pick earliest morning departure tomorrow (preferring 08:00 AM if tied/standard terminal roll-over, otherwise earliest time)
    tomorrowCandidates.sort((a, b) => a.minutesUntil - b.minutesUntil);
    return tomorrowCandidates[0];
  }

  return null;
}

/**
 * Offline-first persistence to localStorage & IndexedDB so bus schedules and terminal data
 * remain instantly available across Cameron Highlands dead zones.
 */
export function cacheBusSchedulesOffline(routes: BusScheduleRoute[] = BUS_SCHEDULES): void {
  if (typeof window === 'undefined') return;
  const payload = {
    version: 1,
    cachedAt: new Date().toISOString(),
    terminal: TANAH_RATA_BUS_TERMINAL,
    routes,
  };

  try {
    localStorage.setItem(OFFLINE_BUS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota
  }

  if ('indexedDB' in window) {
    try {
      const req = indexedDB.open(OFFLINE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(OFFLINE_IDB_STORE)) {
          idb.createObjectStore(OFFLINE_IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const idb = req.result;
          const tx = idb.transaction(OFFLINE_IDB_STORE, 'readwrite');
          tx.objectStore(OFFLINE_IDB_STORE).put(payload, 'active_schedule');
        } catch {
          // ignore IDB write error
        }
      };
    } catch {
      // ignore IndexedDB blocked contexts
    }
  }
}

export function getOfflineCachedBusSchedules(): BusScheduleRoute[] {
  if (typeof window === 'undefined') return BUS_SCHEDULES;
  try {
    const raw = localStorage.getItem(OFFLINE_BUS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.routes) && parsed.routes.length > 0) {
        return parsed.routes as BusScheduleRoute[];
      }
    }
  } catch {
    // ignore parse errors
  }
  return BUS_SCHEDULES;
}
