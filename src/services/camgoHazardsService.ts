import { db } from '../lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
} from 'firebase/firestore';
import { CamgoHazard, CorridorLaneState } from '../types';
import {
  CLEARED_VOTE_EXPIRY_THRESHOLD,
  HAZARD_AUTO_EXPIRY_MS,
  applyHazardConsensusVote,
  getHazardPublicationMs,
  isContinuousHazardAlert,
  parseHazardExpiryTimestampMs,
} from '../utils/highlandLogic';
import { getFirebaseAuthHeaders } from '../utils/adminAuth';
import { extractHazardImages } from '../utils/safeMedia';

export { CLEARED_VOTE_EXPIRY_THRESHOLD, applyHazardConsensusVote };

export const CAMGO_HAZARDS_COLLECTION = 'camgo_hazards';
const LOCAL_STORAGE_HAZARDS_KEY = 'camgo_hazards_geo_v1';
const LOCAL_USER_VOTES_KEY = 'camgo_hazard_user_votes_v1';
const LOCAL_CLEARED_BASELINES_KEY = 'camgo_cleared_baseline_hazards_v1';
const BASELINE_TTL_MS = HAZARD_AUTO_EXPIRY_MS;

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.warn('[Firestore camgo_hazards]', JSON.stringify(errInfo));
}

function parseExpiryMs(expiresAt: unknown): number | null {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
    return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  }
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const asNum = Number(expiresAt);
    if (Number.isFinite(asNum)) {
      return asNum < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = new Date(expiresAt).getTime();
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function isStaleBatu22FullClosure(h: any, nowMs = Date.now()): boolean {
  if (!h || h.id === 'ft59-tapah-monsoon-watch') return false;
  const blob = `${h.id || ''} ${h.title || ''} ${h.titleEn || ''} ${h.titleBm || ''} ${h.location || ''} ${h.locationLabel || ''} ${h.passableStatus || ''}`.toLowerCase();
  const mentionsBatu22 = /\bbatu[\s-]*22\b/.test(blob);
  if (!mentionsBatu22) return false;
  const looksLikeClosure =
    h.corridorStatus === 'closed' ||
    h.type === 'road_closure' ||
    h.type === 'closure' ||
    blob.includes('closed') ||
    blob.includes('ditutup') ||
    blob.includes('full_closure');
  if (!looksLikeClosure) return false;
  const ts = Date.parse(String(h.reportedAt || h.timestamp || h.updatedAt || ''));
  // Any Batu 22 closure older than 72h (including earlier November 2026 incidents) is stale and superseded
  if (!Number.isFinite(ts) || nowMs - ts > 72 * 60 * 60 * 1000 || new Date(ts).getMonth() === 10) {
    return true;
  }
  return false;
}

function isHazardActive(h: any, nowMs = Date.now()): boolean {
  if (!h) return false;
  if (h.status === 'cleared' || h.status === 'resolved' || h.active === false) return false;
  if (h.corridorStatus === 'cleared' || h.laneState === 'cleared') return false;
  if (h.status !== 'active' && h.active !== true) return false;

  // Continuous / ongoing hazards stay active indefinitely until manually cleared or resolved
  if (isContinuousHazardAlert(h)) return true;

  if (isStaleBatu22FullClosure(h, nowMs)) return false;

  const pubMs = getHazardPublicationMs(h);
  if (pubMs !== null && nowMs - pubMs >= BASELINE_TTL_MS) return false;

  if (h.expiresAt !== undefined && h.expiresAt !== null) {
    const expMs = parseHazardExpiryTimestampMs(h.expiresAt) ?? parseExpiryMs(h.expiresAt);
    if (expMs !== null && expMs <= nowMs) return false;
  }
  return true;
}

function inferNormalizedCorridorStatus(raw: any): CorridorLaneState | undefined {
  const direct = String(raw?.corridorStatus || raw?.laneState || '').toLowerCase().trim();
  if (
    direct === 'closed' ||
    direct === 'diversion' ||
    direct === 'single_lane' ||
    direct === 'caution' ||
    direct === 'monitored' ||
    direct === 'cleared'
  ) {
    return direct as CorridorLaneState;
  }
  const blob = `${raw?.passableStatus || ''} ${raw?.title || ''} ${raw?.description || ''}`.toLowerCase();
  if (blob.includes('lencongan') || blob.includes('diversion')) return 'diversion';
  if (blob.includes('satu lorong') || blob.includes('1 lane') || blob.includes('contraflow')) return 'single_lane';
  if (blob.includes('pemantauan cerun') || blob.includes('slope monitoring') || blob.includes('water runoff')) return 'monitored';
  if (blob.includes('monsoon') || blob.includes('caution') || blob.includes('berhati-hati')) return 'caution';
  if (blob.includes('closed to all') || blob.includes('ditutup sepenuhnya') || raw?.type === 'road_closure') return 'closed';
  return undefined;
}

function coerceTimestampIso(raw: unknown): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return new Date(raw < 1e12 ? raw * 1000 : raw).toISOString();
  }
  if (typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      return new Date(secs * 1000).toISOString();
    }
  }
  return undefined;
}

function normalizeHazardRecord(raw: any, id?: string): CamgoHazard {
  const status: 'active' | 'cleared' | 'pending' =
    raw.status || (raw.active === true ? 'active' : 'cleared');
  const titleEn = raw.titleEn || raw.title || raw.titleMs || raw.titleBm || '';
  const titleMs = raw.titleMs || raw.titleBm || raw.title || raw.titleEn || '';
  const summaryEn = raw.summaryEn || raw.summary || raw.description || titleEn;
  const summaryMs = raw.summaryMs || raw.descriptionBm || raw.description || raw.summary || titleMs;
  const corridorStatus = inferNormalizedCorridorStatus(raw);
  const reportedAtIso = coerceTimestampIso(raw.reportedAt);
  const createdAtIso = coerceTimestampIso(raw.createdAt);
  const updatedAtIso = coerceTimestampIso(raw.updatedAt);
  const timestampIso =
    coerceTimestampIso(raw.timestamp) || reportedAtIso || createdAtIso || updatedAtIso || new Date().toISOString();

  const normalizedImages = extractHazardImages(raw);
  const primaryImageUrl = normalizedImages[0];

  return {
    ...raw,
    id: id || raw.id,
    title: raw.title || titleEn,
    titleBm: raw.titleBm || titleMs,
    titleEn,
    titleMs,
    description: raw.description || summaryEn,
    descriptionBm: raw.descriptionBm || summaryMs,
    summary: raw.summary || summaryEn,
    summaryEn,
    summaryBm: raw.summaryBm || summaryMs,
    summaryMs,
    locationLabel: raw.locationLabel || raw.landmark || raw.location || '',
    location: raw.location || raw.locationLabel || raw.landmark || raw.corridor || 'Cameron Highlands',
    landmark: raw.landmark || raw.locationLabel || raw.location || '',
    source: raw.source || raw.sourceName || 'CamGo Live',
    sourceName: raw.sourceName || raw.source || 'CamGo Live',
    corridorStatus,
    laneState: corridorStatus,
    verified: typeof raw.verified === 'boolean' ? raw.verified : Boolean(raw.verifiedBy === 'admin' || raw.verifiedBy === 'web_search'),
    status,
    active: raw.active !== undefined ? Boolean(raw.active) : status === 'active',
    stillThereVotes: typeof raw.stillThereVotes === 'number' ? raw.stillThereVotes : 0,
    clearedVotes: typeof raw.clearedVotes === 'number' ? raw.clearedVotes : 0,
    ...(primaryImageUrl ? { imageUrl: primaryImageUrl } : {}),
    ...(normalizedImages.length > 1 || Array.isArray(raw.images) ? { images: normalizedImages } : {}),
    ...(reportedAtIso ? { reportedAt: reportedAtIso } : {}),
    ...(createdAtIso ? { createdAt: createdAtIso } : {}),
    ...(updatedAtIso ? { updatedAt: updatedAtIso } : {}),
    timestamp: timestampIso,
  } as CamgoHazard;
}

function normalizeTextToken(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeHazardCorridorKey(corridor?: string): string {
  const raw = String(corridor || '').toLowerCase().trim();
  if (!raw) return 'local';
  if (raw.includes('185') || raw.includes('simpang') || raw.includes('pulai') || raw.includes('lojing') || raw.includes('gua_musang')) {
    return raw.includes('lojing') || raw.includes('gua') ? 'ft185_lojing' : 'ft185_simpang_pulai';
  }
  if (raw.includes('59') || raw.includes('tapah')) return 'ft59';
  if (raw.includes('102') || raw.includes('koyan')) return 'ft102';
  if (raw.includes('central') || raw.includes('local') || raw.includes('brinchang') || raw.includes('tanah')) return 'local';
  return raw;
}

function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getCanonicalIncidentKind(h: CamgoHazard): string {
  return String(h.hazardType || h.type || 'other').toLowerCase().trim();
}

export function areHazardsDuplicate(a: CamgoHazard, b: CamgoHazard): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;

  const corrA = normalizeHazardCorridorKey(a.corridorDetail || a.corridor);
  const corrB = normalizeHazardCorridorKey(b.corridorDetail || b.corridor);
  if (corrA !== corrB) return false;

  const kindA = getCanonicalIncidentKind(a);
  const kindB = getCanonicalIncidentKind(b);
  if (kindA !== kindB) return false;

  const titleA = normalizeTextToken(a.titleEn || a.title);
  const titleB = normalizeTextToken(b.titleEn || b.title);
  if (titleA && titleB && titleA === titleB) return true;

  const locA = normalizeTextToken(a.locationLabel || a.landmark || a.location);
  const locB = normalizeTextToken(b.locationLabel || b.landmark || b.location);
  if (locA && locB && locA === locB) return true;

  const latA = Number(a.lat);
  const lngA = Number(a.lng);
  const latB = Number(b.lat);
  const lngB = Number(b.lng);
  if (
    Number.isFinite(latA) &&
    Number.isFinite(lngA) &&
    Number.isFinite(latB) &&
    Number.isFinite(lngB) &&
    haversineDistanceKm(latA, lngA, latB, lngB) <= 0.45
  ) {
    return true;
  }

  return false;
}

export function findMatchingActiveHazard(
  candidate: CamgoHazard,
  existingList: CamgoHazard[]
): CamgoHazard | null {
  for (const item of existingList) {
    if (!item || item.status === 'cleared' || item.active === false) continue;
    if (areHazardsDuplicate(candidate, item)) {
      return item;
    }
  }
  return null;
}

export function deduplicateHazards(hazards: CamgoHazard[]): CamgoHazard[] {
  const result: CamgoHazard[] = [];
  for (const h of hazards) {
    if (!h) continue;
    const dupIndex = result.findIndex((existing) => areHazardsDuplicate(existing, h));
    if (dupIndex === -1) {
      result.push(h);
    } else {
      const existing = result[dupIndex];
      const existingScore = (existing.verified ? 2 : 0) + (existing.stillThereVotes || 0);
      const nextScore = (h.verified ? 2 : 0) + (h.stillThereVotes || 0);
      if (nextScore > existingScore) {
        result[dupIndex] = h;
      }
    }
  }
  return result;
}

export function buildAuthoritativeCorridorNotices(nowMs = Date.now()): CamgoHazard[] {
  const isoNow = new Date(nowMs).toISOString();
  const exp = nowMs + BASELINE_TTL_MS;
  return [
    {
      id: 'ft185-sec84-15-lojing-diversion',
      title: 'FT185 Lojing–Gua Musang Open via Diversion at Section 84.15',
      titleEn: 'FT185 Lojing–Gua Musang Open via Diversion at Section 84.15',
      titleBm: 'FT185 Lojing–Gua Musang Dibuka Melalui Lencongan di Seksyen 84.15',
      titleMs: 'FT185 Lojing–Gua Musang Dibuka Melalui Lencongan di Seksyen 84.15',
      summary:
        'Following the Nov 21 landslide that closed lanes toward Cameron Highlands near Yayasan Albarakah (Section 84.15), Kelantan JKR confirmed the route remains accessible via a diversion.',
      summaryEn:
        'Following the Nov 21 landslide that closed lanes toward Cameron Highlands near Yayasan Albarakah (Section 84.15), Kelantan JKR confirmed the route remains accessible via a diversion.',
      summaryBm:
        'Susulan tanah runtuh 21 Nov yang menutup laluan ke arah Cameron Highlands berhampiran Yayasan Albarakah (Seksyen 84.15), JKR Kelantan mengesahkan laluan kekal boleh dilalui melalui lencongan.',
      summaryMs:
        'Susulan tanah runtuh 21 Nov yang menutup laluan ke arah Cameron Highlands berhampiran Yayasan Albarakah (Seksyen 84.15), JKR Kelantan mengesahkan laluan kekal boleh dilalui melalui lencongan.',
      description:
        'Following the Nov 21 landslide that closed lanes toward Cameron Highlands near Yayasan Albarakah (Section 84.15), Kelantan JKR confirmed the route remains accessible via a diversion.',
      descriptionBm:
        'Susulan tanah runtuh 21 Nov yang menutup laluan ke arah Cameron Highlands berhampiran Yayasan Albarakah (Seksyen 84.15), JKR Kelantan mengesahkan laluan kekal boleh dilalui melalui lencongan.',
      type: 'roadblock',
      corridor: 'FT185_GUA_MUSANG_LOJING',
      corridorDetail: 'FT185_GUA_MUSANG_LOJING',
      corridorStatus: 'diversion',
      laneState: 'diversion',
      severity: 'moderate',
      location: 'Section 84.15 (near Yayasan Albarakah), FT185 Lojing–Gua Musang',
      locationLabel: 'Section 84.15 (near Yayasan Albarakah), FT185 Lojing–Gua Musang',
      landmark: 'Section 84.15 (near Yayasan Albarakah)',
      passableStatus: 'Accessible via diversion / Boleh dilalui melalui lencongan',
      alternativeRoute: 'Follow on-site JKR diversion at Section 84.15 or use FT102 Sungai Koyan–Ringlet',
      lat: 4.6215,
      lng: 101.4882,
      source: 'JKR Kelantan',
      sourceName: 'JKR Kelantan',
      sourceUrl: 'https://bencanaalam.jkr.gov.my',
      verified: true,
      verifiedBy: 'admin',
      status: 'active',
      active: true,
      stillThereVotes: 0,
      clearedVotes: 0,
      reportedAt: isoNow,
      timestamp: isoNow,
      updatedAt: isoNow,
      expiresAt: exp,
    },
    {
      id: 'ft59-tapah-monsoon-watch',
      title: 'FT59 Tapah–Cameron Highlands Passable (Monsoon & Slope Watch)',
      titleEn: 'FT59 Tapah–Cameron Highlands Passable (Monsoon & Slope Watch)',
      titleBm: 'FT59 Tapah–Cameron Highlands Boleh Dilalui (Pemantauan Monsun & Cerun)',
      titleMs: 'FT59 Tapah–Cameron Highlands Boleh Dilalui (Pemantauan Monsun & Cerun)',
      summary:
        'Earlier Nov 2026 Batu 22 landslide/fallen tree closures are cleared. Route is passable with single-lane & monsoon caution advisories during heavy rain and slope clearing.',
      summaryEn:
        'Earlier Nov 2026 Batu 22 landslide/fallen tree closures are cleared. Route is passable with single-lane & monsoon caution advisories during heavy rain and slope clearing.',
      summaryBm:
        'Penutupan terdahulu Nov 2026 di Batu 22 telah dibuka semula. Laluan boleh dilalui dengan amaran berhati-hati dan kawalan satu lorong semasa hujan lebat atau pembersihan cerun.',
      summaryMs:
        'Penutupan terdahulu Nov 2026 di Batu 22 telah dibuka semula. Laluan boleh dilalui dengan amaran berhati-hati dan kawalan satu lorong semasa hujan lebat atau pembersihan cerun.',
      description:
        'Earlier Nov 2026 Batu 22 landslide/fallen tree closures are cleared. Route is passable with single-lane & monsoon caution advisories during heavy rain and slope clearing.',
      descriptionBm:
        'Penutupan terdahulu Nov 2026 di Batu 22 telah dibuka semula. Laluan boleh dilalui dengan amaran berhati-hati dan kawalan satu lorong semasa hujan lebat atau pembersihan cerun.',
      type: 'weather',
      corridor: 'FT59_TAPAH',
      corridorDetail: 'FT59_TAPAH',
      corridorStatus: 'caution',
      laneState: 'caution',
      severity: 'low',
      location: 'Jalan Tapah–Cameron Highlands (FT59, Batu 14–26 incl. Batu 22)',
      locationLabel: 'Jalan Tapah–Cameron Highlands (FT59)',
      landmark: 'Batu 22 / Lata Iskandar Corridor (FT59)',
      passableStatus: 'Passable with caution / Monsoon watch (Not closed)',
      alternativeRoute: 'Use FT185 Simpang Pulai for wider dual-lane climbing during heavy afternoon rain',
      lat: 4.355,
      lng: 101.334,
      source: 'JKR Batang Padang',
      sourceName: 'JKR Batang Padang',
      sourceUrl: 'https://bencanaalam.jkr.gov.my',
      verified: true,
      verifiedBy: 'admin',
      status: 'active',
      active: true,
      stillThereVotes: 0,
      clearedVotes: 0,
      reportedAt: isoNow,
      timestamp: isoNow,
      updatedAt: isoNow,
      expiresAt: exp,
    },
    {
      id: 'ft185-sp-sec42-slope-watch',
      title: 'FT185 Simpang Pulai Passable — Active Slope & Runoff Monitoring (Sec 42)',
      titleEn: 'FT185 Simpang Pulai Passable — Active Slope & Runoff Monitoring (Sec 42)',
      titleBm: 'FT185 Simpang Pulai Selamat Dilalui — Pemantauan Cerun Aktif (Seksyen 42)',
      titleMs: 'FT185 Simpang Pulai Selamat Dilalui — Pemantauan Cerun Aktif (Seksyen 42)',
      summary:
        'Authorities confirmed FT185 Simpang Pulai–Cameron Highlands remains open and passable following hillside water runoff checks near Section 42; active slope/monsoon monitoring is ongoing.',
      summaryEn:
        'Authorities confirmed FT185 Simpang Pulai–Cameron Highlands remains open and passable following hillside water runoff checks near Section 42; active slope/monsoon monitoring is ongoing.',
      summaryBm:
        'Pihak berkuasa mengesahkan FT185 Simpang Pulai–Cameron Highlands kekal dibuka dan selamat dilalui susulan semakan aliran air bukit di Seksyen 42; pemantauan cerun & monsun diteruskan.',
      summaryMs:
        'Pihak berkuasa mengesahkan FT185 Simpang Pulai–Cameron Highlands kekal dibuka dan selamat dilalui susulan semakan aliran air bukit di Seksyen 42; pemantauan cerun & monsun diteruskan.',
      description:
        'Authorities confirmed FT185 Simpang Pulai–Cameron Highlands remains open and passable following hillside water runoff checks near Section 42; active slope/monsoon monitoring is ongoing.',
      descriptionBm:
        'Pihak berkuasa mengesahkan FT185 Simpang Pulai–Cameron Highlands kekal dibuka dan selamat dilalui susulan semakan aliran air bukit di Seksyen 42; pemantauan cerun & monsun diteruskan.',
      type: 'weather',
      corridor: 'FT185_SIMPANG_PULAI',
      corridorDetail: 'FT185_SIMPANG_PULAI',
      corridorStatus: 'monitored',
      laneState: 'monitored',
      severity: 'low',
      location: 'Section 42, Jalan Simpang Pulai–Cameron Highlands (FT185)',
      locationLabel: 'Section 42, FT185 Simpang Pulai–Cameron Highlands',
      landmark: 'Section 42 Slope & Runoff Watch (FT185)',
      passableStatus: 'Passable — Active JKR slope & monsoon monitoring',
      alternativeRoute: 'Open to all vehicles; drive carefully during heavy rain',
      lat: 4.5608,
      lng: 101.3412,
      source: 'JKR Perak / Cameron Highlands',
      sourceName: 'JKR Perak / Cameron Highlands',
      sourceUrl: 'https://bencanaalam.jkr.gov.my',
      verified: true,
      verifiedBy: 'admin',
      status: 'active',
      active: true,
      stillThereVotes: 0,
      clearedVotes: 0,
      reportedAt: isoNow,
      timestamp: isoNow,
      updatedAt: isoNow,
      expiresAt: exp,
    },
  ];
}

function getClearedBaselineIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(LOCAL_CLEARED_BASELINES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function markBaselineCleared(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const set = getClearedBaselineIds();
    set.add(id);
    localStorage.setItem(LOCAL_CLEARED_BASELINES_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function readLocalHazards(): CamgoHazard[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_HAZARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const nowMs = Date.now();
    return Array.isArray(parsed)
      ? parsed.filter((h) => isHazardActive(h, nowMs)).map((h) => normalizeHazardRecord(h))
      : [];
  } catch {
    return [];
  }
}

function writeLocalHazards(hazards: CamgoHazard[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_HAZARDS_KEY, JSON.stringify(hazards));
    window.dispatchEvent(new CustomEvent('camgo-hazards-updated', { detail: hazards }));
  } catch {
    // ignore quota errors
  }
}

export function getUserVoteHistory(): Record<string, 'still_there' | 'cleared'> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_USER_VOTES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function recordUserVote(hazardId: string, vote: 'still_there' | 'cleared'): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = getUserVoteHistory();
    prev[hazardId] = vote;
    localStorage.setItem(LOCAL_USER_VOTES_KEY, JSON.stringify(prev));
  } catch {
    // ignore
  }
}

class CamgoHazardsService {
  private memoryCache: CamgoHazard[] = [];

  constructor() {
    this.memoryCache = this.withAuthoritativeBaselines(readLocalHazards());
  }

  private withAuthoritativeBaselines(list: CamgoHazard[]): CamgoHazard[] {
    const nowMs = Date.now();
    const clearedBaselines = getClearedBaselineIds();
    const cleaned = list.filter((h) => isHazardActive(h, nowMs));
    const byId = new Map<string, CamgoHazard>(cleaned.map((h) => [h.id, h]));

    // Track corridors that already have a live non-baseline active alert
    const liveCorridors = new Set<string>();
    for (const h of cleaned) {
      if (
        h.id !== 'ft185-sec84-15-lojing-diversion' &&
        h.id !== 'ft59-tapah-monsoon-watch' &&
        h.id !== 'ft185-sp-sec42-slope-watch' &&
        h.corridor
      ) {
        liveCorridors.add(String(h.corridor));
      }
    }

    for (const baseline of buildAuthoritativeCorridorNotices(nowMs)) {
      if (clearedBaselines.has(baseline.id)) continue;
      if (byId.has(baseline.id)) continue;
      // Do not re-add baseline caution if a live alert for the exact corridor already exists
      if (baseline.corridor && liveCorridors.has(String(baseline.corridor))) continue;
      byId.set(baseline.id, baseline);
    }

    return Array.from(byId.values()).sort(
      (a, b) =>
        new Date(b.updatedAt || b.timestamp).getTime() -
        new Date(a.updatedAt || a.timestamp).getTime()
    );
  }

  public getCachedActiveHazards(): CamgoHazard[] {
    const nowMs = Date.now();
    if (this.memoryCache.length > 0) {
      return deduplicateHazards(
        this.withAuthoritativeBaselines(this.memoryCache.filter((h) => isHazardActive(h, nowMs)))
      );
    }
    return deduplicateHazards(this.withAuthoritativeBaselines(readLocalHazards()));
  }

  public findDuplicateActiveHazard(candidate: CamgoHazard): CamgoHazard | null {
    return findMatchingActiveHazard(candidate, this.getCachedActiveHazards());
  }

  private activeHazardSubscribers = new Set<(hazards: CamgoHazard[]) => void>();
  private sharedUnsubStatusQuery: (() => void) | null = null;
  private sharedUnsubActiveQuery: (() => void) | null = null;
  private sharedStatusMap = new Map<string, CamgoHazard>();
  private sharedActiveMap = new Map<string, CamgoHazard>();
  private sharedLocalEventListener: ((e: Event) => void) | null = null;

  private emitSharedMergedHazards(): void {
    const nowMs = Date.now();
    const mergedById = new Map<string, CamgoHazard>();

    this.sharedStatusMap.forEach((h, id) => {
      if (isHazardActive(h, nowMs)) mergedById.set(id, h);
    });
    this.sharedActiveMap.forEach((h, id) => {
      if (isHazardActive(h, nowMs)) mergedById.set(id, h);
    });

    const localPending = readLocalHazards().filter(
      (l) =>
        isHazardActive(l, nowMs) &&
        !mergedById.has(l.id) &&
        (l.id.startsWith('local-') || l.id.startsWith('comm-rep-') || l.verifiedBy === 'web_search')
    );
    localPending.forEach((l) => mergedById.set(l.id, l));

    const merged = deduplicateHazards(
      this.withAuthoritativeBaselines(Array.from(mergedById.values()))
    );
    this.memoryCache = merged;
    writeLocalHazards(merged);

    this.activeHazardSubscribers.forEach((cb) => {
      try {
        cb(merged);
      } catch (err) {
        console.warn('[CamgoHazards] Subscriber notification notice:', err);
      }
    });
  }

  private startSharedActiveHazardsStream(): void {
    if (this.sharedUnsubStatusQuery || this.sharedUnsubActiveQuery) return;

    if (typeof window !== 'undefined' && !this.sharedLocalEventListener) {
      this.sharedLocalEventListener = (e: Event) => {
        const custom = e as CustomEvent<CamgoHazard[]>;
        if (Array.isArray(custom.detail)) {
          const nowMs = Date.now();
          const activeOnly = custom.detail.filter((h) => isHazardActive(h, nowMs));
          this.memoryCache = activeOnly;
          this.activeHazardSubscribers.forEach((cb) => {
            try {
              cb(activeOnly);
            } catch (err) {
              console.warn('[CamgoHazards] Subscriber notification notice:', err);
            }
          });
        }
      };
      window.addEventListener('camgo-hazards-updated', this.sharedLocalEventListener);
    }

    if (db) {
      try {
        const statusQ = query(
          collection(db, CAMGO_HAZARDS_COLLECTION),
          where('status', '==', 'active')
        );
        this.sharedUnsubStatusQuery = onSnapshot(
          statusQ,
          (snapshot) => {
            this.sharedStatusMap.clear();
            snapshot.docs.forEach((d) => {
              const norm = normalizeHazardRecord(d.data(), d.id);
              if (isHazardActive(norm)) this.sharedStatusMap.set(d.id, norm);
            });
            this.emitSharedMergedHazards();
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, CAMGO_HAZARDS_COLLECTION);
          }
        );

        const activeQ = query(
          collection(db, CAMGO_HAZARDS_COLLECTION),
          where('active', '==', true)
        );
        this.sharedUnsubActiveQuery = onSnapshot(
          activeQ,
          (snapshot) => {
            this.sharedActiveMap.clear();
            snapshot.docs.forEach((d) => {
              const norm = normalizeHazardRecord(d.data(), d.id);
              if (isHazardActive(norm)) this.sharedActiveMap.set(d.id, norm);
            });
            this.emitSharedMergedHazards();
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, CAMGO_HAZARDS_COLLECTION);
          }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, CAMGO_HAZARDS_COLLECTION);
      }
    }
  }

  private stopSharedActiveHazardsStream(): void {
    if (this.sharedUnsubStatusQuery) {
      this.sharedUnsubStatusQuery();
      this.sharedUnsubStatusQuery = null;
    }
    if (this.sharedUnsubActiveQuery) {
      this.sharedUnsubActiveQuery();
      this.sharedUnsubActiveQuery = null;
    }
    if (typeof window !== 'undefined' && this.sharedLocalEventListener) {
      window.removeEventListener('camgo-hazards-updated', this.sharedLocalEventListener);
      this.sharedLocalEventListener = null;
    }
  }

  public subscribeActiveHazards(onUpdate: (hazards: CamgoHazard[]) => void): () => void {
    const initial = this.getCachedActiveHazards();
    onUpdate(initial);

    this.activeHazardSubscribers.add(onUpdate);
    if (this.activeHazardSubscribers.size === 1) {
      this.startSharedActiveHazardsStream();
    }

    return () => {
      this.activeHazardSubscribers.delete(onUpdate);
      if (this.activeHazardSubscribers.size === 0) {
        this.stopSharedActiveHazardsStream();
      }
    };
  }

  public async upsertActiveHazard(hazard: CamgoHazard): Promise<CamgoHazard> {
    const status = hazard.status || 'active';
    const normalized: CamgoHazard = {
      ...hazard,
      description: hazard.description || hazard.summary || hazard.title,
      status,
      active: status === 'active',
      stillThereVotes: typeof hazard.stillThereVotes === 'number' ? hazard.stillThereVotes : 0,
      clearedVotes: typeof hazard.clearedVotes === 'number' ? hazard.clearedVotes : 0,
      updatedAt: new Date().toISOString(),
    };

    const cachedActive = this.getCachedActiveHazards();
    // Deduplicate: if a matching active incident already exists under a different ID, ignore creating a duplicate
    if (status === 'active') {
      const existingMatch = findMatchingActiveHazard(normalized, cachedActive);
      if (existingMatch && existingMatch.id !== normalized.id) {
        return existingMatch;
      }
    }

    const nextList = deduplicateHazards([
      normalized,
      ...cachedActive.filter((h) => h.id !== normalized.id),
    ]);
    this.memoryCache = nextList;
    writeLocalHazards(nextList);

    if (db) {
      try {
        const cleanDoc = Object.fromEntries(
          Object.entries(normalized).filter(([_, v]) => v !== undefined && v !== null)
        );
        await setDoc(doc(db, CAMGO_HAZARDS_COLLECTION, normalized.id), cleanDoc, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${CAMGO_HAZARDS_COLLECTION}/${normalized.id}`);
      }
    }

    return normalized;
  }

  /**
   * Module A: Peer-Driven Consensus & Voting ("Still There" +1 / "Cleared" -1).
   * Once a hazard accumulates 3 "Cleared" votes, status transitions to 'cleared' in Firestore
   * so it automatically drops off the Leaflet map.
   */
  public async voteOnHazard(
    hazard: CamgoHazard,
    vote: 'still_there' | 'cleared'
  ): Promise<{ updated: CamgoHazard; expired: boolean }> {
    const updated = applyHazardConsensusVote(hazard, vote, CLEARED_VOTE_EXPIRY_THRESHOLD);
    const expired = updated.status === 'cleared';
    recordUserVote(hazard.id, vote);

    const current = this.getCachedActiveHazards();
    const nextLocal = expired
      ? current.filter((h) => h.id !== hazard.id)
      : [updated, ...current.filter((h) => h.id !== hazard.id)];
    this.memoryCache = nextLocal;
    writeLocalHazards(nextLocal);

    if (db) {
      const ref = doc(db, CAMGO_HAZARDS_COLLECTION, hazard.id);
      try {
        if (vote === 'still_there') {
          await updateDoc(ref, {
            stillThereVotes: increment(1),
            status: 'active',
            active: true,
            updatedAt: updated.updatedAt,
          });
        } else if (expired) {
          await updateDoc(ref, {
            clearedVotes: updated.clearedVotes,
            status: 'cleared',
            active: false,
            clearedAt: updated.clearedAt,
            updatedAt: updated.updatedAt,
          });
        } else {
          await updateDoc(ref, {
            clearedVotes: increment(1),
            updatedAt: updated.updatedAt,
          });
        }
      } catch {
        try {
          const cleanDoc = Object.fromEntries(
            Object.entries(updated).filter(([_, v]) => v !== undefined && v !== null)
          );
          await setDoc(ref, cleanDoc, { merge: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `${CAMGO_HAZARDS_COLLECTION}/${hazard.id}`);
        }
      }
    }

    return { updated, expired };
  }

  public async ingestHazardViaApi(payload: {
    text?: string;
    imageBase64?: string;
    mimeType?: string;
    source?: string;
    sourceChannel?: string;
  }): Promise<{
    success: boolean;
    document?: CamgoHazard;
    firestoreSynced?: boolean;
    error?: string;
  }> {
    const headers = await getFirebaseAuthHeaders();
    const res = await fetch('/api/hazards/ingest', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, autoSyncFirestore: true }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `Ingestion HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data?.document) {
      await this.upsertActiveHazard(data.document as CamgoHazard);
      return {
        success: true,
        document: data.document as CamgoHazard,
        firestoreSynced: Boolean(data.firestoreSynced),
      };
    }

    return { success: false, error: 'Invalid ingestion response' };
  }

  /**
   * Administrative Moderation: Subscribe to all hazards regardless of status (pending, active, cleared).
   */
  public subscribeAllHazards(onUpdate: (hazards: CamgoHazard[]) => void): () => void {
    const initial = this.getCachedActiveHazards();
    onUpdate(initial);

    let unsubFirestore: (() => void) | null = null;
    if (db) {
      try {
        const q = collection(db, CAMGO_HAZARDS_COLLECTION);
        unsubFirestore = onSnapshot(
          q,
          (snapshot) => {
            const firestoreList: CamgoHazard[] = snapshot.docs.map((d) =>
              normalizeHazardRecord(d.data(), d.id)
            );
            const byId = new Map<string, CamgoHazard>(firestoreList.map((h) => [h.id, h]));
            const clearedBaselines = getClearedBaselineIds();
            for (const baseline of buildAuthoritativeCorridorNotices(Date.now())) {
              if (!clearedBaselines.has(baseline.id) && !byId.has(baseline.id)) {
                byId.set(baseline.id, baseline);
              }
            }
            const merged = Array.from(byId.values()).sort(
              (a, b) =>
                new Date(b.updatedAt || b.timestamp).getTime() -
                new Date(a.updatedAt || a.timestamp).getTime()
            );
            onUpdate(merged);
          },
          (err) => {
            handleFirestoreError(err, OperationType.LIST, CAMGO_HAZARDS_COLLECTION);
          }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, CAMGO_HAZARDS_COLLECTION);
      }
    }
    return () => {
      if (unsubFirestore) unsubFirestore();
    };
  }

  /**
   * Administrative Live Ticker Edit: Update alert headline/text, corridor tag, severity, and status.
   */
  public async updateHazardAlert(
    hazardId: string,
    updates: Partial<CamgoHazard>,
    existingBase?: CamgoHazard
  ): Promise<CamgoHazard> {
    const existing =
      existingBase ||
      this.memoryCache.find((h) => h.id === hazardId) ||
      this.getCachedActiveHazards().find((h) => h.id === hazardId) ||
      buildAuthoritativeCorridorNotices().find((h) => h.id === hazardId);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const nextStatus = updates.status || existing?.status || 'active';
    const nextTitle = (updates.title ?? existing?.title ?? 'Road Alert').trim();
    const nextDesc = (updates.description ?? existing?.description ?? nextTitle).trim();
    const nextContinuous =
      typeof updates.isContinuous === 'boolean'
        ? updates.isContinuous
        : isContinuousHazardAlert(existing);

    const baseTimestamp = existing?.createdAt || existing?.reportedAt || existing?.timestamp || nowIso;
    const baseMs = Date.parse(baseTimestamp);
    const calculatedExpiry =
      nextStatus !== 'active'
        ? existing?.expiresAt || nowMs
        : nextContinuous
        ? 'never'
        : Number.isFinite(baseMs)
        ? baseMs + BASELINE_TTL_MS
        : nowMs + BASELINE_TTL_MS;

    const mergedRaw: CamgoHazard = {
      id: hazardId,
      corridor: updates.corridor ?? existing?.corridor ?? 'LOCAL',
      corridorDetail: updates.corridorDetail ?? existing?.corridorDetail,
      locationLabel: updates.locationLabel ?? existing?.locationLabel ?? existing?.location ?? 'Cameron Highlands',
      location: updates.location ?? existing?.location ?? 'Cameron Highlands',
      landmark: updates.landmark ?? existing?.landmark ?? existing?.location ?? 'Cameron Highlands',
      type: updates.type ?? existing?.type ?? 'weather',
      corridorStatus: updates.corridorStatus ?? existing?.corridorStatus,
      laneState: updates.laneState ?? updates.corridorStatus ?? existing?.laneState,
      severity: updates.severity ?? existing?.severity ?? 'moderate',
      title: nextTitle,
      titleEn: updates.titleEn ?? nextTitle,
      titleBm: updates.titleBm ?? existing?.titleBm ?? nextTitle,
      titleMs: updates.titleMs ?? existing?.titleMs ?? nextTitle,
      description: nextDesc,
      descriptionBm: updates.descriptionBm ?? existing?.descriptionBm ?? nextDesc,
      summary: updates.summary ?? nextDesc,
      summaryEn: updates.summaryEn ?? nextDesc,
      summaryBm: updates.summaryBm ?? existing?.summaryBm ?? nextDesc,
      summaryMs: updates.summaryMs ?? existing?.summaryMs ?? nextDesc,
      lat: typeof existing?.lat === 'number' && existing.lat >= 4.0 && existing.lat <= 5.0 ? existing.lat : 4.4718,
      lng: typeof existing?.lng === 'number' && existing.lng >= 101.0 && existing.lng <= 102.0 ? existing.lng : 101.3755,
      source: updates.source ?? existing?.source ?? 'CamGo Admin',
      sourceName: updates.sourceName ?? existing?.sourceName ?? 'CamGo Admin',
      verified: true,
      verifiedBy: updates.verifiedBy ?? existing?.verifiedBy ?? 'admin',
      status: nextStatus,
      active: nextStatus === 'active',
      stillThereVotes: typeof existing?.stillThereVotes === 'number' ? existing.stillThereVotes : 0,
      clearedVotes: typeof existing?.clearedVotes === 'number' ? existing.clearedVotes : 0,
      createdAt: baseTimestamp,
      reportedAt: existing?.reportedAt || baseTimestamp,
      timestamp: existing?.timestamp || baseTimestamp,
      updatedAt: nowIso,
      isContinuous: nextContinuous,
      isPersistent: nextContinuous,
      expiresAt: calculatedExpiry,
      ...(nextStatus === 'cleared' ? { clearedAt: nowIso } : {}),
    };

    const normalized = normalizeHazardRecord(mergedRaw, hazardId);
    if (nextStatus === 'cleared') {
      markBaselineCleared(hazardId);
    }

    const activePool = this.getCachedActiveHazards().filter((h) => h.id !== hazardId);
    const nextCache = nextStatus === 'active' ? [normalized, ...activePool] : activePool;
    this.memoryCache = nextCache;
    writeLocalHazards(nextCache);

    if (db) {
      try {
        const cleanDoc = Object.fromEntries(
          Object.entries(normalized).filter(([_, v]) => v !== undefined && v !== null)
        );
        await setDoc(doc(db, CAMGO_HAZARDS_COLLECTION, hazardId), cleanDoc, { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${CAMGO_HAZARDS_COLLECTION}/${hazardId}`);
      }
    }

    return normalized;
  }

  public async clearStaleCorridorClosures(supersededCorridors: string[]): Promise<number> {
    const nowMs = Date.now();
    const corridorSet = new Set(supersededCorridors.map((c) => c.toUpperCase()));
    const current = this.getCachedActiveHazards();
    const toClear = current.filter((h) => {
      if (isStaleBatu22FullClosure(h, nowMs)) return true;
      const corr = String(h.corridorDetail || h.corridor || '').toUpperCase();
      if (!corr || !corridorSet.has(corr)) return false;
      const isClosedDoc =
        h.corridorStatus === 'closed' ||
        h.type === 'road_closure' ||
        String(h.passableStatus || '').toLowerCase().includes('closed to all');
      return isClosedDoc;
    });

    for (const stale of toClear) {
      await this.updateHazardStatus(stale.id, 'cleared');
    }
    return toClear.length;
  }

  /**
   * Administrative Moderation: Update status ('active' | 'cleared' | 'pending').
   */
  public async updateHazardStatus(
    hazardId: string,
    status: 'active' | 'cleared' | 'pending'
  ): Promise<void> {
    const updatedAt = new Date().toISOString();
    const updateData: Partial<CamgoHazard> = {
      status,
      active: status === 'active',
      updatedAt,
      ...(status === 'cleared' ? { clearedAt: updatedAt } : {}),
    };

    if (status === 'cleared') {
      markBaselineCleared(hazardId);
    }

    if (db) {
      try {
        await updateDoc(doc(db, CAMGO_HAZARDS_COLLECTION, hazardId), updateData);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `${CAMGO_HAZARDS_COLLECTION}/${hazardId}`);
      }
    }

    if (status === 'active') {
      const existing = this.memoryCache.find((h) => h.id === hazardId);
      if (existing) {
        const updated = { ...existing, ...updateData };
        const next = [updated, ...this.memoryCache.filter((h) => h.id !== hazardId)];
        this.memoryCache = next;
        writeLocalHazards(next);
      }
    } else {
      const next = this.memoryCache.filter((h) => h.id !== hazardId);
      this.memoryCache = next;
      writeLocalHazards(next);
    }
  }

  /**
   * Administrative Moderation: Delete hazard document completely from Firestore (with cleared fallback).
   */
  public async deleteHazard(hazardId: string): Promise<void> {
    markBaselineCleared(hazardId);
    if (db) {
      const ref = doc(db, CAMGO_HAZARDS_COLLECTION, hazardId);
      try {
        await deleteDoc(ref);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${CAMGO_HAZARDS_COLLECTION}/${hazardId}`);
        try {
          await updateDoc(ref, {
            status: 'cleared',
            active: false,
            clearedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // ignore if document does not exist in Firestore
        }
      }
    }
    const next = this.memoryCache.filter((h) => h.id !== hazardId);
    this.memoryCache = next;
    writeLocalHazards(next);
  }
}

export const camgoHazardsService = new CamgoHazardsService();
