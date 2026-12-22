import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  CamGoCorridor,
  CamGoHazard,
  CamgoHazard,
  CorridorLaneState,
  NormalizedCorridorCode,
  NormalizedHazardCategory,
} from '../types';
import {
  camgoHazardsService,
  CAMGO_HAZARDS_COLLECTION,
  isStaleBatu22FullClosure,
} from './camgoHazardsService';
import {
  HAZARD_AUTO_EXPIRY_MS,
  getHazardPublicationMs,
  isContinuousHazardAlert,
  parseHazardExpiryTimestampMs,
} from '../utils/highlandLogic';

export type { CamGoHazard, CamGoCorridor };

export interface WebHazardSyncOptions {
  /** Bypass the global 30-minute Firestore cooldown (e.g. manual "Refresh Web Alerts" click) */
  force?: boolean;
}

export interface FetchLiveWebHazardsResult {
  syncedCount: number;
  resolvedCount: number;
  hazards: CamgoHazard[];
  firestoreSynced: boolean;
  sourceUsed:
    | 'gemini_search_grounding'
    | 'google_news_rss_fallback'
    | 'cooldown_cache'
    | 'firestore_cache';
  skippedDueToCooldown?: boolean;
  nextEligibleSyncAt?: number;
  warning?: string;
}

export const HAZARD_MIN_REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 900_000 ms minimum refresh interval
const GLOBAL_COOLDOWN_MS = HAZARD_MIN_REFRESH_INTERVAL_MS;
const LOOKBACK_WINDOW_MS = 72 * 60 * 60 * 1000; // 72 hours lookback
const SYNC_META_COLLECTION = 'settings';
const SYNC_META_DOC_ID = 'web_hazard_sync_meta';
const LOCAL_META_KEY = 'camgo_web_hazard_sync_meta_v1';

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

const HAZARD_TTL_MS = HAZARD_AUTO_EXPIRY_MS; // 24-hour TTL for camgo_hazards unless continuous

interface LandmarkGeoRule {
  keywords: string[];
  corridorCode: NormalizedCorridorCode;
  corridor: CamGoCorridor | 'LOCAL';
  landmark: string;
  lat: number;
  lng: number;
}

const CORRIDOR_LANDMARK_RULES: LandmarkGeoRule[] = [
  {
    keywords: ['batu 14'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 14, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.265,
    lng: 101.309,
  },
  {
    keywords: ['batu 15'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 15, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.279,
    lng: 101.314,
  },
  {
    keywords: ['batu 18'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 18, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.316,
    lng: 101.326,
  },
  {
    keywords: ['batu 19'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 19, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.329,
    lng: 101.329,
  },
  {
    keywords: ['batu 22'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 22, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.355,
    lng: 101.334,
  },
  {
    keywords: ['batu 26'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Batu 26, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.382,
    lng: 101.348,
  },
  {
    keywords: ['84.15', 'seksyen 84', 'section 84', 'sec 84', 'yayasan albarakah', 'albarakah'],
    corridorCode: 'FT185',
    corridor: 'FT185_GUA_MUSANG_LOJING',
    landmark: 'Seksyen 84.15 (Yayasan Albarakah), Jalan Lojing–Gua Musang (FT185)',
    lat: 4.6215,
    lng: 101.4882,
  },
  {
    keywords: ['pos blau', 'blau'],
    corridorCode: 'FT185',
    corridor: 'FT185_GUA_MUSANG_LOJING',
    landmark: 'Pos Blau, Jalan Lojing–Gua Musang (FT185)',
    lat: 4.649,
    lng: 101.518,
  },
  {
    keywords: ['lojing', 'gua musang', 'lojeng'],
    corridorCode: 'FT185',
    corridor: 'FT185_GUA_MUSANG_LOJING',
    landmark: 'Jalan Lojing–Gua Musang (FT185)',
    lat: 4.6215,
    lng: 101.4882,
  },
  {
    keywords: ['seksyen 42', 'section 42', 'sec 42'],
    corridorCode: 'FT185',
    corridor: 'FT185_SIMPANG_PULAI',
    landmark: 'Seksyen 42, Jalan Simpang Pulai–Cameron Highlands (FT185)',
    lat: 4.5608,
    lng: 101.3412,
  },
  {
    keywords: ['blue valley', 'kampung raja', 'kg raja'],
    corridorCode: 'FT185',
    corridor: 'FT185_SIMPANG_PULAI',
    landmark: 'Blue Valley / Kampung Raja (FT185)',
    lat: 4.576,
    lng: 101.416,
  },
  {
    keywords: ['pos slim', 'pos selim', 'pos terisu', 'simpang pulai', 'jalan pulai', 'seksyen 27', 'seksyen 43', 'seksyen 44'],
    corridorCode: 'FT185',
    corridor: 'FT185_SIMPANG_PULAI',
    landmark: 'Jalan Simpang Pulai–Cameron Highlands (FT185)',
    lat: 4.558,
    lng: 101.345,
  },
  {
    keywords: ['kuala woh'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Kuala Woh, Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.236,
    lng: 101.298,
  },
  {
    keywords: ['ringlet', 'habu', 'lata iskandar', 'tapah', 'batang padang', 'bomba tapah', 'ft59', 'ft059'],
    corridorCode: 'FT59',
    corridor: 'FT59_TAPAH',
    landmark: 'Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.332,
    lng: 101.328,
  },
  {
    keywords: ['sungai koyan', 'sg koyan', 'sg. koyan', 'betau', 'pos betau', 'ft102', 'lembah bertam', 'bertam valley'],
    corridorCode: 'FT102',
    corridor: 'FT102_SUNGAI_KOYAN',
    landmark: 'Jalan Sungai Koyan–Ringlet (FT102)',
    lat: 4.289,
    lng: 101.592,
  },
  {
    keywords: ['tanah rata', 'ipd cameron', 'hospital cameron'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Tanah Rata, Cameron Highlands',
    lat: 4.4692,
    lng: 101.3761,
  },
  {
    keywords: ['golden hills'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Golden Hills / Sungai Ruil, Cameron Highlands',
    lat: 4.482,
    lng: 101.3775,
  },
  {
    keywords: ['brinchang', 'mossy forest', 'gunung brinchang'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Brinchang, Cameron Highlands',
    lat: 4.4914,
    lng: 101.3889,
  },
  {
    keywords: ['kea farm'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Kea Farm, Cameron Highlands',
    lat: 4.5085,
    lng: 101.4095,
  },
  {
    keywords: ['tringkap', 'kuala terla'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Tringkap / Kuala Terla, Cameron Highlands',
    lat: 4.521,
    lng: 101.417,
  },
  {
    keywords: ['apm cameron', 'jkr cameron'],
    corridorCode: 'LOCAL',
    corridor: 'LOCAL',
    landmark: 'Brinchang / Tanah Rata Spine',
    lat: 4.4825,
    lng: 101.3845,
  },
];

const CORRIDOR_DEFAULTS: Record<
  CamGoCorridor | 'LOCAL',
  { code: NormalizedCorridorCode; label: string; lat: number; lng: number; altEn: string; altMs: string }
> = {
  FT185_GUA_MUSANG_LOJING: {
    code: 'FT185',
    label: 'Jalan Lojing–Gua Musang (FT185)',
    lat: 4.6215,
    lng: 101.4882,
    altEn: 'Use FT102 Sungai Koyan – Ringlet if heading from Kelantan / East Coast, or FT59 Tapah from the south.',
    altMs: 'Gunakan FT102 Sungai Koyan – Ringlet jika dari Kelantan / Pantai Timur, atau FT59 Tapah dari selatan.',
  },
  FT185_SIMPANG_PULAI: {
    code: 'FT185',
    label: 'Jalan Simpang Pulai–Cameron Highlands (FT185)',
    lat: 4.558,
    lng: 101.345,
    altEn: 'Use FT59 Tapah – Ringlet from PLUS Highway (note narrow bends) or FT102 Sungai Koyan.',
    altMs: 'Gunakan laluan FT59 Tapah – Ringlet dari Lebuhraya PLUS atau FT102 Sungai Koyan.',
  },
  FT59_TAPAH: {
    code: 'FT59',
    label: 'Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.332,
    lng: 101.328,
    altEn: 'Use FT185 Simpang Pulai – Cameron Highlands from PLUS Exit 137 for wider dual-lane access.',
    altMs: 'Gunakan laluan FT185 Simpang Pulai – Cameron Highlands dari Susur Keluar PLUS 137.',
  },
  FT102_SUNGAI_KOYAN: {
    code: 'FT102',
    label: 'Jalan Sungai Koyan–Ringlet (FT102)',
    lat: 4.289,
    lng: 101.592,
    altEn: 'Use FT185 Lojing – Gua Musang or FT59 Tapah – Ringlet depending on your origin.',
    altMs: 'Gunakan laluan FT185 Lojing – Gua Musang atau FT59 Tapah – Ringlet mengikut arah perjalanan.',
  },
  LOCAL: {
    code: 'LOCAL',
    label: 'Brinchang / Tanah Rata Spine',
    lat: 4.4825,
    lng: 101.3845,
    altEn: 'Plan interior transit outside peak Kea Farm Pasar Malam hours.',
    altMs: 'Rancang perjalanan di luar waktu puncak Pasar Malam Tapak Bazar MDCH Kea Farm.',
  },
};

let inFlightSyncPromise: Promise<FetchLiveWebHazardsResult> | null = null;
let skipServerHazardApi = false;
let rateLimitedUntilMs = 0;

function readPersistedRateLimitUntil(): number {
  if (typeof window === 'undefined') return rateLimitedUntilMs;
  try {
    const raw = localStorage.getItem(LOCAL_META_KEY);
    if (!raw) return rateLimitedUntilMs;
    const parsed = JSON.parse(raw);
    const persisted = Number(parsed?.rateLimitedUntilMs || 0);
    return Number.isFinite(persisted) ? Math.max(rateLimitedUntilMs, persisted) : rateLimitedUntilMs;
  } catch {
    return rateLimitedUntilMs;
  }
}

export function isServerHazardApiRateLimited(): boolean {
  return Date.now() < readPersistedRateLimitUntil();
}

export function markServerHazardApiRateLimited(retryAfterMs?: number): void {
  const waitMs =
    typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0
      ? Math.max(retryAfterMs, GLOBAL_COOLDOWN_MS)
      : GLOBAL_COOLDOWN_MS;
  rateLimitedUntilMs = Date.now() + waitMs;
  if (typeof window !== 'undefined') {
    try {
      const existingRaw = localStorage.getItem(LOCAL_META_KEY);
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      localStorage.setItem(
        LOCAL_META_KEY,
        JSON.stringify({ ...existing, rateLimitedUntilMs })
      );
    } catch {
      // ignore storage errors
    }
  }
}

export function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs) && dateMs > Date.now()) {
    return dateMs - Date.now();
  }
  return undefined;
}

export function isServerHazardApiSkipped(): boolean {
  return skipServerHazardApi;
}

export function markServerHazardApiSkipped(): void {
  skipServerHazardApi = true;
}

export function resetServerHazardApiSkipped(): void {
  skipServerHazardApi = false;
}

/**
 * Safely extracts a JSON array from Gemini output wrapped in ```json ... ``` fences or mixed prose.
 */
export function extractJsonArrayFromText(rawText: string): string {
  let cleaned = (rawText || '').trim();
  cleaned = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket <= firstBracket) {
    return '[]';
  }
  return cleaned.slice(firstBracket, lastBracket + 1);
}

function clampCoord(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Number(num.toFixed(6))));
}

function sanitizeHttpUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return '';
}

function normalizeCorridorDetail(rawCorridor: unknown, combinedText: string): CamGoCorridor | 'LOCAL' {
  const raw = String(rawCorridor || '').toUpperCase().trim();
  if (raw === 'FT185_SIMPANG_PULAI') return 'FT185_SIMPANG_PULAI';
  if (raw === 'FT185_GUA_MUSANG_LOJING' || raw === 'FT185_LOJING') return 'FT185_GUA_MUSANG_LOJING';
  if (raw === 'FT59_TAPAH' || raw === 'FT59' || raw === 'FT059') return 'FT59_TAPAH';
  if (raw === 'FT102_SUNGAI_KOYAN' || raw === 'FT102_SG_KOYAN' || raw === 'FT102') return 'FT102_SUNGAI_KOYAN';
  if (raw === 'LOCAL' || raw === 'INTERIOR') return 'LOCAL';

  const lower = combinedText.toLowerCase();
  if (lower.includes('lojing') || lower.includes('gua musang') || lower.includes('pos blau') || lower.includes('albarakah') || lower.includes('seksyen 84')) {
    return 'FT185_GUA_MUSANG_LOJING';
  }
  if (
    lower.includes('simpang pulai') ||
    lower.includes('jalan pulai') ||
    lower.includes('pos slim') ||
    lower.includes('pos selim') ||
    lower.includes('blue valley') ||
    lower.includes('kampung raja') ||
    lower.includes('seksyen 27') ||
    lower.includes('seksyen 42') ||
    lower.includes('seksyen 43') ||
    lower.includes('seksyen 44') ||
    raw === 'FT185'
  ) {
    return 'FT185_SIMPANG_PULAI';
  }
  if (
    lower.includes('sungai koyan') ||
    lower.includes('sg koyan') ||
    lower.includes('sg. koyan') ||
    lower.includes('ft102') ||
    lower.includes('betau') ||
    lower.includes('bertam valley')
  ) {
    return 'FT102_SUNGAI_KOYAN';
  }
  if (
    lower.includes('tapah') ||
    lower.includes('kuala woh') ||
    lower.includes('ft59') ||
    lower.includes('ft059') ||
    /\bbatu\s*\d{1,2}\b/i.test(lower) ||
    lower.includes('lata iskandar') ||
    lower.includes('ringlet') ||
    lower.includes('habu')
  ) {
    return 'FT59_TAPAH';
  }
  return 'LOCAL';
}

function toNormalizedCorridorCode(detail: CamGoCorridor | 'LOCAL'): NormalizedCorridorCode {
  return CORRIDOR_DEFAULTS[detail].code;
}

function inferCorridorStatus(
  rawCorridorStatus: unknown,
  rawLaneStatus: unknown,
  combinedText: string
): CorridorLaneState {
  const direct = String(rawCorridorStatus || '').toLowerCase().trim();
  if (
    direct === 'closed' ||
    direct === 'diversion' ||
    direct === 'single_lane' ||
    direct === 'caution' ||
    direct === 'monitored' ||
    direct === 'cleared'
  ) {
    return direct;
  }

  const lower = `${rawLaneStatus || ''} ${combinedText}`.toLowerCase();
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
    lower.includes('monsoon') ||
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

function normalizeHazardCategory(
  rawType: unknown,
  combinedText: string,
  corridorStatus?: CorridorLaneState
): {
  hazardType: NormalizedHazardCategory;
  legacyType: CamGoHazard['type'];
  firestoreType: CamgoHazard['type'];
} {
  const raw = String(rawType || '').toLowerCase().trim();
  const lower = `${raw} ${combinedText}`.toLowerCase();

  // Classify concrete incidents first so accidents, floods, fallen trees, and landslides are never downgraded to weather
  if (
    raw === 'accident' ||
    lower.includes('kemalangan') ||
    lower.includes('nahas') ||
    lower.includes('accident') ||
    lower.includes('crash') ||
    lower.includes('collision') ||
    lower.includes('terbabas') ||
    lower.includes('terbalik') ||
    lower.includes('bertembung')
  ) {
    return { hazardType: 'accident', legacyType: 'accident', firestoreType: 'accident' };
  }
  if (raw === 'fallen_tree' || lower.includes('pokok tumbang') || lower.includes('fallen tree')) {
    return { hazardType: 'fallen_tree', legacyType: 'flood_or_fallen_tree', firestoreType: 'fallen_tree' };
  }
  if (
    raw === 'landslide' ||
    lower.includes('tanah runtuh') ||
    lower.includes('landslide') ||
    lower.includes('gelongsor') ||
    lower.includes('rockfall') ||
    lower.includes('batu jatuh') ||
    lower.includes('cerun') ||
    lower.includes('mendap') ||
    lower.includes('sinkhole')
  ) {
    return { hazardType: 'landslide', legacyType: 'landslide', firestoreType: 'landslide' };
  }
  if (
    raw === 'flash_flood' ||
    raw === 'flood' ||
    lower.includes('banjir') ||
    lower.includes('flood') ||
    lower.includes('kepala air') ||
    lower.includes('lumpur')
  ) {
    return { hazardType: 'flash_flood', legacyType: 'flood_or_fallen_tree', firestoreType: 'flood' };
  }
  if (
    raw === 'road_closure' ||
    raw === 'closure' ||
    raw === 'roadblock' ||
    lower.includes('ditutup') ||
    lower.includes('closed') ||
    lower.includes('closure') ||
    corridorStatus === 'diversion'
  ) {
    return { hazardType: 'road_closure', legacyType: 'road_closure', firestoreType: 'road_closure' };
  }
  if (corridorStatus === 'monitored' || corridorStatus === 'caution') {
    return { hazardType: 'traffic_delay', legacyType: 'landslide', firestoreType: 'weather' };
  }
  if (raw === 'traffic_delay' || raw === 'sudden_congestion' || lower.includes('sesak') || lower.includes('congestion')) {
    return { hazardType: 'traffic_delay', legacyType: 'accident', firestoreType: 'sudden_congestion' };
  }
  return { hazardType: 'road_closure', legacyType: 'road_closure', firestoreType: 'road_closure' };
}

function normalizeSeverity(
  rawSev: unknown,
  hazardType: NormalizedHazardCategory,
  passableStatus: string,
  corridorStatus?: CorridorLaneState
): 'high' | 'medium' | 'low' {
  if (corridorStatus === 'closed') return 'high';
  if (corridorStatus === 'cleared') return 'low';

  const raw = String(rawSev || '').toLowerCase().trim();
  if (raw === 'high' || raw === 'critical') return 'high';
  if (raw === 'medium' || raw === 'moderate') return 'medium';

  if (corridorStatus === 'diversion' || corridorStatus === 'single_lane') return 'medium';

  const statusLower = passableStatus.toLowerCase();
  if (
    statusLower.includes('full_closure') ||
    statusLower.includes('closed to all') ||
    statusLower.includes('ditutup penuh')
  ) {
    return 'high';
  }
  if (
    hazardType === 'accident' ||
    hazardType === 'flash_flood' ||
    hazardType === 'landslide' ||
    hazardType === 'fallen_tree' ||
    statusLower.includes('contraflow') ||
    statusLower.includes('diversion') ||
    statusLower.includes('1 lane')
  ) {
    return 'medium';
  }
  if (corridorStatus === 'monitored' || corridorStatus === 'caution' || raw === 'low' || raw === 'advisory') {
    return 'low';
  }
  if (hazardType === 'road_closure') {
    return 'high';
  }
  return 'low';
}

function extractSectionToken(text: string): string | null {
  const batuMatch = text.match(/\bbatu\s*(\d{1,2})\b/i);
  if (batuMatch) {
    return `batu${batuMatch[1]}`;
  }
  const secMatch = text.match(/(?:seksyen|sec\.?|km)\s*(\d+(?:\.\d+)?)/i);
  if (!secMatch) return null;
  const num = secMatch[1].replace(/\./g, '-');
  const isKm = /^km/i.test(secMatch[0]);
  return `${isKm ? 'km' : 'sec'}${num}`;
}

function buildDeterministicSlug(
  corridorCode: NormalizedCorridorCode,
  hazardType: NormalizedHazardCategory,
  landmark: string,
  title: string
): string {
  const corridorSlug = corridorCode.toLowerCase();

  const sectionToken = extractSectionToken(`${landmark} ${title}`);
  if (sectionToken) {
    return `${corridorSlug}-${sectionToken}-${hazardType.replace(/_/g, '-')}`;
  }

  const slugWords = (landmark || title)
    .toLowerCase()
    .replace(/\b(ft185|ft59|ft102|local|cameron|highlands|jalan|road)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .filter(Boolean)
    .slice(0, 4)
    .join('-');

  if (slugWords) {
    return `${corridorSlug}-${slugWords}-${hazardType.replace(/_/g, '-')}`;
  }

  const basis = `${corridorCode}_${hazardType}_${title.toLowerCase().trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${corridorSlug}-${(hash >>> 0).toString(36)}-${hazardType.replace(/_/g, '-')}`;
}

function computeExpiresAtUnix(_type: NormalizedHazardCategory, nowMs: number): number {
  return nowMs + HAZARD_TTL_MS; // Strict 24-hour active TTL unless continuous
}

function formatPassableStatus(rawStatus: unknown, combinedText: string): string {
  const raw = String(rawStatus || '').trim();
  const lower = `${raw} ${combinedText}`.toLowerCase();

  if (raw === 'full_closure' || lower.includes('ditutup sepenuhnya') || lower.includes('closed to all')) {
    return 'Closed to all vehicles / Ditutup kepada semua kenderaan';
  }
  if (raw === 'single_lane_contraflow' || lower.includes('satu lorong') || lower.includes('contraflow') || lower.includes('1 lane')) {
    return '1 lane open / contraflow active';
  }
  if (raw === 'diversion_active' || lower.includes('lencongan') || lower.includes('diversion')) {
    return '1 lane open / diversion active';
  }
  if (raw === 'minor_delay') {
    return 'Passable with minor delay / Boleh dilalui dengan kelewatan ringan';
  }
  return raw || 'Check JKR / police traffic control on site';
}

function inferGeoFromText(text: string, fallbackDetail?: CamGoCorridor | 'LOCAL'): {
  corridorCode: NormalizedCorridorCode;
  corridor: CamGoCorridor | 'LOCAL';
  landmark: string;
  lat: number;
  lng: number;
} {
  const lower = text.toLowerCase();
  for (const rule of CORRIDOR_LANDMARK_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return {
        corridorCode: rule.corridorCode,
        corridor: rule.corridor,
        landmark: rule.landmark,
        lat: rule.lat,
        lng: rule.lng,
      };
    }
  }
  const corridor = fallbackDetail || normalizeCorridorDetail(undefined, text);
  const def = CORRIDOR_DEFAULTS[corridor];
  return {
    corridorCode: def.code,
    corridor,
    landmark: def.label,
    lat: def.lat,
    lng: def.lng,
  };
}

function containsDebunkedSignal(text: string): boolean {
  const lower = text.toLowerCase();
  return DEBUNKED_KEYWORDS.some((kw) => lower.includes(kw));
}

function parseHazardExpiryMs(expiresAt: unknown): number | null {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
    return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  }
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const asNum = Number(expiresAt);
    if (Number.isFinite(asNum)) {
      return asNum < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = Date.parse(expiresAt);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isDocActiveAndNonExpired(data: Record<string, any> | undefined, nowMs: number): boolean {
  if (!data) return false;
  if (data.status === 'cleared' || data.status === 'resolved' || data.active === false) return false;
  if (data.status !== 'active' && data.active !== true) return false;
  if (isContinuousHazardAlert(data)) return true;
  if (isStaleBatu22FullClosure(data, nowMs)) return false;
  const pubMs = getHazardPublicationMs(data);
  if (pubMs !== null && nowMs - pubMs >= HAZARD_TTL_MS) return false;
  if (data.expiresAt !== undefined && data.expiresAt !== null) {
    const expMs = parseHazardExpiryTimestampMs(data.expiresAt) ?? parseHazardExpiryMs(data.expiresAt);
    if (expMs !== null && expMs <= nowMs) return false;
  }
  return true;
}

async function hasAnyActiveNonExpiredHazards(): Promise<boolean> {
  const nowMs = Date.now();
  if (db) {
    try {
      const [activeSnap, statusSnap] = await Promise.all([
        getDocs(query(collection(db, CAMGO_HAZARDS_COLLECTION), where('active', '==', true))).catch(() => null),
        getDocs(query(collection(db, CAMGO_HAZARDS_COLLECTION), where('status', '==', 'active'))).catch(() => null),
      ]);

      const docs = [
        ...(activeSnap?.docs || []),
        ...(statusSnap?.docs || []),
      ];

      if (activeSnap !== null || statusSnap !== null) {
        return docs.some((d) => isDocActiveAndNonExpired(d.data(), nowMs));
      }
    } catch {
      // fallback to local active cache below
    }
  }

  return camgoHazardsService.getCachedActiveHazards().length > 0;
}

async function checkGlobalCooldown(): Promise<{
  inCooldown: boolean;
  lastSyncedAt: number;
  nextEligibleSyncAt: number;
}> {
  const now = Date.now();

  if (typeof window !== 'undefined') {
    try {
      const localRaw = localStorage.getItem(LOCAL_META_KEY);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        const ts = Number(parsed?.lastSyncedAt || 0);
        if (ts > 0 && now - ts < GLOBAL_COOLDOWN_MS) {
          return {
            inCooldown: true,
            lastSyncedAt: ts,
            nextEligibleSyncAt: ts + GLOBAL_COOLDOWN_MS,
          };
        }
      }
    } catch {
      // ignore local cache read errors
    }
  }

  if (db) {
    try {
      const snap = await getDoc(doc(db, SYNC_META_COLLECTION, SYNC_META_DOC_ID));
      if (snap.exists()) {
        const data = snap.data();
        const ts = Number(data?.lastSyncedAt || 0);
        if (ts > 0) {
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(LOCAL_META_KEY, JSON.stringify({ lastSyncedAt: ts }));
            } catch {
              // ignore
            }
          }
          if (now - ts < GLOBAL_COOLDOWN_MS) {
            return {
              inCooldown: true,
              lastSyncedAt: ts,
              nextEligibleSyncAt: ts + GLOBAL_COOLDOWN_MS,
            };
          }
        }
      }
    } catch {
      // ignore read errors on cooldown metadata
    }
  }

  return { inCooldown: false, lastSyncedAt: 0, nextEligibleSyncAt: now };
}

async function recordGlobalCooldownStamp(
  sourceUsed: 'gemini_search_grounding' | 'google_news_rss_fallback',
  syncedCount: number
): Promise<void> {
  const now = Date.now();
  const payload = {
    lastSyncedAt: now,
    lastSyncedIso: new Date(now).toISOString(),
    sourceUsed,
    syncedCount,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_META_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  if (db) {
    try {
      await setDoc(doc(db, SYNC_META_COLLECTION, SYNC_META_DOC_ID), payload, { merge: true });
    } catch {
      // ignore metadata write errors
    }
  }
}

interface RawGeminiHazardItem {
  id?: string;
  corridor?: string;
  corridorDetail?: string;
  corridorStatus?: CorridorLaneState;
  laneState?: CorridorLaneState;
  locationLabel?: string;
  hazardType?: string;
  type?: string;
  severity?: string;
  status?: string;
  titleEn?: string;
  titleBm?: string;
  titleMs?: string;
  title?: string;
  summaryEn?: string;
  summaryBm?: string;
  summaryMs?: string;
  summary?: string;
  landmark?: string;
  section?: string;
  laneStatus?: string;
  passableStatus?: string;
  alternativeRoute?: string;
  lat?: number;
  lng?: number;
  sourceName?: string;
  source?: string;
  sourceUrl?: string;
  reportedAt?: string;
  verified?: boolean;
  extractionMethod?: string;
}

async function safeFetchJson<T = any>(
  url: string,
  init?: RequestInit
): Promise<{ ok: true; data: T } | { ok: false; status: number; reason: string }> {
  try {
    const res = await fetch(url, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok) {
      if (res.status === 429) {
        markServerHazardApiRateLimited(parseRetryAfterMs(res.headers.get('retry-after')));
        return {
          ok: false,
          status: 429,
          reason: 'HTTP 429 (rate limited; backing off)',
        };
      }
      if (res.status === 404) {
        skipServerHazardApi = true;
      }
      return {
        ok: false,
        status: res.status,
        reason: `HTTP ${res.status}`,
      };
    }
    if (!contentType.includes('application/json')) {
      skipServerHazardApi = true;
      return {
        ok: false,
        status: res.status,
        reason: `Non-JSON response (${contentType || 'unknown'})`,
      };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      reason: err?.message || 'Network unavailable',
    };
  }
}

async function fetchUnifiedServerHazardFeed(): Promise<{
  items: RawGeminiHazardItem[];
  resolvedSlugs: string[];
  supersededCorridors: string[];
  sourceUsed: 'gemini_search_grounding' | 'google_news_rss_fallback';
  available: boolean;
  reason?: string;
}> {
  if (skipServerHazardApi || isServerHazardApiRateLimited()) {
    return {
      items: [],
      resolvedSlugs: [],
      supersededCorridors: [],
      sourceUsed: 'google_news_rss_fallback',
      available: false,
      reason: isServerHazardApiRateLimited()
        ? 'Server hazard API paused after HTTP 429'
        : 'Server hazard API skipped (circuit breaker open)',
    };
  }

  const result = await safeFetchJson<any>('/api/hazards?type=feed', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!result.ok) {
    return {
      items: [],
      resolvedSlugs: [],
      supersededCorridors: [],
      sourceUsed: 'google_news_rss_fallback',
      available: false,
      reason: result.reason,
    };
  }

  const responseData = result.data;
  const firstGroundingUrl = sanitizeHttpUrl(responseData?.firstGroundingUrl);

  let arrayItems: RawGeminiHazardItem[] = [];
  if (Array.isArray(responseData?.hazards)) {
    arrayItems = responseData.hazards;
  } else if (Array.isArray(responseData?.items)) {
    arrayItems = responseData.items;
  } else if (typeof responseData?.rawText === 'string' && responseData.rawText.trim()) {
    const jsonArrayStr = extractJsonArrayFromText(responseData.rawText);
    try {
      const parsed = JSON.parse(jsonArrayStr);
      if (Array.isArray(parsed)) arrayItems = parsed;
    } catch {
      arrayItems = [];
    }
  }

  const activeItems: RawGeminiHazardItem[] = [];
  const resolvedSlugs: string[] = Array.isArray(responseData?.resolvedSlugs)
    ? responseData.resolvedSlugs.filter((s: unknown): s is string => typeof s === 'string')
    : [];
  const supersededCorridors: string[] = Array.isArray(responseData?.supersededCorridors)
    ? responseData.supersededCorridors.filter((s: unknown): s is string => typeof s === 'string')
    : [];

  for (const item of arrayItems) {
    if (!item) continue;
    const textBlob = `${item.titleEn || ''} ${item.titleMs || ''} ${item.title || ''} ${item.summaryEn || ''} ${item.summaryMs || ''} ${item.summary || ''} ${item.passableStatus || ''}`;
    const cStatus = inferCorridorStatus(item.corridorStatus || item.laneState, item.laneStatus, textBlob);
    const isResolved =
      String(item.status || '').toLowerCase() === 'resolved' ||
      String(item.status || '').toLowerCase() === 'cleared' ||
      cStatus === 'cleared' ||
      containsDebunkedSignal(textBlob);

    if (isResolved) {
      if (item.id && typeof item.id === 'string') {
        resolvedSlugs.push(item.id.toLowerCase().replace(/[^a-z0-9-]+/g, '-'));
      }
      continue;
    }

    activeItems.push({
      ...item,
      corridorStatus: cStatus,
      laneState: cStatus,
      sourceUrl: sanitizeHttpUrl(item.sourceUrl) || firstGroundingUrl,
    });
  }

  const serverSource =
    responseData?.sourceUsed === 'google_news_rss_fallback'
      ? 'google_news_rss_fallback'
      : 'gemini_search_grounding';

  return {
    items: activeItems,
    resolvedSlugs,
    supersededCorridors,
    sourceUsed: serverSource,
    available: true,
  };
}

async function readExistingFirestoreCachedHazards(): Promise<CamgoHazard[]> {
  const nowMs = Date.now();
  const cachedMap = new Map<string, CamgoHazard>();

  for (const item of camgoHazardsService.getCachedActiveHazards()) {
    cachedMap.set(item.id, item);
  }

  if (db) {
    try {
      const [activeSnap, statusSnap] = await Promise.all([
        getDocs(query(collection(db, CAMGO_HAZARDS_COLLECTION), where('active', '==', true))).catch(() => null),
        getDocs(query(collection(db, CAMGO_HAZARDS_COLLECTION), where('status', '==', 'active'))).catch(() => null),
      ]);

      for (const docSnap of [...(activeSnap?.docs || []), ...(statusSnap?.docs || [])]) {
        const data = docSnap.data();
        if (isDocActiveAndNonExpired(data, nowMs)) {
          cachedMap.set(docSnap.id, { ...(data as CamgoHazard), id: docSnap.id });
        }
      }
    } catch {
      // silent fallback to local active cache
    }
  }

  return Array.from(cachedMap.values());
}

function toCamgoHazardRecord(
  raw: RawGeminiHazardItem,
  nowMs: number,
  sourceUsed: 'gemini_search_grounding' | 'google_news_rss_fallback'
): CamgoHazard | null {
  const titleEn = String(raw.titleEn || raw.title || raw.titleBm || raw.titleMs || '').trim().slice(0, 180);
  const titleBm = String(raw.titleBm || raw.titleMs || raw.title || raw.titleEn || '').trim().slice(0, 180);
  if (!titleEn && !titleBm) return null;

  // Enforce strict 72-hour lookback window on reportedAt
  if (raw.reportedAt) {
    const parsedMs = Date.parse(String(raw.reportedAt));
    if (!Number.isFinite(parsedMs) || nowMs - parsedMs > LOOKBACK_WINDOW_MS || parsedMs - nowMs > 3 * 60 * 60 * 1000) {
      return null;
    }
  } else {
    return null;
  }

  const combinedText = `${titleEn} ${titleBm} ${raw.summaryEn || ''} ${raw.summaryBm || ''} ${raw.summaryMs || ''} ${raw.locationLabel || ''} ${raw.landmark || ''} ${raw.section || ''} ${raw.passableStatus || ''}`;
  const inferredGeo = inferGeoFromText(combinedText);
  const corridorDetail = normalizeCorridorDetail(raw.corridorDetail || raw.corridor, combinedText) || inferredGeo.corridor;
  const corridor = toNormalizedCorridorCode(corridorDetail);
  const corridorDef = CORRIDOR_DEFAULTS[corridorDetail];
  const corridorStatus = inferCorridorStatus(raw.corridorStatus || raw.laneState, raw.laneStatus, combinedText);
  if (corridorStatus === 'cleared') return null;

  const { hazardType, firestoreType } = normalizeHazardCategory(raw.hazardType || raw.type, combinedText, corridorStatus);
  const locationLabel = String(
    raw.locationLabel || raw.landmark || raw.section || inferredGeo.landmark || corridorDef.label
  )
    .trim()
    .slice(0, 140);
  const passableStatus = formatPassableStatus(raw.laneStatus || raw.passableStatus, combinedText);
  const severity = normalizeSeverity(raw.severity, hazardType, passableStatus, corridorStatus);

  const summaryEn = String(
    raw.summaryEn || raw.summary || `${titleEn} (${passableStatus})`
  )
    .trim()
    .slice(0, 600);
  const summaryBm = String(
    raw.summaryBm || raw.summaryMs || raw.summary || `${titleBm} (${passableStatus})`
  )
    .trim()
    .slice(0, 600);

  const alternativeRoute = String(raw.alternativeRoute || corridorDef.altEn).trim().slice(0, 260);
  const sourceName = String(raw.source || raw.sourceName || 'JKR / Malaysian News').trim().slice(0, 100);
  const sourceUrl = sanitizeHttpUrl(raw.sourceUrl);

  const lat = clampCoord(raw.lat, 4.05, 4.95, inferredGeo.lat || corridorDef.lat);
  const lng = clampCoord(raw.lng, 101.05, 101.95, inferredGeo.lng || corridorDef.lng);

  const reportedAt = new Date(Date.parse(String(raw.reportedAt))).toISOString();
  const expiresAt = computeExpiresAtUnix(hazardType, nowMs);

  const slug =
    raw.id && /^[a-z0-9-]{6,70}$/i.test(raw.id.trim())
      ? raw.id.trim().toLowerCase()
      : buildDeterministicSlug(corridor, hazardType, locationLabel, titleEn || titleBm);

  const nowIso = new Date(nowMs).toISOString();
  const resolvedVerified =
    typeof raw.verified === 'boolean'
      ? raw.verified
      : sourceUsed === 'gemini_search_grounding' || raw.extractionMethod === 'web_search_grounding';

  return {
    id: slug,
    corridor,
    corridorDetail,
    corridorStatus,
    laneState: corridorStatus,
    locationLabel,
    hazardType,
    type: firestoreType,
    severity,
    titleEn: titleEn || titleBm,
    titleBm: titleBm || titleEn,
    titleMs: titleBm || titleEn,
    summaryEn,
    summaryBm,
    summaryMs: summaryBm,
    landmark: locationLabel,
    passableStatus,
    alternativeRoute,
    lat,
    lng,
    sourceName,
    sourceUrl,
    reportedAt,
    expiresAt,
    verified: resolvedVerified,

    // Existing CamgoHazard UI & Firestore rule compatibility fields
    title: titleEn || titleBm,
    summary: summaryEn,
    description: `${summaryEn}${passableStatus ? ` | Status: ${passableStatus}` : ''}`,
    descriptionBm: `${summaryBm}${passableStatus ? ` | Status: ${passableStatus}` : ''}`,
    location: locationLabel,
    source: sourceName,
    verifiedBy: 'web_search',
    extractionMethod:
      raw.extractionMethod === 'google_news_rss_fallback'
        ? 'google_news_rss_fallback'
        : sourceUsed === 'gemini_search_grounding'
        ? 'web_search_grounding'
        : 'google_news_rss_fallback',
    active: true,
    status: 'active',
    stillThereVotes: 0,
    clearedVotes: 0,
    timestamp: reportedAt,
    updatedAt: nowIso,
  };
}

async function runLiveHazardSync(options: WebHazardSyncOptions = {}): Promise<FetchLiveWebHazardsResult> {
  if (isServerHazardApiRateLimited()) {
    const cachedHazards = await readExistingFirestoreCachedHazards();
    return {
      syncedCount: 0,
      resolvedCount: 0,
      hazards: cachedHazards,
      firestoreSynced: false,
      sourceUsed: 'cooldown_cache',
      skippedDueToCooldown: true,
      nextEligibleSyncAt: readPersistedRateLimitUntil(),
      warning: 'Rate limit active (HTTP 429 backoff)',
    };
  }

  if (options.force) {
    resetServerHazardApiSkipped();
  } else {
    const cooldown = await checkGlobalCooldown();
    if (cooldown.inCooldown) {
      const hasActiveHazards = await hasAnyActiveNonExpiredHazards();
      if (hasActiveHazards) {
        const cachedWeb = camgoHazardsService
          .getCachedActiveHazards()
          .filter((h) => h.verifiedBy === 'web_search');
        return {
          syncedCount: 0,
          resolvedCount: 0,
          hazards: cachedWeb,
          firestoreSynced: false,
          sourceUsed: 'cooldown_cache',
          skippedDueToCooldown: true,
          nextEligibleSyncAt: cooldown.nextEligibleSyncAt,
        };
      }
    }
  }

  // Single unified request to GET /api/hazards?type=feed (protected by skipServerHazardApi circuit breaker)
  const feedResult = await fetchUnifiedServerHazardFeed();
  if (!feedResult.available) {
    const cachedHazards = await readExistingFirestoreCachedHazards();
    return {
      syncedCount: cachedHazards.length,
      resolvedCount: 0,
      hazards: cachedHazards,
      firestoreSynced: Boolean(db),
      sourceUsed: 'firestore_cache',
      skippedDueToCooldown: false,
      nextEligibleSyncAt: Date.now() + GLOBAL_COOLDOWN_MS,
      warning: feedResult.reason,
    };
  }

  const sourceUsed = feedResult.sourceUsed;
  const rawItems = feedResult.items;
  const resolvedSlugs = feedResult.resolvedSlugs;
  const supersededCorridors = new Set<string>(feedResult.supersededCorridors || []);
  let fallbackWarning: string | undefined;

  const nowMs = Date.now();
  const dedupMap = new Map<string, CamgoHazard>();

  for (const item of rawItems) {
    const mapped = toCamgoHazardRecord(item, nowMs, sourceUsed);
    if (!mapped) continue;
    if (mapped.corridorStatus && mapped.corridorStatus !== 'closed' && mapped.corridorDetail) {
      supersededCorridors.add(mapped.corridorDetail);
    }
    dedupMap.set(mapped.id, mapped);
  }

  // Mark any explicitly debunked/resolved deterministic slugs or superseded corridor closures as cleared
  let resolvedCount = 0;
  resolvedCount += await camgoHazardsService.clearStaleCorridorClosures(Array.from(supersededCorridors));
  if (db && resolvedSlugs.length > 0) {
    for (const slug of resolvedSlugs) {
      try {
        const ref = doc(db, CAMGO_HAZARDS_COLLECTION, slug);
        const existingSnap = await getDoc(ref).catch(() => null);
        if (existingSnap?.exists()) {
          await updateDoc(ref, {
            status: 'cleared',
            active: false,
            clearedAt: new Date(nowMs).toISOString(),
            updatedAt: new Date(nowMs).toISOString(),
          });
          resolvedCount++;
        }
      } catch {
        // ignore if doc does not exist or permission denied
      }
    }
  }

  const hazardsToSync = Array.from(dedupMap.values());
  let firestoreWriteSucceeded = false;

  for (const hazard of hazardsToSync) {
    if (db) {
      try {
        const ref = doc(db, CAMGO_HAZARDS_COLLECTION, hazard.id);
        const existingSnap = await getDoc(ref).catch(() => null);
        const existingData = existingSnap?.exists() ? existingSnap.data() : undefined;

        const mergedDoc = Object.fromEntries(
          Object.entries({
            ...hazard,
            stillThereVotes:
              typeof existingData?.stillThereVotes === 'number' ? existingData.stillThereVotes : 0,
            clearedVotes:
              typeof existingData?.clearedVotes === 'number' ? existingData.clearedVotes : 0,
            timestamp: typeof existingData?.timestamp === 'string' ? existingData.timestamp : hazard.reportedAt,
          }).filter(([_, v]) => v !== undefined && v !== null)
        );

        await setDoc(ref, mergedDoc, { merge: true });
        firestoreWriteSucceeded = true;
      } catch (err) {
        console.warn('[webHazardFetcher] Firestore merge failed, updating local cache:', err);
      }
    }
    await camgoHazardsService.upsertActiveHazard(hazard);
  }

  await recordGlobalCooldownStamp(sourceUsed, hazardsToSync.length);

  return {
    syncedCount: hazardsToSync.length,
    resolvedCount,
    hazards: hazardsToSync,
    firestoreSynced: firestoreWriteSucceeded,
    sourceUsed,
    skippedDueToCooldown: false,
    nextEligibleSyncAt: nowMs + GLOBAL_COOLDOWN_MS,
    warning: fallbackWarning,
  };
}

export async function fetchLiveWebHazards(
  options: WebHazardSyncOptions = {}
): Promise<FetchLiveWebHazardsResult> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = runLiveHazardSync(options).finally(() => {
    inFlightSyncPromise = null;
  });

  return inFlightSyncPromise;
}
