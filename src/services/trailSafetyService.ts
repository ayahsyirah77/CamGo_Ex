import { openDB, IDBPDatabase } from 'idb';
import { db, auth } from '../lib/firebase';
import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { EmergencyCard } from '../types';
import { sendOrQueueEmergencySos, SosDispatchOutcome } from './offlineSosQueue';
import type { PreHikeChecklistData, PairedBuddyRecord } from '../utils/trailExtrasDb';
import {
  BeaconSnapshot,
  DestinationArrivalRecord,
  TrailAlertFlags,
  TrailInactivityState,
  syncTrailSessionShadowDoc,
} from './trailTrackingStore';
import { fetchWithTimeout } from '../utils/trailLocationService';
import { safeLocalGet, safeLocalRemove, safeLocalSet } from '../utils/safeStorage';

export const TRAIL_TELEMETRY_DB = 'camgo_trail_telemetry_db';
export const TRAIL_TELEMETRY_VERSION = 3;
export const STORE_TELEMETRY_STATE = 'telemetry_state';
export const STORE_SESSION_OUTBOX = 'session_sync_queue';
export const STORE_OFFLINE_TRAIL_PACKAGES = 'offline_trail_packages';
export const STORE_BREADCRUMB_BATCH_QUEUE = 'breadcrumb_batch_queue';
export const LAST_KNOWN_MAP_GPS_KEY = 'camgo_last_known_map_gps_v1';
export const ACTIVE_TRAIL_SESSION_KEY = 'camgo_active_trail_session_v1';

export type GpsCoordSource =
  | 'live_gps'
  | 'map_watch'
  | 'pinned_start'
  | 'cached_idb'
  | 'trailhead'
  | 'highland_fallback';

export interface LastKnownMapGps {
  lat: number;
  lng: number;
  altitude: number;
  accuracy: number | null;
  timestamp: string;
  source: GpsCoordSource;
  trailId?: string;
  trailName?: string;
}

export interface TrailBreadcrumbPoint {
  id?: string;
  recordedAt?: number;
  lat: number;
  lng: number;
  altitude: number;
  time: string;
  timestamp: string;
  accuracy?: number | null;
  heading?: number | null;
  isQuickPing?: boolean;
  note?: string;
  segmentBreak?: boolean;
}

export interface TrailTimelineLogEntry {
  id: string;
  type:
    | 'auto_fall'
    | 'auto_immobilized'
    | 'rest_started'
    | 'rest_resumed'
    | 'rest_expired'
    | 'battery_warning_20'
    | 'battery_critical_10'
    | 'manual_sos'
    | 'batch_sync';
  message: string;
  at: string;
  lat?: number;
  lng?: number;
  batteryLevel?: number | null;
}

export interface DeviceTelemetrySnapshot {
  batteryPercent: number | null;
  isCharging: boolean | null;
  batterySupported: boolean;
  isOnline: boolean;
  connectionType: string;
  effectiveType: string;
  downlinkMbps: number | null;
  rttMs: number | null;
  signalLevel: 'strong' | 'moderate' | 'weak' | 'offline';
  signalLabel: string;
  signalLabelBm: string;
  signalBars: 0 | 1 | 2 | 3 | 4;
  gpsAccuracy: number | null;
  updatedAt: string;
}

export interface TrailCurrentLocation {
  lat: number;
  lng: number;
  altitude: number;
  accuracy: number | null;
  batteryLevel: number | null;
}

export interface TrailSafetySession {
  id: string;
  uid: string;
  userId?: string;
  trackingToken: string;
  hikerName: string;
  hikerPhone?: string;
  userEmail: string;
  trailId: string;
  trailName: string;
  groupSize: number;
  emergencyContactName: string;
  emergencyContact: string;
  emergencyContactPhone?: string;
  expectedHours: number;
  status:
    | 'active'
    | 'resting'
    | 'completed'
    | 'overdue'
    | 'sos'
    | 'motion_alert'
    | 'pre_alert'
    | 'returning';
  emergencyStatus?: 'AUTO_FALL' | 'AUTO_IMMOBILIZED' | null;
  emergencyTriggeredAt?: string | null;
  checkoutBeacon?: BeaconSnapshot | null;
  arrivalRecord?: DestinationArrivalRecord | null;
  lastPingAt?: string | null;
  currentEta?: string | null;
  returnEta?: string | null;
  inactivityState?: TrailInactivityState | null;
  inactivityAlertAt?: string | null;
  alertFlags?: Partial<TrailAlertFlags> | null;
  isAtDestination?: boolean;
  isReturning?: boolean;
  motionAlertType?: 'hard_drop' | 'extreme_slip' | null;
  restUntil?: string | null;
  restReason?: string | null;
  survivalMode?: boolean;
  survivalModeAt?: string | null;
  lowBatteryPulseSentAt?: string | null;
  isCharging?: boolean | null;
  lastHeartbeatAt?: string | null;
  lastSyncedAt?: unknown;
  lastKnownLocation?: {
    lat: number;
    lng: number;
    accuracy: number | null;
    heading?: number | null;
    altitude?: number | null;
  };
  timelineLogs?: TrailTimelineLogEntry[];
  isActive?: boolean;
  alertArmed?: boolean;
  startedAt: string;
  recordingStartedAt?: string;
  expectedReturnAt: string;
  checkedOutAt?: string;
  completedAt?: unknown;
  overdueTriggeredAt?: string;
  overdueAlertSent?: boolean;
  sosTriggeredAt?: string;
  alertReason?: string;
  lowBatteryAlert?: boolean;
  batteryLevel?: number | null;
  initialContactNotified?: boolean;
  manualStartAlertSent?: boolean;
  autoStartAlertSent?: boolean;
  autoStartAlertAt?: string;
  lastMovementAt?: string;
  motionSensorActive?: boolean;
  inactivityAlert1Sent?: boolean;
  inactivityAlert1At?: string;
  inactivityAlert1DismissedAt?: string;
  inactivityAlert2Sent?: boolean;
  inactivityAlert2At?: string;
  lastKnownCoords: string;
  lastKnownLat: number;
  lastKnownLng: number;
  currentAltitude?: number;
  currentLocation?: TrailCurrentLocation;
  coordSource: GpsCoordSource;
  lastQuickPingAt?: string;
  breadcrumbs: TrailBreadcrumbPoint[];
  telemetry: DeviceTelemetrySnapshot;
  updatedAt: string;
  lastUpdatedAt?: string;
  lastSignalRegainedAt?: string;
  offlineGapSeconds?: number;
  totalDistanceMeters?: number;
  elevationGainM?: number;
  elapsedRecordingSec?: number;
  pausedAt?: string | null;
  totalPausedMs?: number;
  avgPaceMinPerKm?: number | null;
  isPaused?: boolean;
  preHikeChecklist?: PreHikeChecklistData | null;
  buddyRelays?: PairedBuddyRecord[];
}

export interface TrailContactNotificationResult {
  success: boolean;
  message: string;
  smsUrl: string;
  whatsappUrl: string;
  trackingUrl: string;
  channel: string;
  realSmsDelivered: boolean;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function logFirestorePermissionContext(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  const errCode = (error as { code?: string } | null)?.code;
  const errMsg = error instanceof Error ? error.message : String(error);
  const isPermDenied =
    errCode === 'permission-denied' ||
    errMsg.includes('Missing or insufficient permissions') ||
    errMsg.includes('permission-denied');
  if (isPermDenied && (!auth?.currentUser || auth.currentUser.isAnonymous)) {
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('[TrailSafetyService] Cloud sync notice:', JSON.stringify(errInfo));
}

let telemetryDbPromise: Promise<IDBPDatabase> | null = null;

export function getTelemetryDb(): Promise<IDBPDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!telemetryDbPromise) {
    telemetryDbPromise = openDB(TRAIL_TELEMETRY_DB, TRAIL_TELEMETRY_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_TELEMETRY_STATE)) {
          db.createObjectStore(STORE_TELEMETRY_STATE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_SESSION_OUTBOX)) {
          const store = db.createObjectStore(STORE_SESSION_OUTBOX, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_OFFLINE_TRAIL_PACKAGES)) {
          db.createObjectStore(STORE_OFFLINE_TRAIL_PACKAGES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BREADCRUMB_BATCH_QUEUE)) {
          const bStore = db.createObjectStore(STORE_BREADCRUMB_BATCH_QUEUE, { keyPath: 'id' });
          bStore.createIndex('sessionId', 'sessionId', { unique: false });
          bStore.createIndex('recordedAt', 'recordedAt', { unique: false });
        }
      },
    });
  }
  return telemetryDbPromise;
}

export function generateTrackingToken(): string {
  return (
    Math.random().toString(36).substring(2, 8) +
    Date.now().toString(36).slice(-4)
  ).toUpperCase();
}

export function buildTrailTrackingUrl(sessionId: string, _trackingToken?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://camgo.my';
  return `${origin}/?track=${encodeURIComponent(sessionId)}`;
}

export function isValidGpsCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0 &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export async function fetchSessionPushSubscriptions(sessionId: string): Promise<unknown[]> {
  if (!db || !sessionId) return [];
  try {
    const snap = await getDocs(collection(db, 'safety_sessions', sessionId, 'subscribers'));
    const subs: unknown[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data?.subscription && data.subscription.endpoint) {
        subs.push(data.subscription);
      }
    });
    return subs;
  } catch {
    return [];
  }
}

export async function dispatchTrailSessionSubscriberPush(
  session: TrailSafetySession,
  eventType:
    | 'manual_smart_sos'
    | 'impact_detected'
    | 'inactivity_incapacitated'
    | 'inactivity_critical_30m'
    | 'inactivity_warning_15m'
    | 'overdue_timer'
    | 'signal_regained'
    | 'safe_checkout',
  customMessage?: string
): Promise<void> {
  if (!session?.id) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    const subscriptions = await fetchSessionPushSubscriptions(session.id);
    const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
    const hasCoords = isValidGpsCoord(session.lastKnownLat, session.lastKnownLng);
    await fetchWithTimeout('/api/trails/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.id,
        eventType,
        hikerName: session.hikerName,
        trailName: session.trailName,
        expectedHours: session.expectedHours,
        expectedReturnAt: session.expectedReturnAt,
        groupSize: session.groupSize,
        emergencyContact: session.emergencyContactPhone || session.emergencyContact,
        coordinates: hasCoords ? { lat: session.lastKnownLat, lng: session.lastKnownLng } : undefined,
        trackingUrl,
        telemetry: session.telemetry,
        subscriptions,
        message: customMessage,
      }),
    });
  } catch {
    // Non-fatal push relay error
  }
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function playStillnessWarningTone(critical = false): void {
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = critical ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(critical ? 980 : 660, now);
    osc.frequency.exponentialRampToValueAtTime(critical ? 1480 : 880, now + 0.25);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.65);
  } catch {
    // Audio playback blocked without gesture
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(critical ? [350, 120, 350, 120, 500] : [250, 120, 250]);
    }
  } catch {
    // Vibration unavailable
  }
}

export async function requestMotionSensorPermissionIfNeeded(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const DME = (window as unknown as {
      DeviceMotionEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> };
    }).DeviceMotionEvent;
    if (DME && typeof DME.requestPermission === 'function') {
      const status = await DME.requestPermission();
      return status === 'granted';
    }
    return 'DeviceMotionEvent' in window;
  } catch {
    return false;
  }
}

function computeSignalDetails(
  isOnline: boolean,
  effectiveType: string,
  rttMs: number | null,
  connectionType: string
): Pick<
  DeviceTelemetrySnapshot,
  'signalLevel' | 'signalLabel' | 'signalLabelBm' | 'signalBars'
> {
  if (!isOnline) {
    return {
      signalLevel: 'offline',
      signalLabel: 'Offline (Saved Locally)',
      signalLabelBm: 'Luar Talian (Disimpan Setempat)',
      signalBars: 0,
    };
  }
  if (effectiveType === 'slow-2g' || effectiveType === '2g') {
    return {
      signalLevel: 'weak',
      signalLabel: `Weak Signal (${effectiveType.toUpperCase()})`,
      signalLabelBm: `Isyarat Lemah (${effectiveType.toUpperCase()})`,
      signalBars: 1,
    };
  }
  if (effectiveType === '3g' || (rttMs !== null && rttMs >= 220)) {
    return {
      signalLevel: 'moderate',
      signalLabel: `Moderate Signal (${effectiveType ? effectiveType.toUpperCase() : '3G'})`,
      signalLabelBm: `Isyarat Sederhana (${effectiveType ? effectiveType.toUpperCase() : '3G'})`,
      signalBars: 2,
    };
  }
  const typeTag =
    connectionType && connectionType !== 'unknown'
      ? `${connectionType.toUpperCase()} ${effectiveType ? effectiveType.toUpperCase() : '4G'}`
      : effectiveType
      ? effectiveType.toUpperCase()
      : '4G/LTE';
  return {
    signalLevel: 'strong',
    signalLabel: `Online (${typeTag})`,
    signalLabelBm: `Dalam Talian (${typeTag})`,
    signalBars: 4,
  };
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NetworkInfoLike {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

let cachedBattery: BatteryManagerLike | null = null;
let batteryChecked = false;
let latestGpsAccuracy: number | null = null;

export async function readLiveDeviceTelemetry(
  accuracyOverride?: number | null
): Promise<DeviceTelemetrySnapshot> {
  if (typeof accuracyOverride === 'number' && Number.isFinite(accuracyOverride)) {
    latestGpsAccuracy = Math.round(accuracyOverride);
  }

  const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
  const isOnline = nav ? nav.onLine !== false : true;

  if (nav && !batteryChecked && typeof nav.getBattery === 'function') {
    batteryChecked = true;
    try {
      cachedBattery = await nav.getBattery();
    } catch {
      cachedBattery = null;
    }
  }

  const conn: NetworkInfoLike | null = nav
    ? nav.connection || nav.mozConnection || nav.webkitConnection || null
    : null;

  const effectiveType = conn?.effectiveType || (isOnline ? '4g' : 'none');
  const connectionType = conn?.type || (isOnline ? 'cellular' : 'none');
  const downlinkMbps =
    typeof conn?.downlink === 'number' && Number.isFinite(conn.downlink) ? conn.downlink : null;
  const rttMs = typeof conn?.rtt === 'number' && Number.isFinite(conn.rtt) ? conn.rtt : null;

  const signal = computeSignalDetails(isOnline, effectiveType, rttMs, connectionType);

  return {
    batteryPercent:
      cachedBattery && typeof cachedBattery.level === 'number'
        ? Math.round(cachedBattery.level * 100)
        : null,
    isCharging: cachedBattery ? Boolean(cachedBattery.charging) : null,
    batterySupported: Boolean(cachedBattery),
    isOnline,
    connectionType,
    effectiveType,
    downlinkMbps,
    rttMs,
    ...signal,
    gpsAccuracy: latestGpsAccuracy,
    updatedAt: new Date().toISOString(),
  };
}

export function subscribeDeviceTelemetry(
  callback: (snapshot: DeviceTelemetrySnapshot) => void
): () => void {
  let active = true;
  let batteryRef: BatteryManagerLike | null = null;
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
  const conn: NetworkInfoLike | null = nav
    ? nav.connection || nav.mozConnection || nav.webkitConnection || null
    : null;

  const emit = async () => {
    const snap = await readLiveDeviceTelemetry();
    if (active) callback(snap);
  };

  emit();

  if (nav && typeof nav.getBattery === 'function') {
    nav
      .getBattery()
      .then((bat: BatteryManagerLike) => {
        if (!active) return;
        cachedBattery = bat;
        batteryRef = bat;
        bat.addEventListener?.('levelchange', emit);
        bat.addEventListener?.('chargingchange', emit);
        emit();
      })
      .catch(() => {
        // Battery API blocked or unsupported
      });
  }

  conn?.addEventListener?.('change', emit);
  if (typeof window !== 'undefined') {
    window.addEventListener('online', emit);
    window.addEventListener('offline', emit);
  }

  const pollId = setInterval(emit, 15000);

  return () => {
    active = false;
    clearInterval(pollId);
    batteryRef?.removeEventListener?.('levelchange', emit);
    batteryRef?.removeEventListener?.('chargingchange', emit);
    conn?.removeEventListener?.('change', emit);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', emit);
      window.removeEventListener('offline', emit);
    }
  };
}

export function getCachedLastKnownMapGps(): LastKnownMapGps | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_KNOWN_MAP_GPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastKnownMapGps;
    if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function updateLastKnownMapGps(fix: LastKnownMapGps): Promise<void> {
  if (typeof fix.accuracy === 'number' && Number.isFinite(fix.accuracy)) {
    latestGpsAccuracy = Math.round(fix.accuracy);
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LAST_KNOWN_MAP_GPS_KEY, JSON.stringify(fix));
      window.dispatchEvent(new CustomEvent('camgo-map-gps-updated', { detail: fix }));
    } catch {
      // ignore quota error
    }
  }
  try {
    const idb = await getTelemetryDb();
    await idb.put(STORE_TELEMETRY_STATE, { key: 'last_known_map_gps', value: fix });
  } catch {
    // IndexedDB unavailable
  }
}

export async function getIndexedDbLastKnownMapGps(): Promise<LastKnownMapGps | null> {
  const local = getCachedLastKnownMapGps();
  try {
    const idb = await getTelemetryDb();
    const rec = await idb.get(STORE_TELEMETRY_STATE, 'last_known_map_gps');
    const idbFix = rec?.value as LastKnownMapGps | undefined;
    if (idbFix && typeof idbFix.lat === 'number' && typeof idbFix.lng === 'number') {
      if (!local) return idbFix;
      return new Date(idbFix.timestamp).getTime() >= new Date(local.timestamp).getTime()
        ? idbFix
        : local;
    }
  } catch {
    // ignore idb error
  }
  return local;
}

/**
 * Resolves the highest-priority GPS coordinate for SOS dispatch:
 * 1. Fresh live navigator.geolocation fix (within timeoutMs)
 * 2. Latest interactive map / IndexedDB / active safety session GPS coordinate
 * 3. Active trailhead pin if trail selected
 * 4. Cameron Highlands central highland fallback (only if nothing else exists)
 */
export async function resolveBestSosCoordinates(
  timeoutMs = 5500
): Promise<LastKnownMapGps> {
  const cachedMapFix = await getIndexedDbLastKnownMapGps();
  const activeSession = getCachedActiveTrailSession();

  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try {
      const livePos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 10000,
        });
      });

      const activeTrailId =
        activeSession && activeSession.status !== 'completed' ? activeSession.trailId : undefined;
      const activeTrailName =
        activeSession && activeSession.status !== 'completed' ? activeSession.trailName : undefined;

      const fix: LastKnownMapGps = {
        lat: livePos.coords.latitude,
        lng: livePos.coords.longitude,
        altitude: livePos.coords.altitude || cachedMapFix?.altitude || 1450,
        accuracy: livePos.coords.accuracy ? Math.round(livePos.coords.accuracy) : null,
        timestamp: new Date().toISOString(),
        source: 'live_gps',
        ...(activeTrailId ? { trailId: activeTrailId } : {}),
        ...(activeTrailName ? { trailName: activeTrailName } : {}),
      };
      await updateLastKnownMapGps(fix);
      return fix;
    } catch {
      // Live GPS lost/timed out under canopy -> fall back to map/IndexedDB/session fix
    }
  }

  if (
    cachedMapFix &&
    cachedMapFix.source !== 'trailhead' &&
    cachedMapFix.source !== 'highland_fallback'
  ) {
    const activeTrailId =
      activeSession && activeSession.status !== 'completed' ? activeSession.trailId : undefined;
    const activeTrailName =
      activeSession && activeSession.status !== 'completed' ? activeSession.trailName : undefined;

    return {
      lat: cachedMapFix.lat,
      lng: cachedMapFix.lng,
      altitude: cachedMapFix.altitude,
      accuracy: cachedMapFix.accuracy,
      timestamp: cachedMapFix.timestamp,
      source: cachedMapFix.source === 'live_gps' ? 'map_watch' : cachedMapFix.source,
      ...(activeTrailId ? { trailId: activeTrailId } : {}),
      ...(activeTrailName ? { trailName: activeTrailName } : {}),
    };
  }

  if (
    activeSession &&
    activeSession.status !== 'completed' &&
    typeof activeSession.lastKnownLat === 'number' &&
    typeof activeSession.lastKnownLng === 'number'
  ) {
    return {
      lat: activeSession.lastKnownLat,
      lng: activeSession.lastKnownLng,
      altitude: activeSession.currentAltitude || 1500,
      accuracy: activeSession.telemetry?.gpsAccuracy ?? null,
      timestamp: activeSession.updatedAt || activeSession.startedAt,
      source: 'cached_idb',
      trailId: activeSession.trailId,
      trailName: activeSession.trailName,
    };
  }

  return {
    lat: 4.472145,
    lng: 101.376829,
    altitude: 1440,
    accuracy: null,
    timestamp: new Date().toISOString(),
    source: 'highland_fallback',
  };
}

export function getCachedActiveTrailSession(): TrailSafetySession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = safeLocalGet(ACTIVE_TRAIL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrailSafetySession;
    if (
      !parsed ||
      parsed.status === 'completed' ||
      (parsed.status as string) === 'safe' ||
      parsed.isActive === false ||
      Boolean(parsed.checkedOutAt)
    ) {
      return null;
    }
    const startedMs = parsed.startedAt ? new Date(parsed.startedAt).getTime() : 0;
    const isFresh = startedMs > 0 && Date.now() - startedMs < 24 * 3600 * 1000;
    if (!isFresh && parsed.status !== 'sos' && parsed.status !== 'overdue') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveActiveTrailSessionToIdb(
  session: TrailSafetySession | null
): Promise<void> {
  try {
    const idb = await getTelemetryDb();
    if (!session) {
      await idb.delete(STORE_TELEMETRY_STATE, 'active_trail_session');
    } else {
      await idb.put(STORE_TELEMETRY_STATE, {
        key: 'active_trail_session',
        value: session,
      });
    }
  } catch {
    // IndexedDB unavailable
  }
}

export async function getActiveTrailSessionFromIdb(): Promise<TrailSafetySession | null> {
  try {
    const idb = await getTelemetryDb();
    const rec = await idb.get(STORE_TELEMETRY_STATE, 'active_trail_session');
    const parsed = rec?.value as TrailSafetySession | undefined;
    if (
      !parsed ||
      parsed.status === 'completed' ||
      (parsed.status as string) === 'safe' ||
      parsed.isActive === false ||
      Boolean(parsed.checkedOutAt)
    ) {
      return null;
    }
    const startedMs = parsed.startedAt ? new Date(parsed.startedAt).getTime() : 0;
    const isFresh = startedMs > 0 && Date.now() - startedMs < 24 * 3600 * 1000;
    if (!isFresh && parsed.status !== 'sos' && parsed.status !== 'overdue') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedActiveTrailSession(session: TrailSafetySession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      safeLocalRemove(ACTIVE_TRAIL_SESSION_KEY);
    } else {
      safeLocalSet(ACTIVE_TRAIL_SESSION_KEY, JSON.stringify(session));
    }
    window.dispatchEvent(new CustomEvent('camgo-trail-session-updated', { detail: session }));
  } catch {
    // ignore storage error (in-memory & IndexedDB backup still run)
  }
  void saveActiveTrailSessionToIdb(session);
}

export async function clearCachedTrailSessionAndGps(): Promise<void> {
  saveCachedActiveTrailSession(null);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(LAST_KNOWN_MAP_GPS_KEY);
    } catch {
      // ignore storage error
    }
  }
  try {
    const idb = await getTelemetryDb();
    await idb.delete(STORE_TELEMETRY_STATE, 'last_known_map_gps');
    await idb.delete(STORE_TELEMETRY_STATE, 'active_trail_session');
    await idb.clear(STORE_SESSION_OUTBOX);
  } catch {
    // IndexedDB unavailable
  }
}

export async function getQueuedTrailSessionCount(): Promise<number> {
  try {
    const idb = await getTelemetryDb();
    const all = await idb.getAll(STORE_SESSION_OUTBOX);
    return all.length;
  } catch {
    return 0;
  }
}

async function queueSessionForOfflineSync(session: TrailSafetySession): Promise<void> {
  saveCachedActiveTrailSession(session.status === 'completed' ? null : session);
  try {
    const idb = await getTelemetryDb();
    await idb.put(STORE_SESSION_OUTBOX, {
      ...session,
      queuedAt: new Date().toISOString(),
    });
  } catch {
    // ignore idb error
  }
}

export function syncTrailSessionDerivedFields(
  session: TrailSafetySession,
  nowIso = new Date().toISOString()
): TrailSafetySession {
  const emergencyPhone = session.emergencyContactPhone || session.emergencyContact || '';
  const hasValidPrimaryCoords = isValidGpsCoord(session.lastKnownLat, session.lastKnownLng);
  const fallbackLoc = session.currentLocation;
  const hasValidFallbackCoords =
    fallbackLoc && isValidGpsCoord(fallbackLoc.lat, fallbackLoc.lng);

  const safeLat = hasValidPrimaryCoords
    ? session.lastKnownLat
    : hasValidFallbackCoords
    ? fallbackLoc!.lat
    : session.lastKnownLat;
  const safeLng = hasValidPrimaryCoords
    ? session.lastKnownLng
    : hasValidFallbackCoords
    ? fallbackLoc!.lng
    : session.lastKnownLng;

  return {
    ...session,
    lastKnownLat: safeLat,
    lastKnownLng: safeLng,
    lastKnownCoords: isValidGpsCoord(safeLat, safeLng)
      ? `${safeLat.toFixed(6)}, ${safeLng.toFixed(6)}`
      : session.lastKnownCoords,
    emergencyContact: emergencyPhone,
    emergencyContactPhone: emergencyPhone,
    lastUpdatedAt: session.lastUpdatedAt || nowIso,
    updatedAt: session.updatedAt || nowIso,
    currentLocation: isValidGpsCoord(safeLat, safeLng)
      ? {
          lat: safeLat,
          lng: safeLng,
          altitude: Math.round(
            session.currentAltitude ?? session.currentLocation?.altitude ?? 1450
          ),
          accuracy:
            session.telemetry?.gpsAccuracy ??
            session.currentLocation?.accuracy ??
            null,
          batteryLevel:
            session.telemetry?.batteryPercent ??
            session.currentLocation?.batteryLevel ??
            null,
        }
      : session.currentLocation,
  };
}

function mergeTrailBreadcrumbs(
  existing: TrailBreadcrumbPoint[] = [],
  incoming: TrailBreadcrumbPoint[] = []
): TrailBreadcrumbPoint[] {
  const seen = new Set<string>();
  const combined: TrailBreadcrumbPoint[] = [];
  for (const pt of [...existing, ...incoming]) {
    if (!pt || !isValidGpsCoord(pt.lat, pt.lng)) continue;
    const key = `${pt.timestamp || ''}|${pt.lat.toFixed(5)}|${pt.lng.toFixed(5)}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(pt);
    }
  }
  combined.sort(
    (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
  );
  return combined.slice(-250);
}

/**
 * Persists trail safety session + breadcrumbs + live telemetry silently to Firestore (`safety_sessions`),
 * transparently queueing in IndexedDB whenever offline or signal drops.
 */
export async function syncTrailSessionToCloudOrQueue(
  session: TrailSafetySession,
  isNew = false
): Promise<{ synced: boolean; queuedOffline: boolean }> {
  const nowIso = new Date().toISOString();
  const normalizedSession = syncTrailSessionDerivedFields(
    {
      ...session,
      breadcrumbs: mergeTrailBreadcrumbs([], session.breadcrumbs || []),
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    },
    nowIso
  );

  saveCachedActiveTrailSession(
    normalizedSession.status === 'completed' ? null : normalizedSession
  );

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!db || !isOnline) {
    await queueSessionForOfflineSync(normalizedSession);
    return { synced: false, queuedOffline: true };
  }

  const docPath = `safety_sessions/${normalizedSession.id}`;
  try {
    const payload: Record<string, unknown> = {
      ...normalizedSession,
      breadcrumbs: normalizedSession.breadcrumbs.slice(-250),
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
      serverUpdatedAt: serverTimestamp(),
      ...(isNew ? { serverStartedAt: serverTimestamp() } : {}),
    };

    if (!isValidGpsCoord(normalizedSession.lastKnownLat, normalizedSession.lastKnownLng)) {
      delete payload.lastKnownLat;
      delete payload.lastKnownLng;
      delete payload.lastKnownCoords;
      delete payload.currentLocation;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        setDoc(doc(db, 'safety_sessions', normalizedSession.id), payload, { merge: true }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Firestore sync timeout')), 4000);
        }),
      ]);
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }

    try {
      const idb = await getTelemetryDb();
      await idb.delete(STORE_SESSION_OUTBOX, normalizedSession.id);
    } catch {
      // ignore idb cleanup error
    }

    return { synced: true, queuedOffline: false };
  } catch (error) {
    logFirestorePermissionContext(
      error,
      isNew ? OperationType.CREATE : OperationType.WRITE,
      docPath
    );
    await queueSessionForOfflineSync(normalizedSession);
    return { synced: false, queuedOffline: true };
  }
}

export async function flushPendingTrailSessions(): Promise<number> {
  if (!db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 0;
  }
  try {
    const idb = await getTelemetryDb();
    const pending = (await idb.getAll(STORE_SESSION_OUTBOX)) as TrailSafetySession[];
    if (pending.length === 0) return 0;

    pending.sort(
      (a, b) => new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime()
    );

    let flushed = 0;
    for (const item of pending) {
      try {
        const isDone =
          item.status === 'completed' ||
          (item.status as string) === 'safe' ||
          item.isActive === false ||
          Boolean(item.checkedOutAt);
        const normalized = syncTrailSessionDerivedFields(
          {
            ...item,
            ...(isDone
              ? {
                  status: 'completed',
                  isActive: false,
                  alertArmed: false,
                  overdueAlertSent: true,
                }
              : {}),
            breadcrumbs: mergeTrailBreadcrumbs([], item.breadcrumbs || []),
          },
          item.updatedAt || new Date().toISOString()
        );
        const cleanItem: Record<string, unknown> = { ...normalized };
        delete cleanItem.queuedAt;
        if (isDone) {
          cleanItem.completedAt = item.completedAt || serverTimestamp();
        }
        if (!isValidGpsCoord(normalized.lastKnownLat, normalized.lastKnownLng)) {
          delete cleanItem.lastKnownLat;
          delete cleanItem.lastKnownLng;
          delete cleanItem.lastKnownCoords;
          delete cleanItem.currentLocation;
        }
        await setDoc(doc(db, 'safety_sessions', item.id), cleanItem, { merge: true });
        await idb.delete(STORE_SESSION_OUTBOX, item.id);
        flushed += 1;
      } catch (err) {
        logFirestorePermissionContext(err, OperationType.WRITE, `safety_sessions/${item.id}`);
      }
    }
    return flushed;
  } catch {
    return 0;
  }
}

/**
 * Captures a Quick Ping GPS checkpoint (at check-in, app resume, or manual junction/summit ping),
 * saves it offline immediately in localStorage + IndexedDB, and syncs to Firestore automatically
 * when cellular data is available.
 */
export async function recordQuickPingLocation(
  session: TrailSafetySession,
  coords: {
    lat: number;
    lng: number;
    altitude?: number;
    accuracy?: number | null;
    source?: GpsCoordSource;
    note?: string;
  },
  telemetry: DeviceTelemetrySnapshot
): Promise<{
  session: TrailSafetySession;
  synced: boolean;
  queuedOffline: boolean;
}> {
  const nowIso = new Date().toISOString();
  const alt =
    typeof coords.altitude === 'number' && Number.isFinite(coords.altitude)
      ? Math.round(coords.altitude)
      : session.currentAltitude || 1450;

  const pingPoint: TrailBreadcrumbPoint = {
    lat: coords.lat,
    lng: coords.lng,
    altitude: alt,
    time: new Date().toLocaleTimeString('en-MY', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    timestamp: nowIso,
    accuracy: coords.accuracy ?? null,
    isQuickPing: true,
    note: coords.note || 'Quick Ping',
  };

  await updateLastKnownMapGps({
    lat: coords.lat,
    lng: coords.lng,
    altitude: alt,
    accuracy: coords.accuracy ?? null,
    timestamp: nowIso,
    source: coords.source || 'live_gps',
    trailId: session.trailId,
    trailName: session.trailName,
  });

  const existingCrumbs = Array.isArray(session.breadcrumbs) ? session.breadcrumbs : [];
  const nextSession: TrailSafetySession = {
    ...session,
    lastKnownLat: coords.lat,
    lastKnownLng: coords.lng,
    lastKnownCoords: `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`,
    currentAltitude: alt,
    coordSource: coords.source || 'live_gps',
    lastQuickPingAt: nowIso,
    breadcrumbs: [...existingCrumbs, pingPoint].slice(-250),
    telemetry,
    updatedAt: nowIso,
  };

  const syncResult = await syncTrailSessionToCloudOrQueue(nextSession, false);
  return {
    session: nextSession,
    ...syncResult,
  };
}

export function normalizeMalaysianWhatsAppPhone(phone: string): string {
  // Strip whitespace, dashes, parentheses, plus sign, and any non-digit characters
  let clean = (phone || '').trim().replace(/[^0-9]/g, '');
  if (!clean) return '';
  if (clean.startsWith('0')) {
    clean = '60' + clean.substring(1);
  }
  return clean;
}

export function buildSmsLink(phone: string, message: string): string {
  const clean = (phone || '').replace(/[^0-9+]/g, '');
  const isIOS =
    typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  return `sms:${clean}${isIOS ? '&' : '?'}body=${encodeURIComponent(message)}`;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const normalized = normalizeMalaysianWhatsAppPhone(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function formatExpectedReturnTimeLabel(expectedReturnAt: string): string {
  try {
    return new Date(expectedReturnAt).toLocaleTimeString('en-MY', {
      timeZone: 'Asia/Kuala_Lumpur',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return expectedReturnAt;
  }
}

export function buildSafeCheckInWhatsAppMessage(session: TrailSafetySession): string {
  const etaStr = formatExpectedReturnTimeLabel(session.expectedReturnAt);
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const contactName = session.emergencyContactName?.trim() || 'Emergency Contact';
  return `Hi ${contactName}, I have just started hiking ${session.trailName} in Cameron Highlands via CamGo Safe Check-In. Expected return: ${etaStr}. Track my live GPS location & safety status here: ${trackingUrl}`;
}

export function buildSafeCheckoutWhatsAppUrl(session: TrailSafetySession): string {
  const contactName = session.emergencyContactName?.trim() || 'Emergency Contact';
  const phone = session.emergencyContactPhone || session.emergencyContact || '';
  const msg = `Hi ${contactName}, I have safely exited ${session.trailName} in Cameron Highlands and ended my CamGo Safe Check-In. Thank you!`;
  return buildWhatsAppLink(phone, msg);
}

/**
 * Dispatches initial hiker check-in status alert to designated Emergency Contact.
 */
export async function sendInitialTrailCheckInAlert(
  session: TrailSafetySession
): Promise<TrailContactNotificationResult> {
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const msg = buildSafeCheckInWhatsAppMessage(session);
  const contactPhone = session.emergencyContactPhone || session.emergencyContact;

  const smsUrl = buildSmsLink(contactPhone, msg);
  const whatsappUrl = buildWhatsAppLink(contactPhone, msg);

  let channel = 'Ready SMS/WhatsApp + Live Tracking Link';
  let realSmsDelivered = false;

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const resp = await fetch('/api/trails/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          eventType: 'trail_checkin_started',
          hikerName: session.hikerName,
          trailName: session.trailName,
          expectedHours: session.expectedHours,
          expectedReturnAt: session.expectedReturnAt,
          groupSize: session.groupSize,
          emergencyContact: session.emergencyContact,
          emergencyContactName: session.emergencyContactName,
          coordinates: { lat: session.lastKnownLat, lng: session.lastKnownLng },
          trackingUrl,
          telemetry: session.telemetry,
          message: msg,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        channel = json.channel || channel;
        realSmsDelivered = Boolean(json.realSmsDelivered);
      }
    } catch {
      // Non-fatal
    }
  }

  return {
    success: true,
    message: msg,
    smsUrl,
    whatsappUrl,
    trackingUrl,
    channel,
    realSmsDelivered,
  };
}

/**
 * 5-Minute Failsafe Start Alert:
 * Automatically triggered if the hiker tapped Record Trail and skipped/forgot manual WhatsApp/SMS.
 */
export async function triggerFiveMinuteAutoStartAlert(
  session: TrailSafetySession
): Promise<TrailContactNotificationResult> {
  const etaStr = new Date(session.expectedReturnAt).toLocaleTimeString('en-MY', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const startStr = new Date(session.recordingStartedAt || session.startedAt).toLocaleTimeString('en-MY', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const mapsUrl = `https://www.google.com/maps?q=${session.lastKnownLat},${session.lastKnownLng}`;

  const msg = `CAMGO AUTO START ALERT (5-Min Failsafe): ${session.hikerName} started recording on ${session.trailName} at ${startStr}. Expected return: ${session.expectedHours} hours (~${etaStr}). Watch Live Footprint Map: ${trackingUrl} | Trailhead Pin: ${mapsUrl}`;

  const updatedSession: TrailSafetySession = {
    ...session,
    autoStartAlertSent: true,
    autoStartAlertAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await syncTrailSessionToCloudOrQueue(updatedSession, false);

  let channel = 'Automated 5-Minute Backend Notification Dispatch';
  let realSmsDelivered = false;

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const resp = await fetch('/api/trails/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          eventType: 'trail_auto_start_5m',
          hikerName: session.hikerName,
          trailName: session.trailName,
          expectedHours: session.expectedHours,
          expectedReturnAt: session.expectedReturnAt,
          groupSize: session.groupSize,
          emergencyContact: session.emergencyContact,
          emergencyContactName: session.emergencyContactName,
          coordinates: { lat: session.lastKnownLat, lng: session.lastKnownLng },
          trackingUrl,
          telemetry: session.telemetry,
          message: msg,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        channel = json.channel || channel;
        realSmsDelivered = Boolean(json.realSmsDelivered);
      }
    } catch {
      // queued via session flag
    }
  }

  return {
    success: true,
    message: msg,
    smsUrl: buildSmsLink(session.emergencyContact, msg),
    whatsappUrl: buildWhatsAppLink(session.emergencyContact, msg),
    trackingUrl,
    channel,
    realSmsDelivered,
  };
}

/**
 * Motion Dead-Man Switch Stage 1 (15 Minutes Zero Movement):
 * Notifies Emergency Contact of prolonged stillness & logs stage 1 event.
 */
export async function triggerInactivityStage1Alert(
  session: TrailSafetySession,
  latestGps: LastKnownMapGps,
  telemetry: DeviceTelemetrySnapshot
): Promise<TrailContactNotificationResult> {
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const mapsUrl = `https://www.google.com/maps?q=${latestGps.lat},${latestGps.lng}`;
  const msg = `⚠️ CAMGO 15-MIN STILLNESS WARNING: No motion detected from ${session.hikerName} on ${session.trailName} for 15 minutes. Live Footprint Map: ${trackingUrl} | Last GPS: ${mapsUrl} | Bat: ${telemetry.batteryPercent ?? 'N/A'}%`;

  const updated: TrailSafetySession = {
    ...session,
    inactivityAlert1Sent: true,
    inactivityAlert1At: new Date().toISOString(),
    lastKnownLat: latestGps.lat,
    lastKnownLng: latestGps.lng,
    lastKnownCoords: `${latestGps.lat.toFixed(6)}, ${latestGps.lng.toFixed(6)}`,
    currentAltitude: latestGps.altitude,
    telemetry,
    updatedAt: new Date().toISOString(),
  };
  await syncTrailSessionToCloudOrQueue(updated, false);

  let channel = 'Stage 1 Stillness Alert Dispatched';
  let realSmsDelivered = false;

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const subscriptions = await fetchSessionPushSubscriptions(session.id);
      const resp = await fetch('/api/trails/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          eventType: 'inactivity_warning_15m',
          hikerName: session.hikerName,
          trailName: session.trailName,
          emergencyContact: session.emergencyContact,
          coordinates: { lat: latestGps.lat, lng: latestGps.lng },
          trackingUrl,
          stillnessMinutes: 15,
          telemetry,
          subscriptions,
          message: msg,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        channel = json.channel || channel;
        realSmsDelivered = Boolean(json.realSmsDelivered);
      }
    } catch {
      // non-fatal
    }
  }

  return {
    success: true,
    message: msg,
    smsUrl: buildSmsLink(session.emergencyContact, msg),
    whatsappUrl: buildWhatsAppLink(session.emergencyContact, msg),
    trackingUrl,
    channel,
    realSmsDelivered,
  };
}

/**
 * Motion Dead-Man Switch Stage 2 (30 Minutes Continuous No Movement):
 * Escalates and dispatches Critical Alert with exact GPS, battery, and trail telemetry
 * to BOTH Emergency Contact AND CamGo Admin.
 */
export async function triggerInactivityStage2CriticalAlert(
  session: TrailSafetySession,
  latestGps: LastKnownMapGps,
  telemetry: DeviceTelemetrySnapshot,
  emergencyCard?: EmergencyCard
): Promise<{
  sosOutcome: SosDispatchOutcome;
  smsUrl: string;
  whatsappUrl: string;
  trackingUrl: string;
  alertMessage: string;
}> {
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const mapsUrl = `https://www.google.com/maps?q=${latestGps.lat},${latestGps.lng}`;
  const alertMessage = [
    `🚨 CAMGO CRITICAL 30-MIN IMMOBILITY ALERT 🚨`,
    `Hiker: ${session.hikerName} (Group: ${session.groupSize})`,
    `Trail: ${session.trailName}`,
    `Status: Zero physical motion or GPS movement for 30 continuous minutes.`,
    `📍 Last GPS (${latestGps.source}): ${latestGps.lat.toFixed(6)}, ${latestGps.lng.toFixed(6)}`,
    `🥾 Live Footprint Map: ${trackingUrl}`,
    `🗺️ Maps Pin: ${mapsUrl}`,
    `🔋 Battery: ${telemetry.batteryPercent ?? 'N/A'}%${telemetry.isCharging ? ' (Charging)' : ''} | 📶 ${telemetry.signalLabel}`,
  ].join('\n');

  const updated: TrailSafetySession = {
    ...session,
    status: 'overdue',
    inactivityAlert2Sent: true,
    inactivityAlert2At: new Date().toISOString(),
    lastKnownLat: latestGps.lat,
    lastKnownLng: latestGps.lng,
    lastKnownCoords: `${latestGps.lat.toFixed(6)}, ${latestGps.lng.toFixed(6)}`,
    currentAltitude: latestGps.altitude,
    telemetry,
    updatedAt: new Date().toISOString(),
  };
  await syncTrailSessionToCloudOrQueue(updated, false);

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const broadcastId = `inactivity30-${session.id}`;
    try {
      await setDoc(
        doc(db, 'broadcast_notifications', broadcastId),
        {
          id: broadcastId,
          event: 'sos_alert',
          priority: 'critical',
          payload: {
            title: `CRITICAL 30M ZERO MOVEMENT: ${session.hikerName} on ${session.trailName}`,
            message: `No motion for 30 continuous minutes. Last GPS: ${latestGps.lat.toFixed(5)}, ${latestGps.lng.toFixed(5)}. Bat: ${telemetry.batteryPercent ?? '?'}% (${telemetry.signalLabel}).`,
            sender: session.hikerName,
            location: `${latestGps.lat.toFixed(5)}, ${latestGps.lng.toFixed(5)}`,
            phone: session.emergencyContact || '999',
            trailName: session.trailName,
            trackingUrl,
            mapsUrl,
            triggerSource: 'inactivity_30m',
            telemetry,
          },
          timestamp: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      logFirestorePermissionContext(
        err,
        OperationType.WRITE,
        `broadcast_notifications/${broadcastId}`
      );
    }
  }

  const sosOutcome = await sendOrQueueEmergencySos({
    lat: latestGps.lat,
    lng: latestGps.lng,
    accuracy: latestGps.accuracy,
    userHandle: session.hikerName || 'Highland Hiker',
    sosType: 'stranded_lost',
    severity: 'critical',
    recipientPhone: session.emergencyContact || '999',
    emergencyCard,
    trailName: session.trailName,
    trailSessionId: session.id,
    triggerSource: 'inactivity_30m',
    coordSource: latestGps.source,
    telemetry,
  });

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const subscriptions = await fetchSessionPushSubscriptions(session.id);
      await Promise.all([
        fetch('/api/emergency/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientPhone: session.emergencyContact || '999',
            senderName: session.hikerName,
            coordinates: { lat: latestGps.lat, lng: latestGps.lng },
            emergencyCard,
            trailName: session.trailName,
            triggerSource: 'inactivity_30m',
            telemetry,
          }),
        }),
        fetch('/api/trails/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: session.id,
            eventType: 'inactivity_critical_30m',
            hikerName: session.hikerName,
            trailName: session.trailName,
            emergencyContact: session.emergencyContact,
            coordinates: { lat: latestGps.lat, lng: latestGps.lng },
            trackingUrl,
            stillnessMinutes: 30,
            telemetry,
            subscriptions,
            message: alertMessage,
          }),
        }),
      ]);
    } catch {
      // Offline queue handles retries
    }
  }

  return {
    sosOutcome,
    smsUrl: buildSmsLink(session.emergencyContact || '999', alertMessage),
    whatsappUrl: buildWhatsAppLink(session.emergencyContact || '999', alertMessage),
    trackingUrl,
    alertMessage,
  };
}

/**
 * Trigger 1: Automated Overdue Timer Alert ->
 * Notifies BOTH the user's Emergency Contact AND CamGo Admin with last known GPS + device telemetry.
 */
export async function triggerOverdueTrailAlert(
  session: TrailSafetySession,
  latestGps: LastKnownMapGps,
  telemetry: DeviceTelemetrySnapshot,
  emergencyCard?: EmergencyCard
): Promise<{
  aborted?: boolean;
  sosOutcome: SosDispatchOutcome;
  smsUrl: string;
  whatsappUrl: string;
  trackingUrl: string;
  alertMessage: string;
}> {
  const trackingUrl = buildTrailTrackingUrl(session.id, session.trackingToken);
  const currentStatus = session.status as string;

  // STRICT OVERDUE GUARD: Abort immediately if session is completed/safe, inactive, disarmed, or already checked out
  if (
    currentStatus === 'completed' ||
    currentStatus === 'safe' ||
    currentStatus !== 'active' ||
    session.isActive !== true ||
    session.alertArmed === false ||
    Boolean(session.completedAt) ||
    Boolean(session.checkedOutAt)
  ) {
    return {
      aborted: true,
      sosOutcome: {
        id: `aborted-${session.id}`,
        synced: false,
        queuedOffline: false,
        channel: 'Aborted (Session already completed/safe)',
      } as unknown as SosDispatchOutcome,
      smsUrl: '',
      whatsappUrl: '',
      trackingUrl,
      alertMessage: '',
    };
  }

  const mapsUrl = `https://www.google.com/maps?q=${latestGps.lat},${latestGps.lng}`;
  const alertMessage = [
    `🚨 CAMGO OVERDUE HIKER ALERT 🚨`,
    `Hiker: ${session.hikerName} (Group: ${session.groupSize})`,
    `Trail: ${session.trailName}`,
    `Expected Return: ${session.expectedHours}h (EXPIRED)`,
    `📍 Last Known Location (Quick Ping): ${latestGps.lat.toFixed(6)}, ${latestGps.lng.toFixed(6)}`,
    `🥾 Live Tracking Link: ${trackingUrl}`,
    `🗺️ Map: ${mapsUrl}`,
    `🔋 Battery: ${telemetry.batteryPercent ?? 'N/A'}%${telemetry.isCharging ? ' (Charging)' : ''} | 📶 ${telemetry.signalLabel}`,
    `📞 Emergency Contact: ${session.emergencyContact || '999'}`,
  ].join('\n');

  const overdueSession: TrailSafetySession = {
    ...session,
    status: 'overdue',
    overdueTriggeredAt: new Date().toISOString(),
    overdueAlertSent: true,
    lastKnownCoords: `${latestGps.lat.toFixed(6)}, ${latestGps.lng.toFixed(6)}`,
    lastKnownLat: latestGps.lat,
    lastKnownLng: latestGps.lng,
    currentAltitude: latestGps.altitude,
    coordSource: latestGps.source,
    telemetry,
    updatedAt: new Date().toISOString(),
  };

  await syncTrailSessionToCloudOrQueue(overdueSession, false);

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    const broadcastId = `overdue-${session.id}`;
    try {
      await setDoc(
        doc(db, 'broadcast_notifications', broadcastId),
        {
          id: broadcastId,
          event: 'sos_alert',
          priority: 'critical',
          payload: {
            title: `OVERDUE HIKER: ${session.hikerName} on ${session.trailName}`,
            message: `Expected ${session.expectedHours}h duration expired without check-out. Last GPS: ${latestGps.lat.toFixed(5)}, ${latestGps.lng.toFixed(5)}. Battery: ${telemetry.batteryPercent ?? '?'}% (${telemetry.signalLabel}).`,
            sender: session.hikerName,
            location: `${latestGps.lat.toFixed(5)}, ${latestGps.lng.toFixed(5)}`,
            phone: session.emergencyContact || '999',
            trailName: session.trailName,
            trackingUrl,
            mapsUrl,
            triggerSource: 'overdue_timer',
            telemetry,
          },
          timestamp: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      logFirestorePermissionContext(
        err,
        OperationType.WRITE,
        `broadcast_notifications/${broadcastId}`
      );
    }
  }

  const sosOutcome = await sendOrQueueEmergencySos({
    lat: latestGps.lat,
    lng: latestGps.lng,
    accuracy: latestGps.accuracy,
    userHandle: session.hikerName || 'Highland Hiker',
    sosType: 'stranded_lost',
    severity: 'critical',
    recipientPhone: session.emergencyContact || '999',
    emergencyCard,
    trailName: session.trailName,
    trailSessionId: session.id,
    triggerSource: 'overdue_timer',
    coordSource: latestGps.source,
    telemetry,
  });

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const subscriptions = await fetchSessionPushSubscriptions(session.id);
      await Promise.allSettled([
        fetch('/api/emergency/dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientPhone: session.emergencyContact || '999',
            senderName: session.hikerName,
            coordinates: { lat: latestGps.lat, lng: latestGps.lng },
            emergencyCard,
            trailName: session.trailName,
            triggerSource: 'overdue_timer',
            telemetry,
          }),
        }),
        fetch('/api/trails/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: session.id,
            eventType: 'overdue_timer',
            status: session.status,
            isActive: session.isActive,
            alertArmed: session.alertArmed,
            completedAt: session.completedAt || null,
            hikerName: session.hikerName,
            trailName: session.trailName,
            emergencyContact: session.emergencyContact,
            coordinates: { lat: latestGps.lat, lng: latestGps.lng },
            trackingUrl,
            telemetry,
            subscriptions,
            message: alertMessage,
          }),
        }),
      ]);
    } catch {
      // Already handled by /api/sos or IndexedDB queue
    }
  }

  return {
    sosOutcome,
    smsUrl: buildSmsLink(session.emergencyContact || '999', alertMessage),
    whatsappUrl: buildWhatsAppLink(session.emergencyContact || '999', alertMessage),
    trackingUrl,
    alertMessage,
  };
}

export async function markTrailSessionSos(
  session: TrailSafetySession,
  coords?: { lat: number; lng: number; altitude?: number; accuracy?: number | null },
  telemetry?: DeviceTelemetrySnapshot,
  alertReason = 'manual_sos'
): Promise<TrailSafetySession> {
  const nowIso = new Date().toISOString();
  const hasValidIncoming = coords && isValidGpsCoord(coords.lat, coords.lng);
  const lat = hasValidIncoming ? coords!.lat : session.lastKnownLat;
  const lng = hasValidIncoming ? coords!.lng : session.lastKnownLng;
  const alt = Math.round(coords?.altitude ?? session.currentAltitude ?? 1450);

  const sosSession: TrailSafetySession = syncTrailSessionDerivedFields(
    {
      ...session,
      status: 'sos',
      sosTriggeredAt: nowIso,
      alertReason,
      lastKnownLat: lat,
      lastKnownLng: lng,
      lastKnownCoords: isValidGpsCoord(lat, lng) ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : session.lastKnownCoords,
      currentAltitude: alt,
      telemetry: telemetry || session.telemetry,
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    },
    nowIso
  );

  await syncTrailSessionToCloudOrQueue(sosSession, false);
  return sosSession;
}

export async function pushLowBatteryAlertToSession(
  session: TrailSafetySession,
  batteryLevel: number | null,
  coords?: { lat: number; lng: number; altitude?: number; accuracy?: number | null },
  telemetry?: DeviceTelemetrySnapshot
): Promise<TrailSafetySession> {
  const nowIso = new Date().toISOString();
  const lat = coords?.lat ?? session.lastKnownLat;
  const lng = coords?.lng ?? session.lastKnownLng;
  const alt = Math.round(coords?.altitude ?? session.currentAltitude ?? 1450);
  const resolvedBattery =
    batteryLevel ?? telemetry?.batteryPercent ?? session.telemetry?.batteryPercent ?? null;

  const updatedTel: DeviceTelemetrySnapshot = {
    ...(telemetry || session.telemetry),
    batteryPercent: resolvedBattery,
    updatedAt: nowIso,
  };

  const nextSession: TrailSafetySession = syncTrailSessionDerivedFields(
    {
      ...session,
      lowBatteryAlert: true,
      batteryLevel: resolvedBattery,
      lastKnownLat: lat,
      lastKnownLng: lng,
      lastKnownCoords: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      currentAltitude: alt,
      telemetry: updatedTel,
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    },
    nowIso
  );

  await syncTrailSessionToCloudOrQueue(nextSession, false);
  return nextSession;
}

export async function markTrailSessionCheckedOut(
  session: TrailSafetySession,
  checkoutBeacon?: BeaconSnapshot | null
): Promise<void> {
  const nowIso = new Date().toISOString();
  const resolvedBeacon: BeaconSnapshot | null =
    checkoutBeacon ||
    (isValidGpsCoord(session.lastKnownLat, session.lastKnownLng)
      ? {
          lat: session.lastKnownLat,
          lng: session.lastKnownLng,
          altitude: session.currentAltitude ?? session.currentLocation?.altitude ?? null,
          accuracy: session.telemetry?.gpsAccuracy ?? session.currentLocation?.accuracy ?? null,
          batteryPercent: session.telemetry?.batteryPercent ?? session.batteryLevel ?? null,
          isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
          status: 'safe_checkout',
          recordedAt: nowIso,
        }
      : null);

  const completed: TrailSafetySession = syncTrailSessionDerivedFields(
    {
      ...session,
      status: 'completed',
      isActive: false,
      alertArmed: false,
      overdueAlertSent: true,
      checkedOutAt: nowIso,
      completedAt: nowIso,
      checkoutBeacon: resolvedBeacon,
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    },
    nowIso
  );

  // Immediately clear local active session & breadcrumbs so no stale resume/timer fires
  saveCachedActiveTrailSession(null);

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await setDoc(
        doc(db, 'safety_sessions', session.id),
        {
          status: 'completed',
          isActive: false,
          alertArmed: false,
          overdueAlertSent: true,
          checkedOutAt: nowIso,
          completedAt: serverTimestamp(),
          ...(resolvedBeacon ? { checkoutBeacon: resolvedBeacon } : {}),
          ...(session.arrivalRecord ? { arrivalRecord: session.arrivalRecord } : {}),
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
        },
        { merge: true }
      );
      void syncTrailSessionShadowDoc(session.id, {
        userId: session.userId || session.uid,
        hikerName: session.hikerName,
        trailId: session.trailId,
        trailName: session.trailName,
        status: 'completed',
        checkoutBeacon: resolvedBeacon,
        arrivalRecord: session.arrivalRecord ?? null,
        lastPingAt: resolvedBeacon?.recordedAt || session.lastPingAt || nowIso,
        batteryPercent: resolvedBeacon?.batteryPercent ?? session.batteryLevel ?? null,
        isOnline: true,
      });
      try {
        const idb = await getTelemetryDb();
        await idb.delete(STORE_SESSION_OUTBOX, session.id);
      } catch {
        // ignore idb cleanup error
      }
      dispatchTrailSessionSubscriberPush(completed, 'safe_checkout').catch(() => {});
      return;
    } catch (err) {
      logFirestorePermissionContext(err, OperationType.UPDATE, `safety_sessions/${session.id}`);
    }
  }

  await queueSessionForOfflineSync(completed);
}

export interface NewTrailIncidentInput {
  category:
    | 'minor_injury'
    | 'medical_exhaustion'
    | 'off_trail'
    | 'weather_hold'
    | 'equipment_failure'
    | 'sos_false_alarm'
    | 'rescue_dispatched'
    | 'note';
  severity: 'low' | 'medium' | 'high' | 'critical';
  note: string;
  actionTaken: string;
  guideName: string;
}

export interface StoredTrailIncident extends NewTrailIncidentInput {
  id: string;
  sessionId: string;
  createdByUid?: string;
  createdAt: string;
}

export function subscribeTrailIncidents(
  sessionId: string,
  callback: (incidents: StoredTrailIncident[]) => void
): () => void {
  if (!db || !sessionId) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, 'safety_sessions', sessionId, 'incidents'),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        ...(d.data() as Omit<StoredTrailIncident, 'id'>),
        id: d.id,
        sessionId,
      })) as StoredTrailIncident[];
      callback(list);
    },
    (err) => {
      logFirestorePermissionContext(
        err,
        OperationType.LIST,
        `safety_sessions/${sessionId}/incidents`
      );
      callback([]);
    }
  );
}

export async function addTrailIncident(
  sessionId: string,
  input: NewTrailIncidentInput
): Promise<StoredTrailIncident> {
  const nowIso = new Date().toISOString();
  const id = `inc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const record: StoredTrailIncident = {
    id,
    sessionId,
    category: input.category,
    severity: input.severity,
    note: input.note.trim(),
    actionTaken: input.actionTaken.trim(),
    guideName: input.guideName.trim() || auth?.currentUser?.displayName || 'Jungle Guide',
    createdByUid: auth?.currentUser?.uid || undefined,
    createdAt: nowIso,
  };

  if (db) {
    await setDoc(doc(db, 'safety_sessions', sessionId, 'incidents', id), record);
  }
  return record;
}

export async function markRescueDispatched(
  session: TrailSafetySession,
  guideName: string,
  notes = 'Rescue team dispatched to last known coordinates.'
): Promise<StoredTrailIncident> {
  const incident = await addTrailIncident(session.id, {
    category: 'rescue_dispatched',
    severity: 'critical',
    note: notes,
    actionTaken: 'Dispatched SAR / Bomba / Guide team',
    guideName,
  });
  if (db) {
    try {
      await setDoc(
        doc(db, 'safety_sessions', session.id),
        {
          updatedAt: new Date().toISOString(),
          lastUpdatedAt: new Date().toISOString(),
          alertReason: 'rescue_dispatched',
        },
        { merge: true }
      );
    } catch (err) {
      logFirestorePermissionContext(err, OperationType.UPDATE, `safety_sessions/${session.id}`);
    }
  }
  return incident;
}

// =========================================================================
// MODULE 4: IndexedDB Offline Batch-Sync Helper (arrayUnion, 1 Write/Flush)
// =========================================================================
export interface QueuedBreadcrumbRecord extends TrailBreadcrumbPoint {
  id: string;
  sessionId: string;
  recordedAt: number;
}

export function buildSlimBreadcrumbPoint(
  pt: TrailBreadcrumbPoint,
  sessionId: string
): QueuedBreadcrumbRecord {
  const recordedAt =
    typeof pt.recordedAt === 'number' && Number.isFinite(pt.recordedAt)
      ? pt.recordedAt
      : new Date(pt.timestamp || Date.now()).getTime();
  const id =
    pt.id ||
    `${sessionId.slice(0, 6)}-${recordedAt.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    sessionId,
    recordedAt,
    lat: Number(pt.lat.toFixed(6)),
    lng: Number(pt.lng.toFixed(6)),
    altitude: Math.round(pt.altitude || 0),
    time:
      pt.time ||
      new Date(recordedAt).toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    timestamp: pt.timestamp || new Date(recordedAt).toISOString(),
    ...(typeof pt.accuracy === 'number' && Number.isFinite(pt.accuracy)
      ? { accuracy: Math.round(pt.accuracy) }
      : {}),
    ...(typeof pt.heading === 'number' && Number.isFinite(pt.heading)
      ? { heading: Math.round(pt.heading) }
      : {}),
    ...(pt.isQuickPing ? { isQuickPing: true } : {}),
    ...(pt.segmentBreak ? { segmentBreak: true } : {}),
    ...(pt.note ? { note: pt.note.slice(0, 80) } : {}),
  };
}

export async function queueBreadcrumbForBatchSync(
  sessionId: string,
  pt: TrailBreadcrumbPoint
): Promise<QueuedBreadcrumbRecord | null> {
  if (!sessionId || !isValidGpsCoord(pt.lat, pt.lng)) return null;
  const slim = buildSlimBreadcrumbPoint(pt, sessionId);
  try {
    const idb = await getTelemetryDb();
    await idb.put(STORE_BREADCRUMB_BATCH_QUEUE, slim);
    return slim;
  } catch {
    return null;
  }
}

export async function getQueuedBreadcrumbCount(sessionId?: string): Promise<number> {
  try {
    const idb = await getTelemetryDb();
    if (!sessionId) return (await idb.getAll(STORE_BREADCRUMB_BATCH_QUEUE)).length;
    const all = (await idb.getAllFromIndex(
      STORE_BREADCRUMB_BATCH_QUEUE,
      'sessionId',
      sessionId
    )) as QueuedBreadcrumbRecord[];
    return all.length;
  } catch {
    return 0;
  }
}

/**
 * Flushes queued offline breadcrumbs in a single Firestore updateDoc write
 * using arrayUnion(...batch) sorted chronologically by recordedAt.
 * Removes ONLY successfully synced IDs from IndexedDB after updateDoc resolves.
 */
export async function flushBreadcrumbBatchToFirestore(
  sessionId: string,
  extraFields?: Record<string, unknown>
): Promise<{ flushed: number; remaining: number; error?: string }> {
  if (!sessionId) return { flushed: 0, remaining: 0 };
  if (!db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { flushed: 0, remaining: await getQueuedBreadcrumbCount(sessionId) };
  }

  let pending: QueuedBreadcrumbRecord[] = [];
  try {
    const idb = await getTelemetryDb();
    pending = (await idb.getAllFromIndex(
      STORE_BREADCRUMB_BATCH_QUEUE,
      'sessionId',
      sessionId
    )) as QueuedBreadcrumbRecord[];
  } catch {
    return { flushed: 0, remaining: 0 };
  }

  if (pending.length === 0 && !extraFields) {
    return { flushed: 0, remaining: 0 };
  }

  // Sort chronologically and cap batch to keep doc safely under Firestore 1 MiB limit
  pending.sort((a, b) => (a.recordedAt || 0) - (b.recordedAt || 0));
  const batch = pending.slice(0, 60);
  const latest = batch.length > 0 ? batch[batch.length - 1] : null;
  const nowIso = new Date().toISOString();

  const slimForCloud = batch.map(({ sessionId: _sid, ...rest }) => rest);

  const payload: Record<string, unknown> = {
    ...(extraFields || {}),
    lastHeartbeatAt: nowIso,
    lastSyncedAt: serverTimestamp(),
    updatedAt: nowIso,
    lastUpdatedAt: nowIso,
  };

  if (slimForCloud.length > 0) {
    payload.breadcrumbs = arrayUnion(...slimForCloud);
  }
  if (latest) {
    payload.lastKnownLat = latest.lat;
    payload.lastKnownLng = latest.lng;
    payload.lastKnownCoords = `${latest.lat.toFixed(6)}, ${latest.lng.toFixed(6)}`;
    payload.currentAltitude = latest.altitude;
    payload.lastKnownLocation = {
      lat: latest.lat,
      lng: latest.lng,
      accuracy: latest.accuracy ?? null,
      heading: latest.heading ?? null,
      altitude: latest.altitude ?? null,
    };
  }

  try {
    await updateDoc(doc(db, 'safety_sessions', sessionId), payload);
    const idb = await getTelemetryDb();
    const tx = idb.transaction(STORE_BREADCRUMB_BATCH_QUEUE, 'readwrite');
    for (const item of batch) {
      await tx.store.delete(item.id);
    }
    await tx.done;
    const remaining = await getQueuedBreadcrumbCount(sessionId);
    return { flushed: batch.length, remaining };
  } catch (err) {
    logFirestorePermissionContext(err, OperationType.UPDATE, `safety_sessions/${sessionId}`);
    return {
      flushed: 0,
      remaining: pending.length,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function startOfflineBreadcrumbSyncListeners(
  getActiveSessionId: () => string | null,
  onSynced?: (count: number) => void
): () => void {
  const tryFlush = () => {
    const sid = getActiveSessionId();
    if (!sid) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    flushBreadcrumbBatchToFirestore(sid)
      .then((res) => {
        if (res.flushed > 0 && onSynced) onSynced(res.flushed);
      })
      .catch(() => {});
  };

  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      tryFlush();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', tryFlush);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', tryFlush);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

export async function appendSessionTimelineEvent(
  session: TrailSafetySession,
  entry: Omit<TrailTimelineLogEntry, 'id' | 'at'> & { at?: string }
): Promise<TrailTimelineLogEntry> {
  const logEntry: TrailTimelineLogEntry = {
    ...entry,
    id: `tl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: entry.at || new Date().toISOString(),
  };

  if (db && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      await updateDoc(doc(db, 'safety_sessions', session.id), {
        timelineLogs: arrayUnion(logEntry),
        updatedAt: logEntry.at,
        lastUpdatedAt: logEntry.at,
      });
    } catch {
      // Fallback: cached locally in session update
    }
  }
  return logEntry;
}

export function buildDistressSmsUrl(params: {
  recipientPhone: string;
  hikerName: string;
  trailName: string;
  reason: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  batteryPercent?: number | null;
}): string {
  const cleanPhone = (params.recipientPhone || '').replace(/[^\d+]/g, '');
  const hasCoords = isValidGpsCoord(params.lat, params.lng);
  const mapsUrl = hasCoords
    ? `https://maps.google.com/?q=${params.lat.toFixed(6)},${params.lng.toFixed(6)}`
    : 'N/A';
  const body = [
    `🚨 CAMGO TRAIL ALERT 🚨`,
    `Reason: ${params.reason}`,
    `Hiker: ${params.hikerName}`,
    `Trail: ${params.trailName}`,
    hasCoords
      ? `GPS: ${params.lat.toFixed(6)}, ${params.lng.toFixed(6)}${
          params.accuracy != null ? ` (±${Math.round(params.accuracy)}m)` : ''
        }`
      : `GPS: Unavailable`,
    `Map: ${mapsUrl}`,
    params.batteryPercent != null ? `Battery: ${Math.round(params.batteryPercent)}%` : null,
    `Time: ${new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`,
  ]
    .filter(Boolean)
    .join('\n');
  const isIos =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
  return `sms:${cleanPhone}${isIos ? '&' : '?'}body=${encodeURIComponent(body)}`;
}


