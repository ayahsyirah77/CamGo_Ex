import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences, extractHttpStatus } from './_aiRouter.js';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  safePublicError,
} from './_security.js';

export interface ParsedRssHazardItem {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  source: string;
  lang: 'ms' | 'en';
}

export type NormalizedCorridor = 'FT59' | 'FT185' | 'FT102' | 'LOCAL';
export type DetailedCorridor =
  | 'FT185_SIMPANG_PULAI'
  | 'FT185_GUA_MUSANG_LOJING'
  | 'FT59_TAPAH'
  | 'FT102_SUNGAI_KOYAN'
  | 'LOCAL';

export type NormalizedHazardType =
  | 'accident'
  | 'fallen_tree'
  | 'landslide'
  | 'flash_flood'
  | 'road_closure'
  | 'traffic_delay';

export type CorridorLaneState =
  | 'closed'
  | 'diversion'
  | 'single_lane'
  | 'caution'
  | 'monitored'
  | 'cleared';

export type FirestoreSafeHazardType =
  | 'accident'
  | 'fallen_tree'
  | 'landslide'
  | 'flood'
  | 'road_closure'
  | 'sudden_congestion'
  | 'weather'
  | 'roadblock';

export interface UnifiedHazardRecord {
  id: string;
  routeCode: 'FT185' | 'FT59' | 'FT102' | 'LOCAL';
  corridor: NormalizedCorridor;
  corridorDetail: DetailedCorridor;
  locationLabel: string;
  hazardType: NormalizedHazardType;
  type: FirestoreSafeHazardType;
  corridorStatus: CorridorLaneState;
  laneState: CorridorLaneState;
  severity: 'high' | 'medium' | 'low';
  status: 'active';
  title: string;
  titleEn: string;
  titleBm: string;
  titleMs: string;
  summary: string;
  summaryEn: string;
  summaryBm: string;
  summaryMs: string;
  landmark: string;
  laneStatus: string;
  passableStatus: string;
  alternativeRoute: string;
  lat: number;
  lng: number;
  source: string;
  sourceName: string;
  sourceUrl: string;
  reportedAt: string;
  expiresAt: number;
  verified: boolean;
  extractionMethod: 'web_search_grounding' | 'google_news_rss_fallback';
}

const LOOKBACK_WINDOW_MS = 72 * 60 * 60 * 1000; // Strict 72-hour lookback
const HAZARD_TTL_MS = 24 * 60 * 60 * 1000; // 24-hour active TTL unless continuous

const HAZARD_SEARCH_PROMPT = `Search live official bulletins (PDRM IPD Cameron Highlands, JKR, Bomba, APM, NADMA), Malaysian news portals (Bernama, Harian Metro, Sinar Harian, Kosmo, Berita Harian, The Star, Astro Awani, Utusan, NST), and public traffic/social reports in the LAST 72 HOURS ONLY for ANY road accident or hazard WITHIN Cameron Highlands AND across ALL 5 Gateway Routes within 90 km to Cameron Highlands. Priority #1: road accidents / collisions / overturned vehicles / crashes ("kemalangan", "nahas", "terbabas", "terbalik", "bertembung", "pelanggaran", "accident", "crash"), plus landslides, flash floods, mudflows, fallen trees, sinkholes, rockfalls, road closures, diversions, and single-lane openings.

Run grounded searches covering ALL FIVE hyper-local query scopes:
1. INSIDE Cameron Highlands Interior (Tanah Rata â€“ Brinchang â€“ Kea Farm â€“ Tringkap â€“ Kuala Terla â€“ Kampung Raja â€“ Ringlet â€“ Habu â€“ Bertam Valley â€“ Golden Hills):
   ("Tanah Rata" OR "Brinchang" OR "Kea Farm" OR "Tringkap" OR "Kuala Terla" OR "Kampung Raja" OR "Ringlet" OR "Habu" OR "Bertam Valley" OR "Golden Hills" OR "Cameron Highlands") ("kemalangan" OR "nahas" OR "accident" OR "crash" OR "terbabas" OR "terbalik" OR "tanah runtuh" OR "pokok tumbang" OR "banjir kilat" OR "jalan ditutup" OR "sesak teruk")
2. FT59 Tapah Gateway within 90 km (Tapah â€“ Kuala Woh â€“ Lata Iskandar â€“ Batu 14 to Batu 26 â€“ Ringlet â€“ Habu):
   ("Jalan Tapah Cameron Highlands" OR "Tapah Cameron" OR "Lata Iskandar" OR "Kuala Woh" OR "Batu 14" OR "Batu 18" OR "Batu 22" OR "Batu 26" OR "Ringlet") ("kemalangan" OR "nahas" OR "accident" OR "crash" OR "terbabas" OR "pokok tumbang" OR "tanah runtuh" OR "banjir" OR "jalan mendap" OR "jalan ditutup" OR "satu lorong" OR "selamat untuk dilalui" OR "fallen tree" OR "landslide" OR "flash flood")
3. FT185 Simpang Pulai & Lojing / Gua Musang Gateways within 90 km (Simpang Pulai â€“ Pos Slim â€“ Seksyen 27/42/43/44 â€“ Blue Valley â€“ Kampung Raja â€“ Lojing â€“ Gua Musang):
   ("Jalan Simpang Pulai Cameron Highlands" OR "Simpang Pulai Cameron" OR "Pos Slim" OR "Blue Valley" OR "Kampung Raja" OR "Lojing Gua Musang" OR "Seksyen 84.15" OR "Seksyen 42" OR "FT185") ("kemalangan" OR "nahas" OR "accident" OR "crash" OR "tanah runtuh" OR "banjir" OR "pokok tumbang" OR "laluan lencongan" OR "satu lorong dibuka" OR "pemantauan cerun" OR "selamat untuk dilalui" OR "landslide" OR "diversion" OR "flash flood")
4. FT102 Sungai Koyan Gateway within 90 km (Sungai Koyan â€“ Pos Betau â€“ Bertam Valley â€“ Ringlet):
   ("Sungai Koyan" OR "Pos Betau" OR "Bertam Valley" OR "FT102") Cameron Highlands ("kemalangan" OR "nahas" OR "accident" OR "banjir kilat" OR "tanah runtuh" OR "pokok tumbang" OR "flood" OR "landslide")
5. Multi-Medium Agency & Community Channels:
   ("PDRM Cameron Highlands" OR "IPD Cameron Highlands" OR "JKR Cameron Highlands" OR "JKR Batang Padang" OR "JKR Kinta" OR "JKR Kelantan" OR "Bomba Cameron Highlands" OR "Bomba Tapah" OR "Bomba Simpang Pulai" OR "IPD Tapah" OR "APM Cameron Highlands" OR "Info Trafik Cameron Highlands") (kemalangan OR nahas OR terbabas OR tanah runtuh OR banjir OR pokok tumbang OR jalan ditutup OR terkini)

Strict Verification, Passability & Freshness Rules:
- ONLY include incidents or official updates within the LAST 72 HOURS relative to today (${new Date().toISOString().slice(0, 10)}). EXCLUDE debunked viral clips or stale unverified rumours.
- Accurately classify "hazardType":
  * "accident": Vehicle collisions, overturned lorries, motorcycle crashes, cars skidding off road, or roadside Bomba/PDRM rescue responses ("kemalangan", "nahas", "terbabas", "terbalik", "bertembung", "berlanggar", "accident", "crash")
  * "landslide": Landslides, rockfalls, mudslides, slope failure, sinkholes/road subsidence ("tanah runtuh", "batu jatuh", "jalan mendap", "gelongsor")
  * "flash_flood": Flash floods, flooded roadways, overflowing water runoff ("banjir", "banjir kilat", "air bertakung")
  * "fallen_tree": Fallen trees or blocked branches ("pokok tumbang", "dahan patah")
  * "road_closure": Planned or emergency closures/diversions
  * "traffic_delay": Severe delays or JKR slope/monsoon advisories without obstruction
- Accurately distinguish corridor passability in "corridorStatus":
  * "closed": Full closure to all vehicles ("ditutup sepenuhnya")
  * "diversion": Accessible via official detour/diversion ("laluan lencongan")
  * "single_lane": One lane or contraflow open ("satu lorong dibuka")
  * "monitored": Open & passable under JKR slope/runoff monitoring ("pemantauan cerun", "selamat untuk dilalui")
  * "caution": Passable with incident/monsoon watch (e.g. accident recovery or active cleanup on shoulder)
  * "cleared": Route reopened / debris cleared with no active restriction ("dibuka semula", "tiada halangan")
- NEVER flag a corridor as "closed" if JKR/PDRM/Bomba confirms it is passable via diversion, single lane, or caution.
- Preserve exact town names ("Tanah Rata", "Brinchang", "Kea Farm", "Tringkap", "Kampung Raja", "Ringlet") or mile/section markers ("Batu 18", "Batu 22", "Seksyen 84.15", "Seksyen 42", "Pos Slim", "Lata Iskandar") in "locationLabel".

Return ONLY a raw JSON array where each item matches:
[
  {
    "id": "ft185-sec84-15-lojing-diversion",
    "corridor": "FT185",
    "corridorDetail": "FT185_GUA_MUSANG_LOJING",
    "locationLabel": "Seksyen 84.15 (near Yayasan Albarakah), Jalan Lojingâ€“Gua Musang (FT185)",
    "hazardType": "landslide",
    "corridorStatus": "diversion",
    "severity": "medium",
    "status": "active",
    "titleEn": "FT185 Lojingâ€“Gua Musang Accessible via Diversion at Section 84.15",
    "titleBm": "FT185 Lojingâ€“Gua Musang Boleh Dilalui Melalui Laluan Lencongan di Seksyen 84.15",
    "summaryEn": "1-2 sentence English summary with exact mile marker/section, lane passability, and source confirmation.",
    "summaryBm": "1-2 ayat ringkasan Bahasa Melayu termasuk lokasi batu/seksyen, status laluan dan pengesahan sumber.",
    "laneStatus": "diversion_active",
    "passableStatus": "Passable via diversion / Boleh dilalui melalui laluan lencongan",
    "alternativeRoute": "Use FT102 Sungai Koyan â€“ Ringlet or follow on-site JKR diversion signs",
    "lat": 4.6215,
    "lng": 101.4882,
    "source": "JKR Kelantan / Info Trafik",
    "sourceUrl": "https://...",
    "reportedAt": "ISO-8601 timestamp within last 72h",
    "verified": true
  }
]
Allowed "corridor": "FT59" | "FT185" | "FT102" | "LOCAL".
Allowed "hazardType": "accident" | "fallen_tree" | "landslide" | "flash_flood" | "road_closure" | "traffic_delay".
Allowed "corridorStatus": "closed" | "diversion" | "single_lane" | "caution" | "monitored" | "cleared".
Allowed "severity": "high" | "medium" | "low".
If zero verified active incidents occurred in the past 72 hours, return [].`;

const GOOGLE_NEWS_RSS_SOURCES = [
  {
    lang: 'ms' as const,
    url: 'https://news.google.com/rss/search?q=("Cameron+Highlands"+OR+"Tanah+Rata"+OR+"Brinchang"+OR+"Kea+Farm"+OR+"Tringkap"+OR+"Kampung+Raja"+OR+"Ringlet"+OR+"Habu"+OR+"Bertam+Valley")+(kemalangan+OR+nahas+OR+terbabas+OR+terbalik+OR+bertembung+OR+tanah+runtuh+OR+pokok+tumbang+OR+banjir+OR+"jalan+ditutup"+OR+Bomba+OR+PDRM)&hl=ms&gl=MY&ceid=MY:ms',
  },
  {
    lang: 'ms' as const,
    url: 'https://news.google.com/rss/search?q=("Jalan+Tapah+Cameron+Highlands"+OR+"Lata+Iskandar"+OR+"Batu+22"+OR+"Jalan+Simpang+Pulai+Cameron+Highlands"+OR+"Pos+Slim"+OR+"Blue+Valley"+OR+"Lojing+Gua+Musang"+OR+"Sungai+Koyan")+(kemalangan+OR+nahas+OR+terbabas+OR+tanah+runtuh+OR+pokok+tumbang+OR+banjir+OR+mendap+OR+"jalan+ditutup"+OR+"laluan+lencongan"+OR+"satu+lorong"+OR+JKR+OR+Bomba)&hl=ms&gl=MY&ceid=MY:ms',
  },
  {
    lang: 'en' as const,
    url: 'https://news.google.com/rss/search?q=("Cameron+Highlands"+OR+"Tanah+Rata"+OR+"Brinchang"+OR+"Kea+Farm"+OR+"Ringlet"+OR+"Simpang+Pulai"+OR+"Pos+Slim"+OR+"Lojing"+OR+"Gua+Musang"+OR+"Tapah"+OR+"Lata+Iskandar"+OR+"Blue+Valley"+OR+"Sungai+Koyan")+(accident+OR+crash+OR+collision+OR+overturned+OR+landslide+OR+"fallen+tree"+OR+"flash+flood"+OR+flood+OR+sinkhole+OR+"road+closure"+OR+diversion+OR+"single+lane")&hl=en-MY&gl=MY&ceid=MY:en',
  },
  {
    lang: 'ms' as const,
    url: 'https://news.google.com/rss/search?q=(Tapah+OR+"Simpang+Pulai"+OR+"Cameron+Highlands")+(kemalangan+OR+nahas+OR+banjir+OR+runtuh+OR+tumbang+OR+sesak+OR+ditutup+OR+Bomba+OR+polis)&hl=ms&gl=MY&ceid=MY:ms',
  },
  {
    lang: 'en' as const,
    url: 'https://www.reddit.com/r/malaysia/search.rss?q=("Cameron+Highlands"+OR+"Simpang+Pulai"+OR+"Tapah"+OR+"Tanah+Rata"+OR+"Brinchang")+(landslide+OR+accident+OR+crash+OR+flood+OR+jam+OR+closure+OR+tree)&restrict_sr=1&sort=new',
  },
];

const DEBUNKED_KEYWORDS = [
  'video lama',
  'berita palsu',
  'tidak benar',
  'nafi',
  'menafikan',
  'fitnah',
  'tular lama',
  'old video',
  'fake news',
  'hoax',
  'debunked',
  'false claim',
  'recycled video',
];

const CORRIDOR_DEFAULTS: Record<
  DetailedCorridor,
  {
    corridor: NormalizedCorridor;
    routeCode: 'FT185' | 'FT59' | 'FT102' | 'LOCAL';
    label: string;
    lat: number;
    lng: number;
    altEn: string;
  }
> = {
  FT185_GUA_MUSANG_LOJING: {
    corridor: 'FT185',
    routeCode: 'FT185',
    label: 'Jalan Lojingâ€“Gua Musang (FT185)',
    lat: 4.6215,
    lng: 101.4882,
    altEn: 'Use FT102 Sungai Koyan â€“ Ringlet if heading from Kelantan / East Coast, or FT59 Tapah from the south.',
  },
  FT185_SIMPANG_PULAI: {
    corridor: 'FT185',
    routeCode: 'FT185',
    label: 'Jalan Simpang Pulaiâ€“Blue Valley (FT185)',
    lat: 4.558,
    lng: 101.345,
    altEn: 'Use FT59 Tapah â€“ Ringlet from PLUS Highway (note narrow bends) or FT102 Sungai Koyan.',
  },
  FT59_TAPAH: {
    corridor: 'FT59',
    routeCode: 'FT59',
    label: 'Jalan Tapahâ€“Cameron Highlands (FT59)',
    lat: 4.332,
    lng: 101.328,
    altEn: 'Use FT185 Simpang Pulai â€“ Cameron Highlands from PLUS Exit 137 for wider dual-lane access.',
  },
  FT102_SUNGAI_KOYAN: {
    corridor: 'FT102',
    routeCode: 'FT102',
    label: 'Jalan Sungai Koyanâ€“Ringlet (FT102)',
    lat: 4.289,
    lng: 101.592,
    altEn: 'Use FT185 Lojing â€“ Gua Musang or FT59 Tapah â€“ Ringlet depending on your origin.',
  },
  LOCAL: {
    corridor: 'LOCAL',
    routeCode: 'LOCAL',
    label: 'Brinchang / Tanah Rata Spine',
    lat: 4.4825,
    lng: 101.3845,
    altEn: 'Use local bypass windows outside peak pasar malam hours (4 PM â€“ 9 PM).',
  },
};

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed url
  }
  return '';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function hashSlug(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function extractJsonArray(rawText: string): any[] {
  const cleaned = stripMarkdownCodeFences(rawText || '');
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end <= start) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Strict 72-hour freshness validator. Rejects missing, unparseable, >72h old, or far-future dates.
 */
function parseFreshReportedAt(rawDate: unknown, nowMs: number): string | null {
  if (typeof rawDate !== 'string' || !rawDate.trim()) return null;
  const parsedMs = Date.parse(rawDate.trim());
  if (!Number.isFinite(parsedMs)) return null;
  if (nowMs - parsedMs > LOOKBACK_WINDOW_MS) return null;
  if (parsedMs - nowMs > 3 * 60 * 60 * 1000) return null;
  return new Date(parsedMs).toISOString();
}

function inferCorridorAndGeo(
  rawCorridor: unknown,
  text: string
): {
  corridor: NormalizedCorridor;
  corridorDetail: DetailedCorridor;
  routeCode: 'FT185' | 'FT59' | 'FT102' | 'LOCAL';
  locationLabel: string;
  lat: number;
  lng: number;
} {
  const upper = String(rawCorridor || '').toUpperCase().trim();
  const lower = text.toLowerCase();

  let detail: DetailedCorridor | null = null;
  if (upper === 'FT185_GUA_MUSANG_LOJING' || upper === 'FT185_LOJING') detail = 'FT185_GUA_MUSANG_LOJING';
  else if (upper === 'FT185_SIMPANG_PULAI' || upper === 'FT185') detail = 'FT185_SIMPANG_PULAI';
  else if (upper === 'FT59_TAPAH' || upper === 'FT59' || upper === 'FT059') detail = 'FT59_TAPAH';
  else if (upper === 'FT102_SUNGAI_KOYAN' || upper === 'FT102_SG_KOYAN' || upper === 'FT102') detail = 'FT102_SUNGAI_KOYAN';
  else if (upper === 'LOCAL' || upper === 'INTERIOR') detail = 'LOCAL';

  // FT59 Tapah hyper-local mile markers (Batu 14 - Batu 26, Kuala Woh, Lata Iskandar)
  const batuMatch = lower.match(/\bbatu\s*(\d{1,2})\b/i);
  if (
    batuMatch ||
    lower.includes('tapah') ||
    lower.includes('batang padang') ||
    lower.includes('kuala woh') ||
    lower.includes('lata iskandar') ||
    lower.includes('ft59') ||
    lower.includes('ft059')
  ) {
    const batuNum = batuMatch ? Number(batuMatch[1]) : null;
    if (batuNum === 14) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 14, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.265, lng: 101.309 };
    }
    if (batuNum === 15) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 15, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.279, lng: 101.314 };
    }
    if (batuNum === 18) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 18, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.316, lng: 101.326 };
    }
    if (batuNum === 19) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 19, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.329, lng: 101.329 };
    }
    if (batuNum === 22) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 22, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.355, lng: 101.334 };
    }
    if (batuNum === 26) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Batu 26, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.382, lng: 101.348 };
    }
    if (batuNum) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: `Batu ${batuNum}, Jalan Tapahâ€“Cameron Highlands (FT59)`, lat: 4.332, lng: 101.328 };
    }
    if (lower.includes('kuala woh')) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Kuala Woh, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.234, lng: 101.298 };
    }
    if (lower.includes('lata iskandar')) {
      return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Lata Iskandar, Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.326, lng: 101.328 };
    }
    return { corridor: 'FT59', corridorDetail: 'FT59_TAPAH', routeCode: 'FT59', locationLabel: 'Jalan Tapahâ€“Cameron Highlands (FT59)', lat: 4.332, lng: 101.328 };
  }

  // FT185 Lojing â€“ Gua Musang
  if (lower.includes('84.15') || lower.includes('seksyen 84') || lower.includes('section 84') || lower.includes('yayasan albarakah') || lower.includes('albarakah')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_GUA_MUSANG_LOJING', routeCode: 'FT185', locationLabel: 'Seksyen 84.15 (Yayasan Albarakah), Jalan Lojingâ€“Gua Musang (FT185)', lat: 4.6215, lng: 101.4882 };
  }
  if (lower.includes('pos blau') || lower.includes('blau')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_GUA_MUSANG_LOJING', routeCode: 'FT185', locationLabel: 'Pos Blau, Lojing (FT185)', lat: 4.649, lng: 101.518 };
  }
  if (lower.includes('lojing') || lower.includes('gua musang')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_GUA_MUSANG_LOJING', routeCode: 'FT185', locationLabel: 'Jalan Lojingâ€“Gua Musang (FT185)', lat: 4.6215, lng: 101.4882 };
  }

  // FT185 Simpang Pulai â€“ Blue Valley
  if (lower.includes('seksyen 42') || lower.includes('section 42') || lower.includes('sec 42')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_SIMPANG_PULAI', routeCode: 'FT185', locationLabel: 'Seksyen 42, Jalan Simpang Pulaiâ€“Cameron Highlands (FT185)', lat: 4.5608, lng: 101.3412 };
  }
  if (lower.includes('seksyen 27') || lower.includes('section 27') || lower.includes('seksyen 43') || lower.includes('seksyen 44')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_SIMPANG_PULAI', routeCode: 'FT185', locationLabel: 'Jalan Simpang Pulaiâ€“Cameron Highlands (FT185)', lat: 4.555, lng: 101.335 };
  }
  if (lower.includes('blue valley') || lower.includes('kampung raja') || lower.includes('kg raja')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_SIMPANG_PULAI', routeCode: 'FT185', locationLabel: 'Blue Valley / Kampung Raja (FT185)', lat: 4.576, lng: 101.416 };
  }
  if (lower.includes('simpang pulai') || lower.includes('jalan pulai') || lower.includes('pos slim') || lower.includes('pos selim') || lower.includes('pos terisu')) {
    return { corridor: 'FT185', corridorDetail: 'FT185_SIMPANG_PULAI', routeCode: 'FT185', locationLabel: 'Jalan Simpang Pulaiâ€“Cameron Highlands (FT185)', lat: 4.558, lng: 101.345 };
  }

  // FT102 Sungai Koyan â€“ Ringlet â€“ Bertam Valley
  if (
    lower.includes('sungai koyan') ||
    lower.includes('sg koyan') ||
    lower.includes('sg. koyan') ||
    lower.includes('ft102') ||
    lower.includes('pos betau') ||
    lower.includes('betau') ||
    lower.includes('bertam valley') ||
    lower.includes('lembah bertam')
  ) {
    return {
      corridor: 'FT102',
      corridorDetail: 'FT102_SUNGAI_KOYAN',
      routeCode: 'FT102',
      locationLabel: lower.includes('bertam')
        ? 'Bertam Valleyâ€“Ringlet (FT102)'
        : 'Jalan Sungai Koyanâ€“Ringlet (FT102)',
      lat: lower.includes('bertam') ? 4.4178 : 4.289,
      lng: lower.includes('bertam') ? 101.3985 : 101.592,
    };
  }

  // Local Interior Cameron Highlands Towns & Spine (priority precision coordinates)
  if (lower.includes('tanah rata') || lower.includes('ipd cameron') || lower.includes('hospital cameron')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Tanah Rata, Cameron Highlands', lat: 4.4692, lng: 101.3761 };
  }
  if (lower.includes('golden hills')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Golden Hills / Sungai Ruil, Cameron Highlands', lat: 4.4820, lng: 101.3775 };
  }
  if (lower.includes('brinchang') || lower.includes('mossy forest') || lower.includes('gunung brinchang')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Brinchang, Cameron Highlands', lat: 4.4914, lng: 101.3889 };
  }
  if (lower.includes('kea farm')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Kea Farm, Cameron Highlands', lat: 4.5085, lng: 101.4095 };
  }
  if (lower.includes('tringkap')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Tringkap, Cameron Highlands', lat: 4.5122, lng: 101.4239 };
  }
  if (lower.includes('kuala terla')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Kuala Terla, Cameron Highlands', lat: 4.5306, lng: 101.4111 };
  }
  if (lower.includes('habu')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Habu, Cameron Highlands', lat: 4.4518, lng: 101.3852 };
  }
  if (lower.includes('ringlet')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Ringlet, Cameron Highlands', lat: 4.4125, lng: 101.3847 };
  }
  if (lower.includes('cameron highland') || lower.includes('cameron highlands')) {
    return { corridor: 'LOCAL', corridorDetail: 'LOCAL', routeCode: 'LOCAL', locationLabel: 'Cameron Highlands Interior', lat: 4.4721, lng: 101.3766 };
  }

  const resolvedDetail = detail || 'LOCAL';
  const def = CORRIDOR_DEFAULTS[resolvedDetail];
  return {
    corridor: def.corridor,
    corridorDetail: resolvedDetail,
    routeCode: def.routeCode,
    locationLabel: def.label,
    lat: def.lat,
    lng: def.lng,
  };
}

function inferCorridorStatus(
  rawCorridorStatus: unknown,
  rawLaneStatus: unknown,
  text: string
): CorridorLaneState {
  const rawState = String(rawCorridorStatus || '').toLowerCase().trim();
  if (
    rawState === 'closed' ||
    rawState === 'diversion' ||
    rawState === 'single_lane' ||
    rawState === 'caution' ||
    rawState === 'monitored' ||
    rawState === 'cleared'
  ) {
    return rawState;
  }

  const lower = `${rawLaneStatus || ''} ${text}`.toLowerCase();

  // Check diversion & single-lane first before generic "ditutup/closed" keywords (since notices often mention a previous lane closure alongside diversion/1-lane reopening)
  if (lower.includes('laluan lencongan') || lower.includes('lencongan') || lower.includes('diversion')) {
    return 'diversion';
  }
  if (
    lower.includes('satu lorong dibuka') ||
    lower.includes('satu lorong') ||
    lower.includes('1 lorong') ||
    lower.includes('single_lane') ||
    lower.includes('single lane') ||
    lower.includes('contraflow') ||
    lower.includes('1 lane')
  ) {
    return 'single_lane';
  }
  if (
    lower.includes('pemantauan cerun') ||
    lower.includes('slope monitoring') ||
    lower.includes('water runoff') ||
    lower.includes('aliran air') ||
    lower.includes('monitored')
  ) {
    return 'monitored';
  }
  if (
    lower.includes('selamat untuk dilalui') ||
    lower.includes('dibuka semula') ||
    lower.includes('tiada halangan') ||
    lower.includes('kerja pembersihan selesai') ||
    lower.includes('boleh dilalui sepenuhnya') ||
    lower.includes('all lanes open') ||
    lower.includes('safe for travel')
  ) {
    if (lower.includes('berhati-hati') || lower.includes('waspada') || lower.includes('caution') || lower.includes('monsoon')) {
      return 'caution';
    }
    return 'cleared';
  }
  if (
    lower.includes('monsoon watch') ||
    lower.includes('monsoon_watch') ||
    lower.includes('passable with caution') ||
    lower.includes('berhati-hati') ||
    lower.includes('caution')
  ) {
    return 'caution';
  }
  if (
    lower.includes('ditutup sepenuhnya') ||
    lower.includes('ditutup kepada semua') ||
    lower.includes('closed to all') ||
    lower.includes('full closure') ||
    lower.includes('full_closure') ||
    lower.includes('jalan ditutup') ||
    lower.includes('road closure')
  ) {
    return 'closed';
  }
  return 'caution';
}

function inferNormalizedHazardType(
  rawType: unknown,
  text: string,
  corridorStatus?: CorridorLaneState
): { hazardType: NormalizedHazardType; firestoreType: FirestoreSafeHazardType } {
  const raw = String(rawType || '').toLowerCase().trim();
  const lower = `${raw} ${text}`.toLowerCase();

  if (
    raw === 'accident' ||
    lower.includes('kemalangan') ||
    lower.includes('nahas') ||
    lower.includes('accident') ||
    lower.includes('crash') ||
    lower.includes('terbabas') ||
    lower.includes('terbalik') ||
    lower.includes('bertembung')
  ) {
    return { hazardType: 'accident', firestoreType: 'accident' };
  }
  if (raw === 'fallen_tree' || lower.includes('pokok tumbang') || lower.includes('fallen tree')) {
    return { hazardType: 'fallen_tree', firestoreType: 'fallen_tree' };
  }
  if (
    raw === 'landslide' ||
    lower.includes('tanah runtuh') ||
    lower.includes('landslide') ||
    lower.includes('rockfall') ||
    lower.includes('batu jatuh') ||
    lower.includes('mudslide') ||
    lower.includes('gelongsor') ||
    lower.includes('sinkhole') ||
    lower.includes('mendap')
  ) {
    return { hazardType: 'landslide', firestoreType: 'landslide' };
  }
  if (
    raw === 'flash_flood' ||
    raw === 'flood' ||
    lower.includes('banjir kilat') ||
    lower.includes('banjir') ||
    lower.includes('flash flood') ||
    lower.includes('flood')
  ) {
    return { hazardType: 'flash_flood', firestoreType: 'flood' };
  }
  if (corridorStatus === 'diversion') {
    return { hazardType: 'road_closure', firestoreType: 'roadblock' };
  }
  if (
    raw === 'road_closure' ||
    raw === 'closure' ||
    lower.includes('jalan ditutup') ||
    lower.includes('ditutup') ||
    lower.includes('road closure') ||
    lower.includes('closed')
  ) {
    return { hazardType: 'road_closure', firestoreType: 'road_closure' };
  }
  if (corridorStatus === 'monitored' || corridorStatus === 'caution' || lower.includes('cerun')) {
    return { hazardType: 'traffic_delay', firestoreType: 'weather' };
  }
  if (raw === 'traffic_delay' || raw === 'sudden_congestion' || lower.includes('sesak') || lower.includes('jam')) {
    return { hazardType: 'traffic_delay', firestoreType: 'sudden_congestion' };
  }
  return { hazardType: 'road_closure', firestoreType: 'road_closure' };
}

function inferSeverity(
  rawSev: unknown,
  hazardType: NormalizedHazardType,
  text: string,
  corridorStatus?: CorridorLaneState
): 'high' | 'medium' | 'low' {
  if (corridorStatus === 'closed') return 'high';
  if (corridorStatus === 'diversion' || corridorStatus === 'single_lane') return 'medium';
  if (
    corridorStatus === 'monitored' &&
    hazardType !== 'accident' &&
    hazardType !== 'landslide' &&
    hazardType !== 'flash_flood'
  ) {
    return 'low';
  }
  if (corridorStatus === 'cleared') return 'low';

  const raw = String(rawSev || '').toLowerCase().trim();
  if (raw === 'high' || raw === 'critical') return 'high';
  if (raw === 'medium' || raw === 'moderate') return 'medium';
  if (raw === 'low' || raw === 'advisory') return 'low';

  const lower = text.toLowerCase();
  if (
    lower.includes('ditutup penuh') ||
    lower.includes('full_closure') ||
    lower.includes('closed to all') ||
    lower.includes('maut') ||
    lower.includes('fatal') ||
    hazardType === 'landslide' ||
    hazardType === 'fallen_tree' ||
    hazardType === 'road_closure'
  ) {
    return 'high';
  }
  if (hazardType === 'accident' || hazardType === 'flash_flood') return 'medium';
  return 'low';
}

function formatHazardLabelEn(hazardType: NormalizedHazardType): string {
  switch (hazardType) {
    case 'accident':
      return 'Accident';
    case 'fallen_tree':
      return 'Fallen Tree';
    case 'landslide':
      return 'Landslide';
    case 'flash_flood':
      return 'Flash Flood';
    case 'road_closure':
      return 'Road Closure';
    default:
      return 'Traffic Delay';
  }
}

function formatHazardLabelBm(hazardType: NormalizedHazardType): string {
  switch (hazardType) {
    case 'accident':
      return 'Kemalangan';
    case 'fallen_tree':
      return 'Pokok Tumbang';
    case 'landslide':
      return 'Tanah Runtuh';
    case 'flash_flood':
      return 'Banjir Kilat';
    case 'road_closure':
      return 'Jalan Ditutup';
    default:
      return 'Kelewatan Trafik';
  }
}

function parseRssXmlEntries(xmlText: string, lang: 'ms' | 'en'): ParsedRssHazardItem[] {
  const entries: ParsedRssHazardItem[] = [];
  if (!xmlText || (!xmlText.includes('<item') && !xmlText.includes('<entry'))) return entries;

  const isAtom = !xmlText.includes('<item') && xmlText.includes('<entry');
  const itemRegex = isAtom ? /<entry>([\s\S]*?)<\/entry>/gi : /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const extractTag = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      if (!m) return '';
      const raw = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
      return decodeXmlEntities(raw);
    };
    const title = extractTag('title');
    if (title) {
      let link = sanitizeHttpUrl(extractTag('link'));
      if (!link && isAtom) {
        const hrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
        if (hrefMatch) link = sanitizeHttpUrl(decodeXmlEntities(hrefMatch[1]));
      }
      const source = extractTag('source') || (isAtom ? 'Reddit Malaysia' : 'Google News Malaysia');
      const pubDate = extractTag('pubDate') || extractTag('published') || extractTag('updated');
      entries.push({
        id: `rss-${lang}-${hashSlug(`${title}|${link}`)}`,
        title,
        link,
        pubDate,
        source,
        lang,
      });
    }
  }
  return entries;
}

async function runRssFetch(): Promise<{
  items: ParsedRssHazardItem[];
  warnings: string[];
}> {
  const feedResults = await Promise.all(
    GOOGLE_NEWS_RSS_SOURCES.map(async (src) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(src.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'CamGo-RSS-Reader/1.0 (+https://www.camgo.my)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: controller.signal,
        });
        if (!upstream.ok) {
          throw new Error(`Google News RSS (${src.lang}) HTTP ${upstream.status}`);
        }
        const xml = await upstream.text();
        return {
          items: parseRssXmlEntries(xml, src.lang),
          error: null as string | null,
        };
      } catch (err: any) {
        return {
          items: [] as ParsedRssHazardItem[],
          error: err?.message || `Failed to fetch Google News RSS (${src.lang})`,
        };
      } finally {
        clearTimeout(timeoutId);
      }
    })
  );

  const nowMs = Date.now();
  const seen = new Set<string>();
  const items: ParsedRssHazardItem[] = [];
  for (const item of feedResults.flatMap((r) => r.items)) {
    const key = item.title.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    // Enforce strict 72h lookback right at RSS item ingestion
    const freshIso = parseFreshReportedAt(item.pubDate, nowMs);
    if (!freshIso) continue;
    seen.add(key);
    items.push(item);
  }

  const warnings = feedResults.map((r) => r.error).filter((e): e is string => Boolean(e));
  return { items, warnings };
}

function convertRssItemsToHazards(items: ParsedRssHazardItem[]): {
  hazards: UnifiedHazardRecord[];
  supersededCorridors: DetailedCorridor[];
} {
  const nowMs = Date.now();
  const converted: UnifiedHazardRecord[] = [];
  const supersededSet = new Set<DetailedCorridor>();
  const seenTitles = new Set<string>();

  for (const entry of items) {
    const cleanTitle = entry.title.replace(/\s+-\s+[^-]+$/, '').trim();
    const dedupKey = cleanTitle.toLowerCase();
    if (!cleanTitle || seenTitles.has(dedupKey)) continue;
    seenTitles.add(dedupKey);

    if (DEBUNKED_KEYWORDS.some((kw) => entry.title.toLowerCase().includes(kw))) continue;

    // Strict 72-hour lookback check; drop missing or stale dates
    const pubIso = parseFreshReportedAt(entry.pubDate, nowMs);
    if (!pubIso) continue;

    const lower = cleanTitle.toLowerCase();
    const isRelevantCorridor =
      lower.includes('cameron') ||
      lower.includes('ft185') ||
      lower.includes('ft59') ||
      lower.includes('ft059') ||
      lower.includes('ft102') ||
      lower.includes('simpang pulai') ||
      lower.includes('jalan pulai') ||
      lower.includes('pos slim') ||
      lower.includes('pos terisu') ||
      lower.includes('gua musang') ||
      lower.includes('lojing') ||
      lower.includes('pos blau') ||
      lower.includes('albarakah') ||
      lower.includes('seksyen 84') ||
      lower.includes('seksyen 42') ||
      lower.includes('seksyen 27') ||
      lower.includes('blue valley') ||
      lower.includes('kampung raja') ||
      lower.includes('ringlet') ||
      lower.includes('habu') ||
      lower.includes('tanah rata') ||
      lower.includes('brinchang') ||
      lower.includes('kea farm') ||
      lower.includes('tringkap') ||
      lower.includes('kuala terla') ||
      lower.includes('golden hills') ||
      lower.includes('mossy forest') ||
      lower.includes('gunung brinchang') ||
      lower.includes('tapah') ||
      lower.includes('kuala woh') ||
      lower.includes('batang padang') ||
      lower.includes('lata iskandar') ||
      /\bbatu\s*(14|15|18|19|22|26)\b/i.test(lower) ||
      lower.includes('sungai koyan') ||
      lower.includes('sg koyan') ||
      lower.includes('sg. koyan') ||
      lower.includes('bertam valley') ||
      lower.includes('betau');

    const isHazardKeyword =
      lower.includes('tanah runtuh') ||
      lower.includes('runtuh') ||
      lower.includes('landslide') ||
      lower.includes('rockfall') ||
      lower.includes('batu jatuh') ||
      lower.includes('mudslide') ||
      lower.includes('gelongsor') ||
      lower.includes('kemalangan') ||
      lower.includes('nahas') ||
      lower.includes('accident') ||
      lower.includes('crash') ||
      lower.includes('collision') ||
      lower.includes('overturned') ||
      lower.includes('terbabas') ||
      lower.includes('terbalik') ||
      lower.includes('bertembung') ||
      lower.includes('berlanggar') ||
      lower.includes('pelanggaran') ||
      lower.includes('rempuh') ||
      lower.includes('maut') ||
      lower.includes('tutup') ||
      lower.includes('ditutup') ||
      lower.includes('closed') ||
      lower.includes('closure') ||
      lower.includes('lencongan') ||
      lower.includes('diversion') ||
      lower.includes('satu lorong') ||
      lower.includes('contraflow') ||
      lower.includes('selamat untuk dilalui') ||
      lower.includes('dibuka semula') ||
      lower.includes('pemantauan cerun') ||
      lower.includes('pokok tumbang') ||
      lower.includes('fallen tree') ||
      lower.includes('banjir') ||
      lower.includes('flood') ||
      lower.includes('sinkhole') ||
      lower.includes('mendap') ||
      lower.includes('cerun') ||
      lower.includes('bomba') ||
      lower.includes('apm') ||
      lower.includes('jkr');

    if (!isRelevantCorridor || !isHazardKeyword) continue;

    const geo = inferCorridorAndGeo(undefined, cleanTitle);
    const corridorStatus = inferCorridorStatus(undefined, undefined, cleanTitle);
    if (corridorStatus !== 'closed') {
      supersededSet.add(geo.corridorDetail);
    }
    if (corridorStatus === 'cleared') {
      continue;
    }

    const { hazardType, firestoreType } = inferNormalizedHazardType(undefined, cleanTitle, corridorStatus);
    const severity = inferSeverity(undefined, hazardType, cleanTitle, corridorStatus);
    const def = CORRIDOR_DEFAULTS[geo.corridorDetail];
    const slug = `${geo.routeCode.toLowerCase()}-${hashSlug(cleanTitle)}-${hazardType.replace(/_/g, '-')}`;
    const sourceLabel = entry.source || 'Google News Malaysia';
    const isOfficialAgency = /\b(jkr|pdrm|bomba|apm|bernama)\b/i.test(`${sourceLabel} ${cleanTitle}`);

    const enLabel = formatHazardLabelEn(hazardType);
    const bmLabel = formatHazardLabelBm(hazardType);
    const titleEn = `${enLabel}: ${cleanTitle}`;
    const titleBm = `${bmLabel}: ${cleanTitle}`;
    const summaryEn = `Reported by ${sourceLabel} at ${geo.locationLabel}. Check JKR & Bomba/PDRM updates before travel.`;
    const summaryBm = `Dilaporkan oleh ${sourceLabel} di ${geo.locationLabel}. Semak makluman terkini JKR & trafik sebelum memulakan perjalanan.`;

    const laneStatus =
      corridorStatus === 'diversion'
        ? 'diversion_active'
        : corridorStatus === 'single_lane'
        ? 'single_lane_contraflow'
        : corridorStatus === 'monitored'
        ? 'slope_monitoring'
        : corridorStatus === 'caution'
        ? 'monsoon_watch'
        : 'full_closure';

    const passableStatus =
      corridorStatus === 'diversion'
        ? 'Passable via diversion / Boleh dilalui melalui laluan lencongan'
        : corridorStatus === 'single_lane'
        ? '1 lane open / Satu lorong dibuka'
        : corridorStatus === 'monitored'
        ? 'Passable â€” Active JKR slope/runoff monitoring'
        : corridorStatus === 'caution'
        ? 'Passable with caution / Berwaspada'
        : 'Closed to all vehicles / Check JKR traffic control';

    converted.push({
      id: slug,
      routeCode: geo.routeCode,
      corridor: geo.corridor,
      corridorDetail: geo.corridorDetail,
      locationLabel: geo.locationLabel,
      hazardType,
      type: firestoreType,
      corridorStatus,
      laneState: corridorStatus,
      severity,
      status: 'active',
      title: titleEn,
      titleEn,
      titleBm,
      titleMs: titleBm,
      summary: summaryEn,
      summaryEn,
      summaryBm,
      summaryMs: summaryBm,
      landmark: geo.locationLabel,
      laneStatus,
      passableStatus,
      alternativeRoute: def.altEn,
      lat: geo.lat,
      lng: geo.lng,
      source: sourceLabel,
      sourceName: sourceLabel,
      sourceUrl: sanitizeHttpUrl(entry.link),
      reportedAt: pubIso,
      expiresAt: nowMs + HAZARD_TTL_MS,
      verified: isOfficialAgency,
      extractionMethod: 'google_news_rss_fallback',
    });
  }

  return {
    hazards: converted.slice(0, 20),
    supersededCorridors: Array.from(supersededSet),
  };
}

async function runWebSearch(): Promise<{
  model: string;
  provider: string;
  fellBackFrom429: boolean;
  hazards: UnifiedHazardRecord[];
  resolvedSlugs: string[];
  supersededCorridors: DetailedCorridor[];
  firstGroundingUrl: string;
}> {
  const aiResult = await runCamGoAI({
    prompt: HAZARD_SEARCH_PROMPT,
    tools: [{ googleSearch: {} }],
    thinkingLevel: 'low',
    timeoutMs: 18000,
  });

  const rawText = aiResult.text.trim();
  const groundingChunks = Array.isArray(aiResult.groundingMetadata?.groundingChunks)
    ? aiResult.groundingMetadata.groundingChunks
    : [];

  const firstGroundingUrl =
    groundingChunks
      .map((c: any) => sanitizeHttpUrl(c?.web?.uri))
      .find(Boolean) || '';

  const parsedArray = extractJsonArray(rawText);
  const hazards: UnifiedHazardRecord[] = [];
  const resolvedSlugs: string[] = [];
  const supersededSet = new Set<DetailedCorridor>();
  const nowMs = Date.now();

  for (let idx = 0; idx < parsedArray.length; idx++) {
    const item = parsedArray[idx];
    if (!item || typeof item !== 'object') continue;
    const textBlob = `${item.title || ''} ${item.titleEn || ''} ${item.titleBm || ''} ${item.titleMs || ''} ${item.summary || ''} ${item.summaryEn || ''} ${item.summaryBm || ''} ${item.summaryMs || ''} ${item.locationLabel || ''} ${item.landmark || ''} ${item.passableStatus || ''}`;
    const geo = inferCorridorAndGeo(item.corridor || item.corridorDetail, textBlob);
    const corridorStatus = inferCorridorStatus(item.corridorStatus || item.laneState, item.laneStatus, textBlob);

    const isDebunked =
      String(item.status || '').toLowerCase() === 'resolved' ||
      String(item.status || '').toLowerCase() === 'cleared' ||
      corridorStatus === 'cleared' ||
      DEBUNKED_KEYWORDS.some((kw) => textBlob.toLowerCase().includes(kw));

    if (corridorStatus !== 'closed') {
      supersededSet.add(geo.corridorDetail);
    }

    if (isDebunked) {
      if (typeof item.id === 'string' && item.id.trim()) {
        resolvedSlugs.push(item.id.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'));
      }
      continue;
    }

    // Strict 72h validation on search-grounded incidents
    const freshReportedAt = parseFreshReportedAt(item.reportedAt, nowMs);
    if (!freshReportedAt) continue;

    const titleEnRaw = String(item.titleEn || item.title || item.titleBm || item.titleMs || '').trim();
    const titleBmRaw = String(item.titleBm || item.titleMs || item.title || titleEnRaw).trim();
    if (!titleEnRaw && !titleBmRaw) continue;

    const { hazardType, firestoreType } = inferNormalizedHazardType(item.hazardType || item.type, textBlob, corridorStatus);
    const severity = inferSeverity(item.severity, hazardType, `${item.passableStatus || ''} ${textBlob}`, corridorStatus);
    const locationLabel = String(item.locationLabel || item.landmark || geo.locationLabel).trim();
    const summaryEn = String(item.summaryEn || item.summary || item.summaryBm || item.summaryMs || titleEnRaw).trim();
    const summaryBm = String(item.summaryBm || item.summaryMs || item.summary || titleBmRaw).trim();
    const def = CORRIDOR_DEFAULTS[geo.corridorDetail];
    const sourceLabel = String(item.source || item.sourceName || 'JKR / Malaysian News').trim();

    hazards.push({
      id: String(item.id || `${geo.routeCode.toLowerCase()}-${hashSlug(titleEnRaw)}-${hazardType.replace(/_/g, '-')}`),
      routeCode: geo.routeCode,
      corridor: geo.corridor,
      corridorDetail: geo.corridorDetail,
      locationLabel,
      hazardType,
      type: firestoreType,
      corridorStatus,
      laneState: corridorStatus,
      severity,
      status: 'active',
      title: titleEnRaw,
      titleEn: titleEnRaw,
      titleBm: titleBmRaw,
      titleMs: titleBmRaw,
      summary: summaryEn,
      summaryEn,
      summaryBm,
      summaryMs: summaryBm,
      landmark: locationLabel,
      laneStatus: String(item.laneStatus || (corridorStatus === 'diversion' ? 'diversion_active' : corridorStatus === 'monitored' ? 'slope_monitoring' : 'minor_delay')),
      passableStatus: String(item.passableStatus || 'Check JKR / police traffic control on site'),
      alternativeRoute: String(item.alternativeRoute || def.altEn),
      lat: Number.isFinite(Number(item.lat)) ? Number(item.lat) : geo.lat,
      lng: Number.isFinite(Number(item.lng)) ? Number(item.lng) : geo.lng,
      source: sourceLabel,
      sourceName: sourceLabel,
      sourceUrl: sanitizeHttpUrl(item.sourceUrl) || firstGroundingUrl,
      reportedAt: freshReportedAt,
      expiresAt: nowMs + HAZARD_TTL_MS,
      verified: typeof item.verified === 'boolean' ? item.verified : true,
      extractionMethod: 'web_search_grounding',
    });
  }

  return {
    model: aiResult.model,
    provider: aiResult.provider,
    fellBackFrom429: aiResult.fellBackFrom429,
    hazards,
    resolvedSlugs,
    supersededCorridors: Array.from(supersededSet),
    firstGroundingUrl,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'GET,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({
      ok: false,
      error: 'Method not allowed. Use GET.',
      hazards: [],
    });
  }

  const rl = checkRateLimit(`hazards:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Too many hazard feed requests. Please wait a moment.',
      hazards: [],
    });
  }

  const rawType = Array.isArray(req.query?.type) ? req.query.type[0] : req.query?.type;
  const type = (typeof rawType === 'string' && rawType.trim()) || 'feed';

  try {
    if (type === 'web-search') {
      const searchResult = await runWebSearch();
      res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
      return res.status(200).json({
        ok: true,
        type: 'web-search',
        sourceUsed: 'gemini_search_grounding',
        provider: searchResult.provider,
        model: searchResult.model,
        fellBackFrom429: searchResult.fellBackFrom429,
        hazards: searchResult.hazards,
        resolvedSlugs: searchResult.resolvedSlugs,
        firstGroundingUrl: searchResult.firstGroundingUrl,
        fetchedAt: new Date().toISOString(),
      });
    }

    if (type === 'rss') {
      const rssResult = await runRssFetch();
      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
      if (rssResult.items.length === 0 && rssResult.warnings.length >= GOOGLE_NEWS_RSS_SOURCES.length) {
        return res.status(502).json({
          ok: false,
          type: 'rss',
          error: safePublicError('Live RSS news feed is temporarily unavailable.'),
          items: [],
        });
      }
      return res.status(200).json({
        ok: true,
        type: 'rss',
        fetchedAt: new Date().toISOString(),
        count: rssResult.items.length,
        items: rssResult.items,
        warnings: rssResult.warnings.length > 0 ? rssResult.warnings : undefined,
      });
    }

    if (type === 'feed') {
      // Run Gemini search grounding + Google News RSS in parallel
      const [webOutcome, rssOutcome] = await Promise.allSettled([
        runWebSearch(),
        runRssFetch(),
      ]);

      const webHazards =
        webOutcome.status === 'fulfilled' ? webOutcome.value.hazards : [];
      const resolvedSlugs =
        webOutcome.status === 'fulfilled' ? webOutcome.value.resolvedSlugs : [];
      const webSupersededCorridors =
        webOutcome.status === 'fulfilled' ? webOutcome.value.supersededCorridors : [];
      const firstGroundingUrl =
        webOutcome.status === 'fulfilled' ? webOutcome.value.firstGroundingUrl : '';
      const rssItems =
        rssOutcome.status === 'fulfilled' ? rssOutcome.value.items : [];
      const rssWarnings =
        rssOutcome.status === 'fulfilled'
          ? rssOutcome.value.warnings
          : [String(rssOutcome.reason?.message || rssOutcome.reason || 'RSS fetch failed')];

      let rssHazards: UnifiedHazardRecord[] = [];
      let rssSupersededCorridors: DetailedCorridor[] = [];
      try {
        const rssConverted = convertRssItemsToHazards(rssItems);
        rssHazards = rssConverted.hazards;
        rssSupersededCorridors = rssConverted.supersededCorridors;
      } catch (convertErr: any) {
        rssWarnings.push(convertErr?.message || 'RSS normalization skipped an item');
      }

      const supersededCorridors = Array.from(
        new Set<DetailedCorridor>([...webSupersededCorridors, ...rssSupersededCorridors])
      );

      // Merge web-search hazards first, then non-duplicate 72h RSS hazards
      const mergedMap = new Map<string, UnifiedHazardRecord>();
      const seenTitles = new Set<string>();

      for (const h of webHazards) {
        mergedMap.set(h.id, h);
        seenTitles.add(h.titleEn.toLowerCase());
      }
      for (const h of rssHazards) {
        const key = h.titleEn.toLowerCase();
        if (seenTitles.has(key) || mergedMap.has(h.id)) continue;
        seenTitles.add(key);
        mergedMap.set(h.id, h);
      }

      const hazards = Array.from(mergedMap.values());
      // Set sourceUsed to 'gemini_search_grounding' whenever Gemini search succeeded (even with 0 incidents);
      // only fall back to 'google_news_rss_fallback' when search grounding rejected.
      const sourceUsed =
        webOutcome.status === 'fulfilled'
          ? 'gemini_search_grounding'
          : 'google_news_rss_fallback';

      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');

      const rssSucceeded =
        rssOutcome.status === 'fulfilled' &&
        (rssHazards.length > 0 || rssWarnings.length < GOOGLE_NEWS_RSS_SOURCES.length);

      const bothFailed = webOutcome.status === 'rejected' && !rssSucceeded;

      if (bothFailed) {
        const webErrStatus = extractHttpStatus(webOutcome.reason);
        return res.status(502).json({
          ok: false,
          type: 'feed',
          code: 'UPSTREAM_FEEDS_UNAVAILABLE',
          error: safePublicError('Both live web-search grounding and Google News RSS feeds failed upstream.'),
          diagnostics: {
            webSearchStatus: webErrStatus || 503,
          },
          hazards: [],
        });
      }

      return res.status(200).json({
        ok: true,
        type: 'feed',
        sourceUsed,
        hazards,
        rssItems,
        resolvedSlugs,
        supersededCorridors,
        firstGroundingUrl,
        fetchedAt: new Date().toISOString(),
        warnings: rssWarnings.length > 0 ? ['Partial upstream feed fallback used'] : [],
      });
    }

    return res.status(400).json({
      ok: false,
      error: 'Invalid type parameter. Supported values: feed, web-search, rss.',
      hazards: [],
    });
  } catch (err: any) {
    console.error('[VERCEL /api/hazards ERROR]', err);
    const httpStatus = extractHttpStatus(err);
    const status = httpStatus >= 400 && httpStatus <= 599 ? httpStatus : 502;
    const code =
      typeof err?.code === 'string' && err.code.trim()
        ? err.code.trim()
        : status === 429
          ? 'RATE_LIMITED'
          : status === 503
            ? 'AI_UNAVAILABLE'
            : 'HAZARDS_UPSTREAM_ERROR';
    return res.status(status).json({
      ok: false,
      code,
      error: safePublicError('Hazard upstream feed failed. Please try again shortly.'),
      hazards: [],
    });
  }
}
