/**
 * Official Malaysia National & Pahang State Public Holidays (2026–2027)
 * Cameron Highlands is located in Pahang, so both National and Pahang State holidays apply.
 * Note: Islamic holiday dates remain subject to official moon-sighting announcements.
 */

export type HolidayScope = 'national' | 'pahang';

export interface MalaysiaHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  scope: HolidayScope;
}

export type RateTierKey = 'weekday' | 'weekend' | 'holiday';

export interface StayPricingRates {
  weekdayRate: number;
  weekendRate: number;
  holidayRate: number;
}

export interface NightlyRateDetail {
  date: string;
  tier: RateTierKey;
  rate: number;
  holiday?: MalaysiaHoliday;
}

export interface StayPricingBreakdown {
  totalPrice: number;
  dominantTier: RateTierKey;
  weekdayNights: number;
  weekendNights: number;
  holidayNights: number;
  holidayMatches: MalaysiaHoliday[];
  nightlyDetails: NightlyRateDetail[];
}

const EXACT_HOLIDAYS: MalaysiaHoliday[] = [
  // 2026 — Pahang & Malaysia National Holidays
  { date: '2026-01-01', name: "New Year's Day", scope: 'national' },
  { date: '2026-02-17', name: 'Chinese New Year', scope: 'national' },
  { date: '2026-02-18', name: 'Chinese New Year (Day 2)', scope: 'national' },
  { date: '2026-03-07', name: 'Nuzul Al-Quran', scope: 'pahang' },
  { date: '2026-03-21', name: 'Hari Raya Aidilfitri', scope: 'national' },
  { date: '2026-03-22', name: 'Hari Raya Aidilfitri (Day 2)', scope: 'national' },
  { date: '2026-03-23', name: 'Hari Raya Aidilfitri (Replacement)', scope: 'national' },
  { date: '2026-05-01', name: 'Labour Day', scope: 'national' },
  { date: '2026-05-22', name: 'Hari Hol Pahang', scope: 'pahang' },
  { date: '2026-05-27', name: 'Hari Raya Haji', scope: 'national' },
  { date: '2026-05-31', name: 'Wesak Day', scope: 'national' },
  { date: '2026-06-01', name: "Agong's Birthday / Wesak Replacement", scope: 'national' },
  { date: '2026-06-17', name: 'Awal Muharram', scope: 'national' },
  { date: '2026-07-31', name: "Sultan of Pahang's Birthday", scope: 'pahang' },
  { date: '2026-08-25', name: 'Maulidur Rasul', scope: 'national' },
  { date: '2026-08-31', name: 'Hari Merdeka (National Day)', scope: 'national' },
  { date: '2026-09-16', name: 'Malaysia Day', scope: 'national' },
  { date: '2026-11-08', name: 'Deepavali', scope: 'national' },
  { date: '2026-11-09', name: 'Deepavali (Replacement)', scope: 'national' },
  { date: '2026-12-25', name: 'Christmas Day', scope: 'national' },

  // 2027 — Pahang & Malaysia National Holidays
  { date: '2027-01-01', name: "New Year's Day", scope: 'national' },
  { date: '2027-02-06', name: 'Chinese New Year', scope: 'national' },
  { date: '2027-02-07', name: 'Chinese New Year (Day 2)', scope: 'national' },
  { date: '2027-02-08', name: 'Chinese New Year (Replacement)', scope: 'national' },
  { date: '2027-02-24', name: 'Nuzul Al-Quran', scope: 'pahang' },
  { date: '2027-03-10', name: 'Hari Raya Aidilfitri', scope: 'national' },
  { date: '2027-03-11', name: 'Hari Raya Aidilfitri (Day 2)', scope: 'national' },
  { date: '2027-05-01', name: 'Labour Day', scope: 'national' },
  { date: '2027-05-17', name: 'Hari Raya Haji', scope: 'national' },
  { date: '2027-05-20', name: 'Wesak Day', scope: 'national' },
  { date: '2027-05-22', name: 'Hari Hol Pahang', scope: 'pahang' },
  { date: '2027-06-06', name: 'Awal Muharram', scope: 'national' },
  { date: '2027-06-07', name: "Agong's Birthday / Awal Muharram Replacement", scope: 'national' },
  { date: '2027-07-30', name: "Sultan of Pahang's Birthday", scope: 'pahang' },
  { date: '2027-08-15', name: 'Maulidur Rasul', scope: 'national' },
  { date: '2027-08-16', name: 'Maulidur Rasul (Replacement)', scope: 'national' },
  { date: '2027-08-31', name: 'Hari Merdeka (National Day)', scope: 'national' },
  { date: '2027-09-16', name: 'Malaysia Day', scope: 'national' },
  { date: '2027-10-28', name: 'Deepavali', scope: 'national' },
  { date: '2027-12-25', name: 'Christmas Day', scope: 'national' },
];

const HOLIDAY_MAP = new Map<string, MalaysiaHoliday>(
  EXACT_HOLIDAYS.map((h) => [h.date, h])
);

const FIXED_ANNUAL_FALLBACKS: Array<{ mmdd: string; name: string; scope: HolidayScope }> = [
  { mmdd: '01-01', name: "New Year's Day", scope: 'national' },
  { mmdd: '05-01', name: 'Labour Day', scope: 'national' },
  { mmdd: '05-22', name: 'Hari Hol Pahang', scope: 'pahang' },
  { mmdd: '07-30', name: "Sultan of Pahang's Birthday", scope: 'pahang' },
  { mmdd: '08-31', name: 'Hari Merdeka (National Day)', scope: 'national' },
  { mmdd: '09-16', name: 'Malaysia Day', scope: 'national' },
  { mmdd: '12-25', name: 'Christmas Day', scope: 'national' },
];

/**
 * Looks up whether a YYYY-MM-DD date is a Malaysia national or Pahang state public holiday.
 * Uses exact verified dates for 2026–2027 and fixed-date annual fallback for later years.
 */
export function getMalaysiaPahangHoliday(isoDate: string): MalaysiaHoliday | null {
  const clean = (isoDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;

  const exact = HOLIDAY_MAP.get(clean);
  if (exact) return exact;

  const year = Number(clean.slice(0, 4));
  if (year >= 2028) {
    const mmdd = clean.slice(5);
    const fixed = FIXED_ANNUAL_FALLBACKS.find((f) => f.mmdd === mmdd);
    if (fixed) {
      return { date: clean, name: fixed.name, scope: fixed.scope };
    }
  }
  return null;
}

/**
 * Returns true if the given YYYY-MM-DD date falls on a Cameron Highlands weekend night (Fri/Sat/Sun),
 * matching the existing homestay tier rule in CamGo.
 */
export function isWeekendNight(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return false;
  const day = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  ).getUTCDay();
  return day === 5 || day === 6 || day === 0;
}

/**
 * Computes exact night-by-night pricing across a stay range using Holiday > Weekend > Weekday priority.
 */
export function calculateStayPricingBreakdown(
  nights: string[],
  rates: StayPricingRates
): StayPricingBreakdown {
  const wd = rates.weekdayRate > 0 ? rates.weekdayRate : 0;
  const we = rates.weekendRate > 0 ? rates.weekendRate : 0;
  const hol = rates.holidayRate > 0 ? rates.holidayRate : 0;

  let weekdayNights = 0;
  let weekendNights = 0;
  let holidayNights = 0;
  let totalPrice = 0;
  const holidayMatches: MalaysiaHoliday[] = [];
  const nightlyDetails: NightlyRateDetail[] = [];

  for (const iso of nights) {
    const holiday = getMalaysiaPahangHoliday(iso);
    if (holiday) {
      const rate = hol || we || wd;
      holidayNights += 1;
      totalPrice += rate;
      holidayMatches.push(holiday);
      nightlyDetails.push({ date: iso, tier: 'holiday', rate, holiday });
    } else if (isWeekendNight(iso)) {
      const rate = we || wd || hol;
      weekendNights += 1;
      totalPrice += rate;
      nightlyDetails.push({ date: iso, tier: 'weekend', rate });
    } else {
      const rate = wd || we || hol;
      weekdayNights += 1;
      totalPrice += rate;
      nightlyDetails.push({ date: iso, tier: 'weekday', rate });
    }
  }

  const dominantTier: RateTierKey =
    holidayNights > 0 && hol > 0
      ? 'holiday'
      : weekendNights > 0 && we > 0
      ? 'weekend'
      : wd > 0
      ? 'weekday'
      : we > 0
      ? 'weekend'
      : hol > 0
      ? 'holiday'
      : 'weekday';

  return {
    totalPrice,
    dominantTier,
    weekdayNights,
    weekendNights,
    holidayNights,
    holidayMatches,
    nightlyDetails,
  };
}
