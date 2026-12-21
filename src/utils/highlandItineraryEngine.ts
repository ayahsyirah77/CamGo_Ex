import {
  CamgoHazard,
  Coordinates,
  CorridorGateway,
  DayItinerary,
  HazardAlert,
  ItineraryActivity,
  ItineraryPlan,
  Place,
  RainyDayAlternative,
  Township,
  TrafficAlert,
  TravelerMode,
} from '../types';
import { calculateDistanceKm, calculateTravelTimeMins } from './highlandLogic';

export const PINNED_ITINERARY_STORAGE_KEY = 'camgo_pinned_itinerary_stops_v1';
export const OFFLINE_TRIP_PACKS_LS_KEY = 'camgo_offline_trip_packs_v1';
export const OPEN_METEO_CACHE_LS_KEY = 'camgo_open_meteo_itinerary_cache_v1';

export const CAMERON_EMERGENCY_CONTACTS = [
  { label: 'National Emergency (999)', phone: '999' },
  { label: 'Hospital Sultanah Hajah Kalsom (Tanah Rata)', phone: '+60 5-491 1866' },
  { label: 'IPD Cameron Highlands (PDRM)', phone: '+60 5-491 1222' },
  { label: 'JKR Cameron Highlands (Road/Slope)', phone: '+60 5-491 1040' },
  { label: 'Bomba & Penyelamat CH (SAR)', phone: '+60 5-491 1444' },
  { label: 'MDCH Municipal Council', phone: '+60 5-491 1455' },
];

export const CORRIDOR_GATEWAY_OPTIONS: Array<{
  id: CorridorGateway;
  label: string;
  shortLabel: string;
  routeCode: 'FT59' | 'FT185' | 'FT102';
  entryTownship: Township;
  advisory: string;
}> = [
  {
    id: 'FT185_SIMPANG_PULAI',
    label: 'FT185 Simpang Pulai (Ipoh / North PLUS)',
    shortLabel: 'FT185 Simpang Pulai',
    routeCode: 'FT185',
    entryTownship: 'Kampung Raja',
    advisory: 'Wider dual-lane mountain highway; heavy fog near Pos Slim/Blue Valley after 4:30 PM.',
  },
  {
    id: 'FT59_TAPAH',
    label: 'FT59 Tapah (South PLUS / KL)',
    shortLabel: 'FT59 Tapah',
    routeCode: 'FT59',
    entryTownship: 'Ringlet',
    advisory: '300+ tight winding hairpins, steep drops & narrow passing past Lata Iskandar; descend before dusk.',
  },
  {
    id: 'FT185_LOJING_GUA_MUSANG',
    label: 'FT185 Lojing – Gua Musang (Kelantan / East)',
    shortLabel: 'FT185 Lojing',
    routeCode: 'FT185',
    entryTownship: 'Blue Valley',
    advisory: 'Isolated slope corridors near Pos Blau / Sec 84; check JKR status before late-afternoon transit.',
  },
  {
    id: 'FT102_SUNGAI_KOYAN',
    label: 'FT102 Sungai Koyan (Raub / Kuantan / Karak)',
    shortLabel: 'FT102 Sg. Koyan',
    routeCode: 'FT102',
    entryTownship: 'Ringlet',
    advisory: 'Long zero-signal forest stretch through Pos Betau; download Offline Trip Pack before leaving.',
  },
];

export const TRAVELER_MODE_OPTIONS: Array<{
  id: TravelerMode;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    id: 'with_car',
    label: 'With Car',
    badge: 'Full Spine',
    desc: 'North–south spine loops from Ringlet to Kg. Raja with zero backtracking.',
  },
  {
    id: 'no_car_walkable',
    label: 'No-Car / Walkable',
    badge: 'Tanah Rata Loop',
    desc: 'Walkable Tanah Rata town, Parit Falls, Agro Tech & short Grab hops only.',
  },
  {
    id: 'family_kids',
    label: 'Family w/ Kids',
    badge: 'Easy Parking',
    desc: 'Stroller-friendly farms, sheep, lavender, gentle tea viewpoints & steamboat.',
  },
  {
    id: 'hiker',
    label: 'Hiker',
    badge: '07:00 Cloud Window',
    desc: 'Early summit trails (Mossy Forest, Gunung Brinchang, Irau, Jasar) before fog.',
  },
  {
    id: 'halal_friendly',
    label: 'Halal Dining',
    badge: 'Muslim-Friendly',
    desc: 'Prioritizes halal cafés, Malay/mamak favourites, Surau access & steamboat.',
  },
];

export const SPINE_TOWNSHIP_ORDER: Record<string, number> = {
  Ringlet: 1,
  'Bertam Valley': 2,
  Habu: 3,
  'Tanah Rata': 4,
  Brinchang: 5,
  'Kea Farm': 6,
  Tringkap: 7,
  'Kuala Terla': 8,
  'Kampung Raja': 9,
  'Blue Valley': 10,
};

export const TOWN_COORDS_LOOKUP: Record<Township, Coordinates> = {
  Ringlet: { lat: 4.4128, lng: 101.3812 },
  'Bertam Valley': { lat: 4.4178, lng: 101.3985 },
  Habu: { lat: 4.4518, lng: 101.3852 },
  'Tanah Rata': { lat: 4.4715, lng: 101.3805 },
  Brinchang: { lat: 4.4905, lng: 101.3892 },
  'Kea Farm': { lat: 4.5078, lng: 101.4088 },
  Tringkap: { lat: 4.5122, lng: 101.4215 },
  'Kuala Terla': { lat: 4.5422, lng: 101.4182 },
  'Kampung Raja': { lat: 4.5668, lng: 101.4112 },
  'Blue Valley': { lat: 4.5888, lng: 101.4215 },
};

const INDOOR_RAINY_DAY_LIBRARY: Record<string, RainyDayAlternative> = {
  Brinchang: {
    title: 'Time Tunnel Museum & Indoor Heritage Gallery',
    township: 'Brinchang',
    coordinates: { lat: 4.4946, lng: 101.3911 },
    estimatedCost: 8,
    openingHours: '09:00 AM – 06:00 PM',
    reason: '100% sheltered indoor museum between Tanah Rata & Brinchang with covered stalls.',
  },
  'Kea Farm': {
    title: 'BOH Tea Centre Sungai Palas Indoor Gallery & Café',
    township: 'Kea Farm',
    coordinates: { lat: 4.5162, lng: 101.4158 },
    estimatedCost: 18,
    openingHours: '08:30 AM – 04:30 PM (Closed Mon)',
    reason: 'Sheltered glass viewing deck & factory gallery ideal during highland downpours.',
  },
  'Tanah Rata': {
    title: "The Lord's Cafe & Covered Heritage Teahouse",
    township: 'Tanah Rata',
    coordinates: { lat: 4.4706, lng: 101.3773 },
    estimatedCost: 22,
    openingHours: '09:30 AM – 06:00 PM (Closed Sun)',
    reason: 'Warm scones & tea indoors in Tanah Rata town center when outdoor trails turn muddy.',
  },
  Habu: {
    title: 'BOH Tea Estate Habu Indoor Tea Room & Processing Tour',
    township: 'Habu',
    coordinates: { lat: 4.4519, lng: 101.4092 },
    estimatedCost: 15,
    openingHours: '09:00 AM – 04:30 PM (Closed Mon)',
    reason: 'Sheltered tea lounge & factory exhibition along Habu corridor.',
  },
  Tringkap: {
    title: 'Cameron Flora Glasshouse & Covered Berry Café',
    township: 'Tringkap',
    coordinates: { lat: 4.5122, lng: 101.4215 },
    estimatedCost: 25,
    openingHours: '09:00 AM – 05:30 PM',
    reason: 'Roofed glasshouse planters and warm dessert tables dry during afternoon mist/rain.',
  },
  Ringlet: {
    title: 'Cameron Valley Tea House 1 Sheltered Deck',
    township: 'Ringlet',
    coordinates: { lat: 4.4422, lng: 101.3728 },
    estimatedCost: 20,
    openingHours: '08:30 AM – 06:00 PM',
    reason: 'Direct roadside parking with covered terrace overlooking rain-misted tea slopes.',
  },
};

export function getRainyDayBackupForStop(township: Township, title: string): RainyDayAlternative {
  const lower = title.toLowerCase();
  if (lower.includes('time tunnel')) {
    return INDOOR_RAINY_DAY_LIBRARY['Tanah Rata'];
  }
  if (lower.includes('boh') && lower.includes('palas')) {
    return INDOOR_RAINY_DAY_LIBRARY['Brinchang'];
  }
  return INDOOR_RAINY_DAY_LIBRARY[township] || INDOOR_RAINY_DAY_LIBRARY['Brinchang'];
}

export function getDefaultOpeningHours(title: string): string {
  const t = title.toLowerCase();
  if (t.includes('mossy') || t.includes('gunung') || t.includes('irau') || t.includes('jasar') || t.includes('siku')) {
    return '07:00 AM – 04:00 PM (Best 07:00–10:30 AM)';
  }
  if (t.includes('pasar malam') || t.includes('night market')) {
    return '04:30 PM – 11:00 PM (Fri & Sat; Holidays)';
  }
  if (t.includes('boh') || t.includes('tea')) {
    return '08:30 AM – 04:30 PM (Sungai Palas Closed Mon)';
  }
  if (t.includes('lavender')) {
    return '09:00 AM – 06:00 PM Daily';
  }
  if (t.includes('time tunnel')) {
    return '09:00 AM – 06:00 PM Daily';
  }
  if (t.includes('steamboat') || t.includes('dinner')) {
    return '05:30 PM – 10:30 PM Daily';
  }
  if (t.includes('kea farm')) {
    return '08:00 AM – 06:00 PM Daily';
  }
  return '09:00 AM – 05:30 PM Daily';
}

export function isHighElevationCloudWindowSpot(title: string): boolean {
  const t = title.toLowerCase();
  return (
    t.includes('mossy forest') ||
    t.includes('gunung brinchang') ||
    t.includes('gunung irau') ||
    t.includes('gunung siku') ||
    t.includes('gunung jasar') ||
    t.includes('coral hill') ||
    t.includes('trail 1') ||
    t.includes('trail 10')
  );
}

export function isOutdoorSpot(title: string): boolean {
  const t = title.toLowerCase();
  if (
    t.includes('time tunnel') ||
    t.includes('indoor') ||
    t.includes('museum') ||
    t.includes('steamboat') ||
    t.includes("lord's cafe") ||
    t.includes('kopitiam') ||
    t.includes('restaurant') ||
    t.includes('hotel')
  ) {
    return false;
  }
  return true;
}

/**
 * Returns today's YYYY-MM-DD in Asia/Kuala_Lumpur.
 */
export function getTodayDateInKL(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(isoDate: string, offsetDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays, 4, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export interface KLWeekdayInfo {
  isoDate: string;
  weekdayLong: string;
  weekdayShort: string;
  isPasarMalamNight: boolean; // Friday (5) or Saturday (6)
  readableDate: string;
}

/**
 * Computes exact day of week in Asia/Kuala_Lumpur for Tapak Bazar MDCH Kea Farm Pasar Malam verification.
 */
export function getKLWeekdayInfo(isoDate: string): KLWeekdayInfo {
  const [y, m, d] = (isoDate || getTodayDateInKL()).split('-').map(Number);
  const noonUtc = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 4, 0, 0)); // 12:00 PM MYT

  const weekdayLong = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'long',
  }).format(noonUtc);

  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
  }).format(noonUtc);

  const readableDate = new Intl.DateTimeFormat('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: 'numeric',
    month: 'short',
  }).format(noonUtc);

  const lower = weekdayLong.toLowerCase();
  const isPasarMalamNight = lower === 'friday' || lower === 'saturday';

  return {
    isoDate,
    weekdayLong,
    weekdayShort,
    isPasarMalamNight,
    readableDate,
  };
}

export function parseTimeSlotToHour24(timeSlot?: string): number {
  if (!timeSlot) return 10;
  const raw = timeSlot.trim().toUpperCase();
  const match = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/);
  if (!match) return 10;
  let hour = Number(match[1]);
  const ampm = match[3];
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  return Number.isFinite(hour) ? hour : 10;
}

export function formatMinutesAsTimeSlot(totalMins: number): string {
  const clamped = Math.max(6 * 60, Math.min(22 * 60 + 30, totalMins));
  const h24 = Math.floor(clamped / 60);
  const m = Math.floor(clamped % 60);
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 > 12 ? h24 - 12 : h24 === 0 ? 12 : h24;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

export interface DisruptionAdvisoryItem {
  corridor: string;
  incidentTitle: string;
  severity: 'critical' | 'high' | 'moderate';
  delayEstimate: string;
  saferAlternativeRoute: string;
  saferAlternativeAttraction?: string;
  advisoryText: string;
}

export interface HazardContextInput {
  title: string;
  corridor: string;
  severity: string;
  delayMinutes?: number;
  alternativeRoute?: string;
  status?: string;
  location?: string;
}

export interface LiveTrafficInput {
  roadName?: string;
  route?: string;
  location?: string;
  status?: string;
  delayMinutes?: number;
  message?: string;
  alternativeRoute?: string;
}

function getSafeAlternativeRouteForBlob(blob: string, entryCorridor: CorridorGateway, exitCorridor: CorridorGateway): string {
  const b = blob.toLowerCase();
  if (b.includes('lojing') || b.includes('gua musang') || b.includes('84.15') || b.includes('blue valley')) {
    return 'Use FT102 Sungai Koyan – Ringlet (Central Spine Road) or FT185 Simpang Pulai – Pos Slim Pass.';
  }
  if (b.includes('tapah') || b.includes('ft59') || b.includes('ft 59') || b.includes('lata iskandar') || b.includes('batu ')) {
    if (entryCorridor === 'FT102_SUNGAI_KOYAN' || exitCorridor === 'FT102_SUNGAI_KOYAN') {
      return 'Switch to FT102 Sungai Koyan – Ringlet (wide modern dual-carriageway) or FT185 Simpang Pulai.';
    }
    return 'Switch to FT185 Simpang Pulai – Pos Slim Pass (wider multi-lane highway) or FT102 Sungai Koyan.';
  }
  if (b.includes('simpang pulai') || b.includes('ft185') || b.includes('ft 185') || b.includes('pos slim')) {
    return 'Detour via FT102 Sungai Koyan – Ringlet (CSR) or FT59 Tapah during daylight hours (before 4:00 PM).';
  }
  if (b.includes('koyan') || b.includes('ft102') || b.includes('ft 102') || b.includes('betau')) {
    return 'Use FT185 Simpang Pulai – Pos Slim Pass or FT59 Tapah – Ringlet.';
  }
  if (b.includes('kea farm') || b.includes('brinchang') || b.includes('golden hills')) {
    return 'Reach Kea Farm/Brinchang before 09:00 AM along FT59, or stage from Tanah Rata (no Sungai Palas estate shortcuts).';
  }
  if (b.includes('tanah rata') || b.includes('habu') || b.includes('ringlet')) {
    return 'Adjust arrival outside 12:00 PM–02:30 PM peak along FT59 and stage stops near Habu or Tringkap.';
  }
  return entryCorridor === 'FT59_TAPAH'
    ? 'Switch entry/exit to FT185 Simpang Pulai or FT102 Sungai Koyan.'
    : 'Build 25–40 mins buffer along FT59 Central Spine or shift stops earlier in the morning.';
}

function getSafeAlternativeAttractionForBlob(blob: string, mode: TravelerMode): string | undefined {
  const b = blob.toLowerCase();
  if (b.includes('kea farm') || b.includes('mossy') || b.includes('brinchang') || b.includes('tringkap') || b.includes('blue valley') || b.includes('lojing')) {
    if (mode === 'halal_friendly') {
      return 'Abang Strawberry Café (Kg. Taman Sedia), MARDI Agro Tech Park & BOH Tea Centre (Habu) in Tanah Rata/Habu.';
    }
    if (mode === 'family_kids') {
      return 'MARDI Agro Technology Park (Tanah Rata), Time Tunnel Museum (sheltered) & Cameron Valley Tea House 1 (Habu).';
    }
    return 'BOH Tea Centre (Habu), Cameron Valley Tea House 1 & 2 (Habu/Tanah Rata), or MARDI Agro Tech Park.';
  }
  if (b.includes('tanah rata') || b.includes('habu') || b.includes('ringlet')) {
    return 'Cameron Lavender Garden (Tringkap), Kuala Terla cafés & early-morning BOH Sungai Palas terrace.';
  }
  return undefined;
}

function estimateDelayLabel(sev: 'critical' | 'high' | 'moderate', explicitDelayMins?: number, statusText?: string): string {
  if (typeof explicitDelayMins === 'number' && explicitDelayMins >= 5) {
    const lo = Math.max(5, Math.round(explicitDelayMins));
    const hi = lo + (lo >= 30 ? 20 : 15);
    return `+${lo}–${hi} mins est. delay`;
  }
  const s = (statusText || '').toLowerCase();
  if (sev === 'critical' || s.includes('closed') || s.includes('ditutup')) {
    return '+45–90 mins (detour required)';
  }
  if (sev === 'high' || s.includes('heavy') || s.includes('single_lane') || s.includes('satu lorong')) {
    return '+25–45 mins est. delay';
  }
  return '+10–25 mins est. delay';
}

export function buildDisruptionAdvisories(params: {
  activeHazards?: HazardContextInput[];
  liveTrafficAlerts?: LiveTrafficInput[];
  entryCorridor: CorridorGateway;
  exitCorridor: CorridorGateway;
  travelerMode: TravelerMode;
}): DisruptionAdvisoryItem[] {
  const items: DisruptionAdvisoryItem[] = [];
  const seen = new Set<string>();

  for (const h of params.activeHazards || []) {
    if (!h?.title) continue;
    const rawSev = String(h.severity || 'moderate').toLowerCase();
    const severity: 'critical' | 'high' | 'moderate' =
      rawSev === 'critical' ? 'critical' : rawSev === 'high' ? 'high' : 'moderate';
    const blob = `${h.title} ${h.corridor || ''} ${h.location || ''} ${h.status || ''}`;
    const key = `${h.corridor}-${h.title}`.toLowerCase().slice(0, 72);
    if (seen.has(key)) continue;
    seen.add(key);

    const delayEstimate = estimateDelayLabel(severity, h.delayMinutes, h.status);
    const saferAlternativeRoute =
      h.alternativeRoute && h.alternativeRoute.length > 8
        ? h.alternativeRoute
        : getSafeAlternativeRouteForBlob(blob, params.entryCorridor, params.exitCorridor);
    const saferAlternativeAttraction = getSafeAlternativeAttractionForBlob(blob, params.travelerMode);

    items.push({
      corridor: h.corridor || 'Cameron Highlands Corridor',
      incidentTitle: h.title,
      severity,
      delayEstimate,
      saferAlternativeRoute,
      saferAlternativeAttraction,
      advisoryText: `${h.title} (${delayEstimate}). Route via: ${saferAlternativeRoute}${
        saferAlternativeAttraction ? ` Safer stop alternative: ${saferAlternativeAttraction}` : ''
      }`,
    });
  }

  for (const t of params.liveTrafficAlerts || []) {
    const st = String(t?.status || 'smooth').toLowerCase();
    const delayMins = Number(t?.delayMinutes || 0);
    if (st === 'smooth' && delayMins < 10) continue;

    const severity: 'critical' | 'high' | 'moderate' =
      st === 'closed' ? 'critical' : st === 'heavy' || st === 'congested' || delayMins >= 20 ? 'high' : 'moderate';
    const title = t.location || t.roadName || 'Highland Segment Congestion';
    const corridor = t.route || t.roadName || 'FT 59 Central Spine';
    const blob = `${title} ${corridor} ${t.message || ''}`;
    const key = `${corridor}-${title}`.toLowerCase().slice(0, 72);
    if (seen.has(key)) continue;
    seen.add(key);

    const delayEstimate = estimateDelayLabel(severity, delayMins, st);
    const saferAlternativeRoute =
      t.alternativeRoute && t.alternativeRoute.length > 8
        ? t.alternativeRoute
        : getSafeAlternativeRouteForBlob(blob, params.entryCorridor, params.exitCorridor);
    const saferAlternativeAttraction = getSafeAlternativeAttractionForBlob(blob, params.travelerMode);

    items.push({
      corridor,
      incidentTitle: `${title} (${st === 'closed' ? 'Closed' : st === 'heavy' || st === 'congested' ? 'Heavy Queue' : 'Slow Crawl'})`,
      severity,
      delayEstimate,
      saferAlternativeRoute,
      saferAlternativeAttraction,
      advisoryText: `${t.message || title} (${delayEstimate}). Recommended bypass: ${saferAlternativeRoute}${
        saferAlternativeAttraction ? ` Alternative stop: ${saferAlternativeAttraction}` : ''
      }`,
    });
  }

  return items.slice(0, 6);
}

export function buildCorridorSafetyAdvisory(
  entryCorridor: CorridorGateway,
  exitCorridor: CorridorGateway,
  departureTime: string,
  disruptionAdvisories: DisruptionAdvisoryItem[] = []
): string[] {
  const advisories: string[] = [];
  const depHour = parseTimeSlotToHour24(departureTime);
  const usesTapah = entryCorridor === 'FT59_TAPAH' || exitCorridor === 'FT59_TAPAH';
  const usesSimpangPulaiOrLojing =
    entryCorridor === 'FT185_SIMPANG_PULAI' ||
    exitCorridor === 'FT185_SIMPANG_PULAI' ||
    entryCorridor === 'FT185_LOJING_GUA_MUSANG' ||
    exitCorridor === 'FT185_LOJING_GUA_MUSANG';
  const usesSgKoyan =
    entryCorridor === 'FT102_SUNGAI_KOYAN' || exitCorridor === 'FT102_SUNGAI_KOYAN';

  for (const dis of disruptionAdvisories.slice(0, 3)) {
    advisories.push(
      `Road Disruption (${dis.corridor} • ${dis.delayEstimate}): ${dis.incidentTitle}. Alternative: ${dis.saferAlternativeRoute}`
    );
  }

  if (depHour >= 16) {
    if (usesTapah) {
      advisories.push(
        'Late-Afternoon FT59 (Tapah) Advisory: Departing after 4:00 PM puts your descent into dusk, dense mist, and 300+ unlit hairpins near Lata Iskandar. Shift to low gear for engine braking or start by 2:30 PM.'
      );
    }
    if (usesSimpangPulaiOrLojing) {
      advisories.push(
        'Late-Afternoon FT185 (Simpang Pulai / Lojing) Advisory: Heavy highland fog rolls in past Pos Slim & Blue Valley after 4:30 PM with slow agricultural lorries. Keep fog lights on and maintain a 3-second gap.'
      );
    }
  }

  if (usesSgKoyan) {
    advisories.push(
      'FT102 (Sungai Koyan – Pos Betau) Dead-Zone Notice: Expect long stretches with zero mobile data. Save Offline Trip Pack before leaving Ringlet.'
    );
  }

  return advisories;
}

/**
 * Post-processes & enforces all Cameron Highlands itinerary rules:
 * 1. Cloud-window (07:00–10:30) for Mossy Forest / Gunung Brinchang / Irau / Siku / Jasar
 * 2. Spine clustering (South->North or North->South based on entry corridor) without backtracking
 * 3. Friday/Saturday Pasar Malam check in Asia/Kuala_Lumpur (substituting Sun-Thu evenings)
 * 4. Rainy-day swap & opening hours hydration
 * 5. Active road incident / hazard delay buffering & stop-level advisories
 */
export function enforceHighlandDomainRules(
  days: DayItinerary[],
  options: {
    startDate: string;
    entryCorridor: CorridorGateway;
    exitCorridor: CorridorGateway;
    departureTime: string;
    travelerMode: TravelerMode;
    activeHazards?: HazardContextInput[];
    liveTrafficAlerts?: LiveTrafficInput[];
  }
): {
  days: DayItinerary[];
  safetyAdvisories: string[];
  disruptionAdvisories: DisruptionAdvisoryItem[];
} {
  const preferNorthToSouth =
    options.entryCorridor === 'FT185_SIMPANG_PULAI' ||
    options.entryCorridor === 'FT185_LOJING_GUA_MUSANG';

  const disruptionAdvisories = buildDisruptionAdvisories({
    activeHazards: options.activeHazards,
    liveTrafficAlerts: options.liveTrafficAlerts,
    entryCorridor: options.entryCorridor,
    exitCorridor: options.exitCorridor,
    travelerMode: options.travelerMode,
  });

  const normalizedDays: DayItinerary[] = days.map((day, dayIdx) => {
    const dayDate = day.date || addDaysToIsoDate(options.startDate, dayIdx);
    const weekday = getKLWeekdayInfo(dayDate);

    // 1. Apply Friday/Saturday Pasar Malam check & active road disruption notes
    let activities = (day.activities || []).map((act): ItineraryActivity => {
      const lowerTitle = (act.title || '').toLowerCase();
      const lowerTown = (act.township || '').toLowerCase();
      const isPasarMalam =
        lowerTitle.includes('pasar malam') ||
        lowerTitle.includes('night market') ||
        lowerTitle.includes('kea farm bazaar') ||
        lowerTitle.includes('tapak bazar mdch') ||
        lowerTitle.includes('golden hills bazaar');

      let updated = { ...act };

      if (isPasarMalam && !weekday.isPasarMalamNight) {
        const halalDining = options.travelerMode === 'halal_friendly';
        updated = {
          ...updated,
          title: halalDining
            ? 'Halal Highland Steamboat & Kopitiam Evening (Tanah Rata)'
            : 'Tanah Rata / Brinchang Steamboat Dinner & Evening Café Stroll',
          township: 'Tanah Rata',
          coordinates: TOWN_COORDS_LOOKUP['Tanah Rata'],
          timeSlot: '06:30 PM',
          openingHours: '05:30 PM – 10:30 PM Daily',
          isOutdoor: false,
          estimatedCost: 42,
          notes: `${weekday.weekdayLong} evening: Tapak Bazar MDCH Kea Farm Night Market operates Fri–Sat only (plus public/school holidays), so we substituted a warm highland steamboat & café evening.`,
          safetyAdvisory: `Substituted for ${weekday.weekdayShort} (Tapak Bazar MDCH Kea Farm Pasar Malam runs Fri & Sat evenings).`,
        };
      } else if (isPasarMalam && weekday.isPasarMalamNight) {
        updated.notes =
          updated.notes ||
          `${weekday.weekdayLong} night market open at Tapak Bazar MDCH Kea Farm! Park before 4:30 PM to skip FT59 gridlock.`;
        updated.openingHours = '04:30 PM – 11:00 PM (Fri & Sat / Public Holidays)';
      }

      const matchingDisruption = disruptionAdvisories.find((d) => {
        const hay = `${d.corridor} ${d.incidentTitle} ${d.advisoryText}`.toLowerCase();
        return (
          (lowerTown && hay.includes(lowerTown)) ||
          (lowerTitle.includes('kea farm') && hay.includes('kea farm')) ||
          (lowerTitle.includes('mossy') && (hay.includes('brinchang') || hay.includes('mossy')))
        );
      });

      if (matchingDisruption && !updated.safetyAdvisory) {
        updated.safetyAdvisory = `${matchingDisruption.delayEstimate}: ${matchingDisruption.incidentTitle}${
          matchingDisruption.saferAlternativeAttraction
            ? ` · Backup: ${matchingDisruption.saferAlternativeAttraction}`
            : ''
        }`;
      }

      const isTrail = isHighElevationCloudWindowSpot(updated.title);
      const isOut = updated.isOutdoor !== undefined ? updated.isOutdoor : isOutdoorSpot(updated.title);

      return {
        ...updated,
        isHighElevationTrail: updated.isHighElevationTrail ?? isTrail,
        isOutdoor: isOut,
        openingHours: updated.openingHours || getDefaultOpeningHours(updated.title),
        rainyDayAlternative:
          updated.rainyDayAlternative ||
          (isOut ? getRainyDayBackupForStop(updated.township, updated.title) : undefined),
      };
    });

    // 2. Partition into morning cloud-window spots, daytime spine spots, and evening dining/market
    const morningTrails = activities.filter((a) => a.isHighElevationTrail);
    const eveningStops = activities.filter((a) => {
      if (a.isHighElevationTrail) return false;
      const hr = parseTimeSlotToHour24(a.timeSlot);
      const t = a.title.toLowerCase();
      return (
        hr >= 17 ||
        t.includes('steamboat') ||
        t.includes('pasar malam') ||
        t.includes('night market') ||
        t.includes('dinner')
      );
    });
    const middleStops = activities.filter(
      (a) => !a.isHighElevationTrail && !eveningStops.includes(a)
    );

    // Zero-backtrack spine sorting for daytime stops
    middleStops.sort((a, b) => {
      const ordA = SPINE_TOWNSHIP_ORDER[a.township] || 5;
      const ordB = SPINE_TOWNSHIP_ORDER[b.township] || 5;
      return preferNorthToSouth ? ordB - ordA : ordA - ordB;
    });

    const sequenced = [...morningTrails, ...middleStops, ...eveningStops];

    // 3. Enforce realistic non-overlapping time slots honoring 07:00–10:30 morning window + disruption buffer
    const disruptionHopBufferMins =
      disruptionAdvisories.some((d) => d.severity === 'critical')
        ? 20
        : disruptionAdvisories.some((d) => d.severity === 'high')
          ? 12
          : disruptionAdvisories.length > 0
            ? 5
            : 0;

    let cursorMins = morningTrails.length > 0 ? 7 * 60 + 30 : 9 * 60;
    const retimed: ItineraryActivity[] = sequenced.map((act, idx) => {
      if (idx > 0) {
        const prev = sequenced[idx - 1];
        const distKm = calculateDistanceKm(prev.coordinates, act.coordinates);
        const hopMins = calculateTravelTimeMins(distKm) + disruptionHopBufferMins;
        const stayMins = prev.isHighElevationTrail ? 105 : 75;
        cursorMins += stayMins + hopMins;
      }

      if (act.isHighElevationTrail) {
        cursorMins = Math.min(cursorMins, 9 * 60 + 30);
      } else if (eveningStops.includes(act)) {
        cursorMins = Math.max(cursorMins, 18 * 60);
      } else {
        // Tea / farms / cafes start after morning cloud window (~10:30+)
        if (morningTrails.length > 0) {
          cursorMins = Math.max(cursorMins, 10 * 60 + 45);
        } else {
          cursorMins = Math.max(cursorMins, 9 * 60);
        }
      }

      return {
        ...act,
        timeSlot: formatMinutesAsTimeSlot(cursorMins),
      };
    });

    return {
      ...day,
      date: dayDate,
      dayOfWeek: weekday.weekdayLong,
      isPasarMalamDay: weekday.isPasarMalamNight,
      daySummaryNote: weekday.isPasarMalamNight
        ? `${weekday.weekdayShort} (${weekday.readableDate}) — Kea Farm Pasar Malam Night`
        : `${weekday.weekdayShort} (${weekday.readableDate}) — Curated Dining Evening (Pasar Malam Fri–Sat only)`,
      activities: retimed,
    };
  });

  const safetyAdvisories = buildCorridorSafetyAdvisory(
    options.entryCorridor,
    options.exitCorridor,
    options.departureTime,
    disruptionAdvisories
  );

  return { days: normalizedDays, safetyAdvisories, disruptionAdvisories };
}

/**
 * Open-Meteo Live Forecast for Cameron Highlands (100% free, no API key required).
 */
export interface CameronDayForecast {
  date: string;
  weatherCode: number;
  precipProbMax: number;
  tempMin: number;
  tempMax: number;
  summaryLabel: string;
  isRainLikely: boolean;
  hourlyRainByHour: Record<number, { precipProb: number; precipMm: number; isRain: boolean }>;
}

export async function fetchCameronOpenMeteoForecast(
  startDate: string,
  numDays = 4
): Promise<Record<string, CameronDayForecast>> {
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=4.4734&longitude=101.3787&hourly=precipitation_probability,precipitation,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FKuala_Lumpur&forecast_days=14';

  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`);
    const data = await resp.json();

    const dailyTimes: string[] = data?.daily?.time || [];
    const dailyCodes: number[] = data?.daily?.weather_code || [];
    const dailyProbMax: number[] = data?.daily?.precipitation_probability_max || [];
    const dailyTMax: number[] = data?.daily?.temperature_2m_max || [];
    const dailyTMin: number[] = data?.daily?.temperature_2m_min || [];

    const hourlyTimes: string[] = data?.hourly?.time || [];
    const hourlyProb: number[] = data?.hourly?.precipitation_probability || [];
    const hourlyPrecip: number[] = data?.hourly?.precipitation || [];
    const hourlyCode: number[] = data?.hourly?.weather_code || [];

    const result: Record<string, CameronDayForecast> = {};

    dailyTimes.forEach((dateStr, i) => {
      const code = Number(dailyCodes[i] ?? 2);
      const probMax = Number(dailyProbMax[i] ?? 30);
      const tMax = Math.round(Number(dailyTMax[i] ?? 23));
      const tMin = Math.round(Number(dailyTMin[i] ?? 15));

      const hourlyRainByHour: Record<
        number,
        { precipProb: number; precipMm: number; isRain: boolean }
      > = {};

      hourlyTimes.forEach((isoHour, hIdx) => {
        if (!isoHour.startsWith(dateStr)) return;
        const hr = Number(isoHour.slice(11, 13));
        const pProb = Number(hourlyProb[hIdx] ?? 0);
        const pMm = Number(hourlyPrecip[hIdx] ?? 0);
        const wCode = Number(hourlyCode[hIdx] ?? 0);
        const isRain = pProb >= 45 || pMm >= 0.6 || wCode >= 51;
        hourlyRainByHour[hr] = { precipProb: pProb, precipMm: pMm, isRain };
      });

      const isRainLikely = probMax >= 50 || code >= 51;
      const summaryLabel =
        code >= 95
          ? 'Thunderstorms Likely'
          : code >= 61 || probMax >= 65
          ? 'Afternoon Rain Expected'
          : probMax >= 45 || code >= 51
          ? 'Light Highland Drizzle / Mist'
          : 'Cool Highland Mist & Sun';

      result[dateStr] = {
        date: dateStr,
        weatherCode: code,
        precipProbMax: probMax,
        tempMin: tMin,
        tempMax: tMax,
        summaryLabel,
        isRainLikely,
        hourlyRainByHour,
      };
    });

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          OPEN_METEO_CACHE_LS_KEY,
          JSON.stringify({ savedAt: Date.now(), startDate, numDays, forecast: result })
        );
      } catch {
        // ignore storage quota
      }
    }

    return result;
  } catch {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(OPEN_METEO_CACHE_LS_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.forecast) return parsed.forecast;
        }
      } catch {
        // ignore parse error
      }
    }
    return {};
  }
}

export interface CorridorHazardMatch {
  id: string;
  title: string;
  corridor: string;
  location: string;
  severity: 'critical' | 'high' | 'moderate';
  status: string;
  alternativeRoute?: string;
  delayMinutes?: number;
}

const CORRIDOR_MATCH_KEYWORDS: Record<CorridorGateway, string[]> = {
  FT59_TAPAH: ['ft59', 'ft059', 'tapah', 'lata iskandar', 'ringlet', 'habu', 'tanah rata', 'brinchang', 'kea farm'],
  FT185_SIMPANG_PULAI: ['ft185', 'simpang pulai', 'pos slim', 'pos selim', 'blue valley', 'kampung raja', 'kg raja'],
  FT185_LOJING_GUA_MUSANG: ['ft185', 'lojing', 'gua musang', 'pos blau', 'albarakah', 'seksyen 84'],
  FT102_SUNGAI_KOYAN: ['ft102', 'sungai koyan', 'sg koyan', 'sg. koyan', 'pos betau', 'betau', 'ringlet'],
};

export function findActiveCorridorHazards(
  camgoHazards: CamgoHazard[],
  feedHazards: HazardAlert[],
  entryCorridor: CorridorGateway,
  exitCorridor: CorridorGateway,
  trafficAlerts: TrafficAlert[] = []
): CorridorHazardMatch[] {
  const activeKeywords = new Set<string>([
    ...CORRIDOR_MATCH_KEYWORDS[entryCorridor],
    ...CORRIDOR_MATCH_KEYWORDS[exitCorridor],
    'tanah rata',
    'brinchang',
    'kea farm',
    'tringkap',
  ]);

  const seen = new Set<string>();
  const matches: CorridorHazardMatch[] = [];

  const isIgnoredBaselineOrCleared = (status?: string, title?: string, ref?: string) => {
    const s = `${status || ''} ${title || ''} ${ref || ''}`.toLowerCase();
    return (
      s.includes('cleared') ||
      s.includes('selesai') ||
      s.includes('resolved') ||
      s.includes('24/7 active patrol') ||
      s.includes('24/7 monitoring') ||
      s.includes('ch-monitor-')
    );
  };

  for (const h of camgoHazards) {
    if (!h || h.status === 'cleared' || h.active === false) continue;
    if (isIgnoredBaselineOrCleared(h.status, h.title)) continue;
    const sev = h.severity === 'critical' ? 'critical' : h.severity === 'high' ? 'high' : 'moderate';
    if (h.severity === 'low' || h.severity === 'advisory') continue;
    const blob = `${h.title || ''} ${h.corridor || ''} ${h.landmark || ''} ${h.location || ''}`.toLowerCase();
    const hits = Array.from(activeKeywords).some((kw) => blob.includes(kw));
    if (!hits) continue;
    const key = (h.titleEn || h.title || h.id).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({
      id: h.id,
      title: h.titleEn || h.title,
      corridor: h.corridor || h.location || 'Highland Corridor',
      location: h.landmark || h.location || 'Cameron Highlands',
      severity: sev,
      status: h.passableStatus || 'Active Incident',
      alternativeRoute: h.alternativeRoute,
    });
  }

  for (const a of feedHazards) {
    if (!a) continue;
    if (isIgnoredBaselineOrCleared(a.status, a.title, a.referenceNo)) continue;
    if (a.severity === 'low') continue;
    const sev = a.severity === 'critical' ? 'critical' : a.severity === 'high' ? 'high' : 'moderate';
    const blob = `${a.title || ''} ${a.roadRoute || ''} ${a.location || ''} ${a.referenceNo || ''}`.toLowerCase();
    const hits = Array.from(activeKeywords).some((kw) => blob.includes(kw));
    if (!hits) continue;
    const key = (a.title || a.id).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push({
      id: a.id,
      title: a.title,
      corridor: a.roadRoute || 'Highland Corridor',
      location: a.location || 'Cameron Highlands',
      severity: sev,
      status: a.status || 'Active Incident',
      alternativeRoute: a.actionTaken,
    });
  }

  for (const t of trafficAlerts) {
    if (!t) continue;
    const st = String(t.status || 'smooth').toLowerCase();
    const delayMins = Number(t.delayMinutes || 0);
    if (st === 'smooth' && delayMins < 10) continue;
    const blob = `${t.roadName || ''} ${t.route || ''} ${t.location || ''} ${t.message || ''}`.toLowerCase();
    const hits = Array.from(activeKeywords).some((kw) => blob.includes(kw));
    if (!hits) continue;

    const sev: 'critical' | 'high' | 'moderate' =
      st === 'closed' ? 'critical' : st === 'heavy' || st === 'congested' || delayMins >= 20 ? 'high' : 'moderate';
    const title = t.location || t.roadName || 'Highland Traffic Disruption';
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    matches.push({
      id: t.id,
      title: `${title}${t.message ? ` — ${t.message.slice(0, 90)}` : ''}`,
      corridor: t.route || t.roadName || 'FT59 Central Spine',
      location: t.location || 'Cameron Highlands',
      severity: sev,
      status: st,
      alternativeRoute: t.alternativeRoute,
      delayMinutes: delayMins,
    });
  }

  return matches;
}

/**
 * IndexedDB + localStorage Offline Trip Pack persistence (zero-signal resilient).
 */
export interface OfflineTripPack {
  id: string;
  savedAt: string;
  plan: ItineraryPlan;
  emergencyContacts: typeof CAMERON_EMERGENCY_CONTACTS;
}

const IDB_NAME = 'camgo_offline_db';
const IDB_STORE = 'trip_packs';

function openOfflineIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineTripPack(plan: ItineraryPlan): Promise<OfflineTripPack> {
  const savedAt = new Date().toISOString();
  const pack: OfflineTripPack = {
    id: plan.id || `pack-${Date.now()}`,
    savedAt,
    plan: { ...plan, offlineSavedAt: savedAt },
    emergencyContacts: CAMERON_EMERGENCY_CONTACTS,
  };

  if (typeof window !== 'undefined') {
    try {
      const existingRaw = localStorage.getItem(OFFLINE_TRIP_PACKS_LS_KEY);
      const existing: OfflineTripPack[] = existingRaw ? JSON.parse(existingRaw) : [];
      const merged = [pack, ...existing.filter((p) => p.id !== pack.id)].slice(0, 6);
      localStorage.setItem(OFFLINE_TRIP_PACKS_LS_KEY, JSON.stringify(merged));
    } catch {
      // ignore localStorage errors
    }

    const db = await openOfflineIdb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(pack);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }

  return pack;
}

export async function loadOfflineTripPacks(): Promise<OfflineTripPack[]> {
  let lsPacks: OfflineTripPack[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(OFFLINE_TRIP_PACKS_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) lsPacks = parsed;
      }
    } catch {
      lsPacks = [];
    }

    const db = await openOfflineIdb();
    if (db) {
      const idbPacks = await new Promise<OfflineTripPack[]>((resolve) => {
        try {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });

      const byId = new Map<string, OfflineTripPack>();
      [...idbPacks, ...lsPacks].forEach((p) => {
        if (p?.id && !byId.has(p.id)) byId.set(p.id, p);
      });
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
      );
    }
  }
  return lsPacks;
}

export function formatItineraryForWhatsApp(plan: ItineraryPlan): string {
  const lines: string[] = [];
  lines.push(`*${plan.title || 'CamGo Cameron Highlands Itinerary'}*`);
  if (plan.startDate) {
    lines.push(`Dates: ${plan.startDate} (${plan.days.length} Day${plan.days.length > 1 ? 's' : ''})`);
  }
  if (plan.entryCorridor || plan.exitCorridor) {
    lines.push(
      `Route: ${plan.entryCorridor || 'Highlands'} -> ${plan.exitCorridor || 'Highlands'}`
    );
  }
  if (plan.travelerMode) {
    const modeObj = TRAVELER_MODE_OPTIONS.find((m) => m.id === plan.travelerMode);
    if (modeObj) lines.push(`Mode: ${modeObj.label}`);
  }
  lines.push('');

  for (const day of plan.days) {
    const dayHeader = day.daySummaryNote
      ? `*Day ${day.dayNumber} — ${day.daySummaryNote}*`
      : `*Day ${day.dayNumber}: ${day.title}*`;
    lines.push(dayHeader);
    if (!day.activities || day.activities.length === 0) {
      lines.push('  (No stops planned)');
    } else {
      day.activities.forEach((act, idx) => {
        const hours = act.openingHours ? ` | Hours: ${act.openingHours}` : '';
        const cost = act.estimatedCost ? ` | Est RM${act.estimatedCost}` : '';
        lines.push(`${idx + 1}. ${act.timeSlot || '09:00 AM'} — ${act.title} (${act.township})${hours}${cost}`);
        if (act.rainyDayAlternative) {
          lines.push(`   Rain Backup: ${act.rainyDayAlternative.title} (${act.rainyDayAlternative.township})`);
        }
      });
    }
    lines.push('');
  }

  if (plan.disruptionAdvisories && plan.disruptionAdvisories.length > 0) {
    lines.push('*Road Disruption & Alternative Route Advisories:*');
    plan.disruptionAdvisories.forEach((dis) => {
      lines.push(`- [${dis.severity.toUpperCase()}] ${dis.corridor} (${dis.delayEstimate}): ${dis.incidentTitle}`);
      lines.push(`  Alternative Route: ${dis.saferAlternativeRoute}`);
      if (dis.saferAlternativeAttraction) {
        lines.push(`  Safer Stop Option: ${dis.saferAlternativeAttraction}`);
      }
    });
    lines.push('');
  }

  if (plan.safetyAdvisories && plan.safetyAdvisories.length > 0) {
    lines.push('*Corridor Safety Advisories:*');
    plan.safetyAdvisories.forEach((adv) => lines.push(`- ${adv}`));
    lines.push('');
  }

  lines.push('*Emergency Contacts (Save Offline):*');
  CAMERON_EMERGENCY_CONTACTS.slice(0, 4).forEach((c) => {
    lines.push(`- ${c.label}: ${c.phone}`);
  });
  lines.push('');
  lines.push('Planned on CamGo (camgo.my)');

  return lines.join('\n');
}

/**
 * Deterministic instant fallback itinerary builder (used offline or if AI quota fails).
 */
export function buildDeterministicSmartItinerary(params: {
  startDate: string;
  numDays: number;
  entryCorridor: CorridorGateway;
  exitCorridor: CorridorGateway;
  departureTime: string;
  travelerMode: TravelerMode;
  activeHazards?: HazardContextInput[];
  liveTrafficAlerts?: LiveTrafficInput[];
  places: Place[];
}): ItineraryPlan {
  const numDays = Math.max(1, Math.min(4, params.numDays || 2));
  const mode = params.travelerMode || 'with_car';

  const makeStop = (
    title: string,
    township: Township,
    timeSlot: string,
    estimatedCost: number,
    notes: string,
    opts?: {
      isHighElevationTrail?: boolean;
      isOutdoor?: boolean;
      isHalalFriendly?: boolean;
      kidFriendly?: boolean;
    }
  ): ItineraryActivity => {
    const matchedPlace = params.places.find(
      (p) => p.name.toLowerCase().includes(title.toLowerCase().split(' ')[0]) && p.township === township
    );
    const coords = matchedPlace?.coordinates || TOWN_COORDS_LOOKUP[township] || TOWN_COORDS_LOOKUP['Tanah Rata'];
    return {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      placeId: matchedPlace?.id,
      title,
      township,
      timeSlot,
      coordinates: coords,
      elevation: matchedPlace?.elevation || '1,480 m',
      imageUrl: matchedPlace?.imageUrl,
      estimatedCost,
      notes,
      openingHours: getDefaultOpeningHours(title),
      isOutdoor: opts?.isOutdoor ?? isOutdoorSpot(title),
      isHighElevationTrail: opts?.isHighElevationTrail ?? isHighElevationCloudWindowSpot(title),
      isHalalFriendly: opts?.isHalalFriendly,
      kidFriendly: opts?.kidFriendly,
      rainyDayAlternative: getRainyDayBackupForStop(township, title),
    };
  };

  const dayTemplates: ItineraryActivity[][] = [];

  if (mode === 'no_car_walkable') {
    dayTemplates.push([
      makeStop('Tanah Rata Heritage Trail 4 & Parit Falls Walk', 'Tanah Rata', '08:00 AM', 0, 'Easy morning walk directly from Tanah Rata center before fog arrives.', { isHighElevationTrail: true, isOutdoor: true }),
      makeStop('MARDI Cameron Highlands Agro Technology Park', 'Tanah Rata', '10:45 AM', 10, 'Walkable English gardens & flower greenhouses right in Tanah Rata.', { isOutdoor: true }),
      makeStop("The Lord's Cafe & Kopitiam Lunch (Tanah Rata)", 'Tanah Rata', '01:00 PM', 25, 'Historic upstairs café on Jalan Besar Tanah Rata.', { isOutdoor: false }),
      makeStop('Cameron Highlands Tea & Scone Afternoon (Tanah Rata)', 'Tanah Rata', '03:00 PM', 28, 'Zero-drive afternoon chill within Tanah Rata.', { isOutdoor: false }),
      makeStop('Tanah Rata Halal Steamboat & Grill Dinner', 'Tanah Rata', '06:30 PM', 42, 'Warm highland steamboat steps from town hotels.', { isOutdoor: false, isHalalFriendly: true }),
    ]);
    dayTemplates.push([
      makeStop('Gunung Jasar Morning Hike (Trail 10 from Tanah Rata)', 'Tanah Rata', '07:30 AM', 0, 'Early 07:30–10:00 AM cloud-window ridge view overlooking Tanah Rata.', { isHighElevationTrail: true, isOutdoor: true }),
      makeStop('Abang Strawberry & Nasi Lemak Sambal Strawberi', 'Tanah Rata', '10:45 AM', 24, 'Short 5-min Grab ride to Kampung Taman Sedia (100% Muslim-friendly).', { isOutdoor: true, isHalalFriendly: true }),
      makeStop('Time Tunnel Museum & Brinchang Square (Short Grab Hop)', 'Brinchang', '02:00 PM', 10, 'Easy Grab drop-off avoiding parking queues.', { isOutdoor: false }),
      makeStop('Tapak Bazar MDCH Kea Farm (Pasar Malam)', 'Kea Farm', '06:00 PM', 35, 'Fri–Sat night bazaar at Kea Farm (auto-swapped Sun–Thu).', { isOutdoor: true }),
    ]);
  } else if (mode === 'hiker') {
    dayTemplates.push([
      makeStop('Mossy Forest Boardwalk & Gunung Brinchang Summit', 'Brinchang', '07:15 AM', 30, 'Depart 07:00 AM sharp for clear cloud-window sunrise vistas before fog closes in.', { isHighElevationTrail: true, isOutdoor: true }),
      makeStop('BOH Tea Centre Sungai Palas Viewpoint & Café', 'Kea Farm', '10:45 AM', 22, 'Descend direct from Mossy turn-off for post-hike tea & scones.', { isOutdoor: false }),
      makeStop('Kea Farm Strawberry & Honey Market Stop', 'Kea Farm', '01:30 PM', 25, 'Quick afternoon agro pickup along FT59.', { isOutdoor: true }),
      makeStop('Tapak Bazar MDCH Kea Farm (Pasar Malam)', 'Kea Farm', '06:00 PM', 35, 'Hearty skewers & warm snacks (or Tanah Rata steamboat Sun–Thu).', { isOutdoor: true }),
    ]);
    dayTemplates.push([
      makeStop('Gunung Irau Cloud Forest Summit Trailhead', 'Brinchang', '07:00 AM', 35, 'Must start 07:00–07:30 AM (Forestry permit required) before afternoon mist & rain.', { isHighElevationTrail: true, isOutdoor: true }),
      makeStop('Coral Hills / Gunung Siku Ridge Check-in', 'Kampung Raja', '11:30 AM', 10, 'Northern trailhead breather along FT185.', { isOutdoor: true }),
      makeStop('Cameron Valley Tea House 1 (Habu / Tanah Rata)', 'Habu', '02:30 PM', 22, 'Relaxed hot tea & valley overlook on southern descent.', { isOutdoor: false }),
      makeStop('Tanah Rata Hot Steamboat Recovery Dinner', 'Tanah Rata', '06:30 PM', 45, 'Hot broth & highland greens.', { isOutdoor: false }),
    ]);
  } else if (mode === 'family_kids') {
    dayTemplates.push([
      makeStop('Sheep Sanctuary & Kea Farm Morning Visit', 'Kea Farm', '08:30 AM', 15, 'Arrive before 9:30 AM to beat Kea Farm parking jams; kids love feeding the sheep.', { isOutdoor: true, kidFriendly: true }),
      makeStop('Cameron Flora Park / Butterfly & Flower Terraces', 'Kea Farm', '10:45 AM', 50, 'Colorful blooms and kid-friendly photo decks.', { isOutdoor: true, kidFriendly: true }),
      makeStop('BOH Tea Centre Sungai Palas Terrace Lunch', 'Kea Farm', '01:00 PM', 30, 'Sheltered café overlooking tea slopes.', { isOutdoor: false, kidFriendly: true }),
      makeStop('Big Red Strawberry Farm & Cafeteria', 'Brinchang', '03:15 PM', 28, 'Covered walkways, strawberry picking & ice cream.', { isOutdoor: true, kidFriendly: true }),
      makeStop('Tapak Bazar MDCH Kea Farm (Pasar Malam)', 'Kea Farm', '06:00 PM', 40, 'Fri–Sat night snacks & corn-in-cup (Mon–Thu swapped to warm family steamboat).', { isOutdoor: true, kidFriendly: true }),
    ]);
    dayTemplates.push([
      makeStop('Cameron Lavender Garden', 'Tringkap', '09:00 AM', 20, 'Clean paths, flowers, mini train & lavender ice cream.', { isOutdoor: true, kidFriendly: true }),
      makeStop('Time Tunnel Museum (Brinchang)', 'Brinchang', '11:30 AM', 8, 'Air-conditioned/sheltered heritage collectibles kids enjoy exploring.', { isOutdoor: false, kidFriendly: true }),
      makeStop('Cameron Valley Tea House 2', 'Tanah Rata', '02:30 PM', 25, 'Direct highway parking & easy buggy ride to tea terraces.', { isOutdoor: false, kidFriendly: true }),
    ]);
  } else if (mode === 'halal_friendly') {
    dayTemplates.push([
      makeStop('Mossy Forest Morning Mist & Gunung Brinchang Lookout', 'Brinchang', '07:30 AM', 30, 'Early 07:30–10:00 AM cloud window; Surau nearby in Brinchang/Kea Farm.', { isHighElevationTrail: true, isOutdoor: true, isHalalFriendly: true }),
      makeStop('BOH Sungai Palas Tea Café & Terrace', 'Kea Farm', '10:45 AM', 24, 'Muslim-friendly tea & pastry stop.', { isOutdoor: false, isHalalFriendly: true }),
      makeStop('Abang Strawberry Café & Kampung Taman Sedia Surau', 'Tanah Rata', '01:15 PM', 28, '100% Muslim-owned Nasi Lemak Sambal Strawberi, scones & Zuhr prayer stop.', { isOutdoor: false, isHalalFriendly: true }),
      makeStop('Cameron Highlands Agro Market / Kea Farm', 'Kea Farm', '03:15 PM', 25, 'Fresh highland strawberries & halal snacks.', { isOutdoor: true, isHalalFriendly: true }),
      makeStop('Tapak Bazar MDCH Kea Farm Halal Street Food', 'Kea Farm', '06:00 PM', 35, 'Fri–Sat halal stalls at Kea Farm (auto-replaced Sun–Thu with Tanah Rata Halal Steamboat).', { isOutdoor: true, isHalalFriendly: true }),
    ]);
    dayTemplates.push([
      makeStop('Cameron Valley Tea House 1 (Halal-Certified Café)', 'Habu', '09:00 AM', 25, 'Scenic halal breakfast tea overlooking southern terraces.', { isOutdoor: false, isHalalFriendly: true }),
      makeStop('MARDI Agro Technology Park & Masjid Abu Bakar Stop', 'Tanah Rata', '11:15 AM', 10, 'Gardens + easy prayer access at Tanah Rata main mosque.', { isOutdoor: true, isHalalFriendly: true }),
      makeStop('KHM Strawberries & Jam (Kg. Taman Sedia)', 'Tanah Rata', '02:30 PM', 26, 'Muslim-owned scones, strawberry jam & sheltered seating.', { isOutdoor: false, isHalalFriendly: true }),
    ]);
  } else {
    // with_car balanced scenic loop
    dayTemplates.push([
      makeStop('Mossy Forest & Gunung Brinchang Peak', 'Brinchang', '07:30 AM', 30, 'Scheduled in 07:00–10:30 AM cloud window before afternoon mist obscures the canopy.', { isHighElevationTrail: true, isOutdoor: true }),
      makeStop('BOH Tea Centre Sungai Palas', 'Kea Farm', '10:45 AM', 25, 'Same northern loop road — zero backtracking.', { isOutdoor: false }),
      makeStop('Kea Farm Market & Sheep Sanctuary', 'Kea Farm', '01:00 PM', 25, 'Clustered together in Kea Farm zone.', { isOutdoor: true }),
      makeStop('Time Tunnel / Cactus & Strawberry Farm (Brinchang)', 'Brinchang', '03:00 PM', 20, 'Heading south along FT59 spine.', { isOutdoor: false }),
      makeStop('Tapak Bazar MDCH Kea Farm (Pasar Malam)', 'Kea Farm', '06:00 PM', 38, 'Fri–Sat open at Kea Farm; auto-substitutes Sun–Thu to Tanah Rata steamboat.', { isOutdoor: true }),
    ]);
    dayTemplates.push([
      makeStop('Cameron Lavender Garden', 'Tringkap', '09:00 AM', 20, 'Northern flower gardens when parking is still effortless.', { isOutdoor: true }),
      makeStop('MARDI Agro Technology Park', 'Tanah Rata', '11:30 AM', 10, 'Mid-spine stop in Tanah Rata.', { isOutdoor: true }),
      makeStop('Cameron Valley Tea House 1 (Habu)', 'Habu', '02:30 PM', 24, 'Positioned on southern exit route towards Ringlet / FT59 / FT102.', { isOutdoor: false }),
    ]);
  }

  // Extra days 3–4 reuse curated highland stops without duplicating Day 1-2 headlines
  dayTemplates.push([
    makeStop('Gunung Jasar Scenic Ridge Trail', 'Tanah Rata', '07:30 AM', 0, 'Early morning trail window above Tanah Rata.', { isHighElevationTrail: true, isOutdoor: true }),
    makeStop('Cameron Centrum Glasshouse Brunch', 'Brinchang', '10:45 AM', 35, 'Sheltered European-style town square.', { isOutdoor: false }),
    makeStop('Ringlet Lake & Valley Flower Nurseries', 'Ringlet', '02:15 PM', 15, 'Smooth exit staging towards FT59 or FT102.', { isOutdoor: true }),
  ]);
  dayTemplates.push([
    makeStop('Sunrise Tea Valley Overlook (Habu / Tanah Rata)', 'Habu', '08:00 AM', 20, 'Calm morning mist over lower tea slopes.', { isOutdoor: true }),
    makeStop('KHM Strawberries & Scones Stop', 'Tanah Rata', '10:30 AM', 25, 'Warm pastry & jam pickup before highland departure.', { isOutdoor: false }),
    makeStop('Sungai Koyan / Ringlet Fresh Produce Stall', 'Ringlet', '01:30 PM', 20, 'Final highland corn & greens stop before highway descent.', { isOutdoor: true }),
  ]);

  const rawDays: DayItinerary[] = Array.from({ length: numDays }, (_, i) => {
    const acts = dayTemplates[i % dayTemplates.length].map((a) => ({
      ...a,
      id: `act-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
    }));
    return {
      dayNumber: i + 1,
      title: `Day ${i + 1}: Highland Route`,
      date: addDaysToIsoDate(params.startDate, i),
      activities: acts,
    };
  });

  const enforced = enforceHighlandDomainRules(rawDays, {
    startDate: params.startDate,
    entryCorridor: params.entryCorridor,
    exitCorridor: params.exitCorridor,
    departureTime: params.departureTime,
    travelerMode: mode,
    activeHazards: params.activeHazards,
    liveTrafficAlerts: params.liveTrafficAlerts,
  });

  return {
    id: `itinerary-smart-${Date.now()}`,
    title: `CamGo Smart Highland Plan (${TRAVELER_MODE_OPTIONS.find((m) => m.id === mode)?.label || 'Custom'})`,
    days: enforced.days,
    updatedAt: new Date().toISOString(),
    budget: 250 * numDays,
    currency: 'MYR',
    startDate: params.startDate,
    numDays,
    travelerMode: mode,
    entryCorridor: params.entryCorridor,
    exitCorridor: params.exitCorridor,
    departureTime: params.departureTime,
    safetyAdvisories: enforced.safetyAdvisories,
    disruptionAdvisories: enforced.disruptionAdvisories,
  };
}
