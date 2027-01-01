/**
 * Dedicated Trail Hiking Passport & Rank Progression Service
 * (Strictly decoupled from the general directory/business Digital Passport Book).
 *
 * Tracks verified completed trails, safe checkouts, elevation/distance milestones,
 * safe-return streaks, and hiking ranks persisted in localStorage, IndexedDB,
 * and Firestore (`users/{uid}/trailPassport/state`).
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export const TRAIL_PASSPORT_STORAGE_KEY = 'camgo_trail_hiking_passport_v1';

export type HikingRankId =
  | 'trail_scout'
  | 'ridge_walker'
  | 'highland_ranger'
  | 'mossy_master'
  | 'summit_warden';

export interface HikingRankDefinition {
  id: HikingRankId;
  titleEn: string;
  titleBm: string;
  badgeIcon: string;
  accentHex: string;
  minVerifiedCheckouts: number;
  minTotalDistanceKm: number;
  minTotalElevationM: number;
  minSafeStreak: number;
  perksEn: string;
  perksBm: string;
}

export const HIKING_RANKS: HikingRankDefinition[] = [
  {
    id: 'trail_scout',
    titleEn: 'Trail Scout',
    titleBm: 'Pengakap Laluan',
    badgeIcon: '🥾',
    accentHex: '#34d399',
    minVerifiedCheckouts: 0,
    minTotalDistanceKm: 0,
    minTotalElevationM: 0,
    minSafeStreak: 0,
    perksEn: 'Starter hiker rank — complete your first verified checkout to earn your trail stamp.',
    perksBm: 'Pangkat permulaan pendaki — lengkapkan daftar keluar selamat pertama untuk cop laluan.',
  },
  {
    id: 'ridge_walker',
    titleEn: 'Ridge Walker',
    titleBm: 'Penjelajah Permatang',
    badgeIcon: '🌲',
    accentHex: '#38bdf8',
    minVerifiedCheckouts: 2,
    minTotalDistanceKm: 5,
    minTotalElevationM: 250,
    minSafeStreak: 2,
    perksEn: '2+ verified returns, 5 km logged, 250m elevation gain & 2 safe streak.',
    perksBm: '2+ kepulangan disahkan, 5 km direkod, 250m pendakian & siri selamat 2.',
  },
  {
    id: 'highland_ranger',
    titleEn: 'Highland Ranger',
    titleBm: 'Renjer Tanah Tinggi',
    badgeIcon: '⛰️',
    accentHex: '#f59e0b',
    minVerifiedCheckouts: 5,
    minTotalDistanceKm: 18,
    minTotalElevationM: 900,
    minSafeStreak: 4,
    perksEn: '5+ verified returns, 18 km logged, 900m gain & 4 safe-return streak.',
    perksBm: '5+ kepulangan disahkan, 18 km direkod, 900m pendakian & siri selamat 4.',
  },
  {
    id: 'mossy_master',
    titleEn: 'Mossy Master',
    titleBm: 'Mahir Hutan Lumut',
    badgeIcon: '🌿',
    accentHex: '#a78bfa',
    minVerifiedCheckouts: 10,
    minTotalDistanceKm: 40,
    minTotalElevationM: 2200,
    minSafeStreak: 7,
    perksEn: '10+ verified returns, 40 km logged, 2,200m gain & 7 safe-return streak.',
    perksBm: '10+ kepulangan disahkan, 40 km direkod, 2,200m pendakian & siri selamat 7.',
  },
  {
    id: 'summit_warden',
    titleEn: 'Summit Warden',
    titleBm: 'Pengawal Puncak',
    badgeIcon: '👑',
    accentHex: '#fbbf24',
    minVerifiedCheckouts: 20,
    minTotalDistanceKm: 85,
    minTotalElevationM: 5000,
    minSafeStreak: 12,
    perksEn: 'Apex Cameron Highlands hiker — 20+ verified returns, 85 km & 5,000m elevation gain.',
    perksBm: 'Pendaki puncak Cameron Highlands — 20+ kepulangan disahkan, 85 km & 5,000m pendakian.',
  },
];

export interface CompletedTrailStamp {
  sessionId: string;
  trailId: string;
  trailName: string;
  completedAt: string;
  distanceKm: number;
  elevationGainM: number;
  durationSec: number;
  verifiedCheckout: boolean;
  hadIncident: boolean;
}

export interface TrailHikingPassportState {
  uid?: string | null;
  totalCompletedTrails: number;
  verifiedCheckouts: number;
  totalDistanceKm: number;
  totalElevationGainM: number;
  currentSafeStreak: number;
  longestSafeStreak: number;
  currentRankId: HikingRankId;
  unlockedBadgeIds: string[];
  completedStamps: CompletedTrailStamp[];
  updatedAt: string;
}

export function computeHikingRank(state: {
  verifiedCheckouts: number;
  totalDistanceKm: number;
  totalElevationGainM: number;
  longestSafeStreak: number;
}): {
  currentRank: HikingRankDefinition;
  nextRank: HikingRankDefinition | null;
  progressPct: number;
} {
  let currentRank = HIKING_RANKS[0];
  let nextRank: HikingRankDefinition | null = HIKING_RANKS[1] || null;

  for (let i = 0; i < HIKING_RANKS.length; i += 1) {
    const r = HIKING_RANKS[i];
    const qualified =
      state.verifiedCheckouts >= r.minVerifiedCheckouts &&
      state.totalDistanceKm >= r.minTotalDistanceKm &&
      state.totalElevationGainM >= r.minTotalElevationM &&
      state.longestSafeStreak >= r.minSafeStreak;
    if (qualified) {
      currentRank = r;
      nextRank = HIKING_RANKS[i + 1] || null;
    } else {
      nextRank = r;
      break;
    }
  }

  if (!nextRank) {
    return { currentRank, nextRank: null, progressPct: 100 };
  }

  const ratios = [
    nextRank.minVerifiedCheckouts > 0
      ? Math.min(1, state.verifiedCheckouts / nextRank.minVerifiedCheckouts)
      : 1,
    nextRank.minTotalDistanceKm > 0
      ? Math.min(1, state.totalDistanceKm / nextRank.minTotalDistanceKm)
      : 1,
    nextRank.minTotalElevationM > 0
      ? Math.min(1, state.totalElevationGainM / nextRank.minTotalElevationM)
      : 1,
    nextRank.minSafeStreak > 0
      ? Math.min(1, state.longestSafeStreak / nextRank.minSafeStreak)
      : 1,
  ];
  const progressPct = Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100);
  return { currentRank, nextRank, progressPct };
}

export function createEmptyTrailPassport(uid?: string | null): TrailHikingPassportState {
  return {
    uid: uid || null,
    totalCompletedTrails: 0,
    verifiedCheckouts: 0,
    totalDistanceKm: 0,
    totalElevationGainM: 0,
    currentSafeStreak: 0,
    longestSafeStreak: 0,
    currentRankId: 'trail_scout',
    unlockedBadgeIds: ['trail_scout'],
    completedStamps: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadTrailHikingPassportLocal(uid?: string | null): TrailHikingPassportState {
  if (typeof window === 'undefined') return createEmptyTrailPassport(uid);
  try {
    const key = uid ? `${TRAIL_PASSPORT_STORAGE_KEY}_${uid}` : TRAIL_PASSPORT_STORAGE_KEY;
    const raw = localStorage.getItem(key) || localStorage.getItem(TRAIL_PASSPORT_STORAGE_KEY);
    if (!raw) return createEmptyTrailPassport(uid);
    const parsed = JSON.parse(raw) as Partial<TrailHikingPassportState>;
    const stamps = Array.isArray(parsed.completedStamps) ? parsed.completedStamps : [];
    return {
      ...createEmptyTrailPassport(uid),
      ...parsed,
      completedStamps: stamps,
    };
  } catch {
    return createEmptyTrailPassport(uid);
  }
}

export function saveTrailHikingPassportLocal(state: TrailHikingPassportState): void {
  if (typeof window === 'undefined') return;
  try {
    const key = state.uid
      ? `${TRAIL_PASSPORT_STORAGE_KEY}_${state.uid}`
      : TRAIL_PASSPORT_STORAGE_KEY;
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export async function syncTrailHikingPassportFromCloud(
  uid?: string | null
): Promise<TrailHikingPassportState> {
  const local = loadTrailHikingPassportLocal(uid);
  const resolvedUid = uid || auth?.currentUser?.uid;
  if (!resolvedUid || !db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return local;
  }
  try {
    const snap = await getDoc(doc(db, 'users', resolvedUid, 'trailPassport', 'state'));
    if (!snap.exists()) return local;
    const cloud = snap.data() as Partial<TrailHikingPassportState>;
    const cloudTime = Date.parse(cloud.updatedAt || '');
    const localTime = Date.parse(local.updatedAt || '');
    if (
      (Number.isFinite(cloudTime) && cloudTime >= (Number.isFinite(localTime) ? localTime : 0)) ||
      (cloud.completedStamps?.length || 0) > local.completedStamps.length
    ) {
      const merged: TrailHikingPassportState = {
        ...createEmptyTrailPassport(resolvedUid),
        ...cloud,
        uid: resolvedUid,
        completedStamps: Array.isArray(cloud.completedStamps) ? cloud.completedStamps : [],
      };
      saveTrailHikingPassportLocal(merged);
      return merged;
    }
    return local;
  } catch {
    return local;
  }
}

export async function recordVerifiedTrailCheckout(params: {
  uid?: string | null;
  sessionId: string;
  trailId: string;
  trailName: string;
  distanceKm: number;
  elevationGainM: number;
  durationSec: number;
  verifiedCheckout: boolean;
  hadIncident: boolean;
  completedAt?: string;
}): Promise<{
  state: TrailHikingPassportState;
  rankedUp: boolean;
  newRank: HikingRankDefinition;
}> {
  const resolvedUid = params.uid || auth?.currentUser?.uid || null;
  const current = loadTrailHikingPassportLocal(resolvedUid);
  const prevRankId = current.currentRankId;

  // Idempotent guard per sessionId
  if (current.completedStamps.some((s) => s.sessionId === params.sessionId)) {
    const { currentRank } = computeHikingRank(current);
    return { state: current, rankedUp: false, newRank: currentRank };
  }

  const stamp: CompletedTrailStamp = {
    sessionId: params.sessionId,
    trailId: params.trailId,
    trailName: params.trailName,
    completedAt: params.completedAt || new Date().toISOString(),
    distanceKm: Number(Math.max(0, params.distanceKm).toFixed(2)),
    elevationGainM: Math.max(0, Math.round(params.elevationGainM)),
    durationSec: Math.max(0, Math.round(params.durationSec)),
    verifiedCheckout: params.verifiedCheckout,
    hadIncident: params.hadIncident,
  };

  const nextStamps = [stamp, ...current.completedStamps].slice(0, 120);
  const nextStreak = params.verifiedCheckout && !params.hadIncident
    ? current.currentSafeStreak + 1
    : params.verifiedCheckout
    ? current.currentSafeStreak
    : 0;
  const nextLongest = Math.max(current.longestSafeStreak, nextStreak);
  const nextTotalDist = Number((current.totalDistanceKm + stamp.distanceKm).toFixed(2));
  const nextTotalElev = current.totalElevationGainM + stamp.elevationGainM;
  const nextVerified = current.verifiedCheckouts + (params.verifiedCheckout ? 1 : 0);

  const { currentRank } = computeHikingRank({
    verifiedCheckouts: nextVerified,
    totalDistanceKm: nextTotalDist,
    totalElevationGainM: nextTotalElev,
    longestSafeStreak: nextLongest,
  });

  const unlocked = new Set(current.unlockedBadgeIds || ['trail_scout']);
  unlocked.add(currentRank.id);
  if (stamp.distanceKm >= 5) unlocked.add('five_km_finisher');
  if (stamp.elevationGainM >= 350) unlocked.add('ridge_climber');
  if (nextStreak >= 3) unlocked.add('safe_streak_3');
  if (nextStamps.length >= 1) unlocked.add('first_safe_return');

  const updated: TrailHikingPassportState = {
    uid: resolvedUid,
    totalCompletedTrails: current.totalCompletedTrails + 1,
    verifiedCheckouts: nextVerified,
    totalDistanceKm: nextTotalDist,
    totalElevationGainM: nextTotalElev,
    currentSafeStreak: nextStreak,
    longestSafeStreak: nextLongest,
    currentRankId: currentRank.id,
    unlockedBadgeIds: Array.from(unlocked),
    completedStamps: nextStamps,
    updatedAt: new Date().toISOString(),
  };

  saveTrailHikingPassportLocal(updated);

  if (resolvedUid && db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await setDoc(
        doc(db, 'users', resolvedUid, 'trailPassport', 'state'),
        {
          ...updated,
          syncedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Kept locally in localStorage; will sync on next online update
    }
  }

  return {
    state: updated,
    rankedUp: currentRank.id !== prevRankId,
    newRank: currentRank,
  };
}
