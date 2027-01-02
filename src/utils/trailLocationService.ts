/**
 * Hardened Trail Location Service & Capacitor-Ready Provider Abstraction
 *
 * Part 1 — PWA Hardening (fixes stuck beacons across iOS Safari & Android Chrome):
 *  - Resilient `watchPosition()` with `{ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }`
 *  - Auto-restart watcher + immediate one-shot `getCurrentPosition()` on
 *    `document.visibilitychange`, `window.focus`, and `window.online`
 *  - 25-second stale-fix watchdog (re-initializes watcher while page is visible)
 *  - Screen Wake Lock (`navigator.wakeLock.request('screen')`) with auto re-acquire
 *  - 6-second `AbortController` upload timeout wrapper (`fetchWithTimeout`)
 *  - Offline / Airplane Mode IndexedDB queue (`camgo_beacon_queue_v1`) flushed
 *    ascending by `capturedAt` with monotonic `incoming.capturedAt > existing.lastKnownAt` guard
 *  - Canopy/multipath GPS accuracy & hiker-speed drift filter + Spark write throttling
 *
 * Part 2 — Clean Provider Interface for Future Capacitor Native Upgrade:
 *  - `LocationProvider` (`start`, `stop`, `getCurrentFix`, `onFix`)
 *  - `WebPwaLocationProvider` (active default)
 *  - `CapacitorBackgroundLocationProvider` (documented stub, zero native imports)
 */

import { openDB, type IDBPDatabase } from 'idb';
import { isCapacitorNativePlatform } from './apkReleaseHelper';

export interface TrailLocationFix {
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  capturedAt: number; // epoch ms (clock-drift guarded)
  source: 'web_watch' | 'web_oneshot' | 'capacitor_bg';
}

export interface QueuedBeaconPing {
  id: string;
  sessionId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude?: number | null;
  capturedAt: number;
  attempts: number;
}

export type WakeLockNoticeState = 'active' | 'unsupported' | 'released' | 'idle';

export interface LocationProviderDiagnostics {
  running: boolean;
  lastFixAt: number | null;
  lastAccuracyM: number | null;
  preciseLocationWarning: boolean; // true when accuracy > 100m
  wakeLockState: WakeLockNoticeState;
  lastErrorCode: number | null;
  lastErrorMessage: string | null;
  restartCount: number;
}

export type LocationFixCallback = (fix: TrailLocationFix) => void;
export type LocationErrorCallback = (code: number, message: string) => void;
export type DiagnosticsCallback = (diag: LocationProviderDiagnostics) => void;

/**
 * Clean abstraction so the UI never owns raw geolocation listeners directly
 * and can swap to a native Capacitor foreground service later without UI rewrites.
 */
export interface LocationProvider {
  start(): Promise<void>;
  stop(): Promise<void>;
  getCurrentFix(): Promise<TrailLocationFix | null>;
  onFix(callback: LocationFixCallback): () => void;
}

export const HARDENED_GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 15000,
};

export const STALE_FIX_WATCHDOG_MS = 25_000;
export const BEACON_UPLOAD_TIMEOUT_MS = 6_000;
export const PRECISE_LOCATION_WARN_ACCURACY_M = 100;
export const MAX_PLAUSIBLE_HIKE_SPEED_MPS = 5.0; // ~18 km/h ceiling rejects canopy multipath jumps
export const MAX_CLOCK_SKEW_MS = 5 * 60_000; // reject device clock jumping >5m into the future

const BEACON_IDB_NAME = 'camgo_beacon_queue_v1';
const BEACON_IDB_VERSION = 1;
const STORE_BEACONS = 'beacons';

const MAX_QUEUED_BEACONS = 600; // protects against unbounded IndexedDB quota exhaustion

let beaconDbPromise: Promise<IDBPDatabase> | null = null;

function getBeaconDb(): Promise<IDBPDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!beaconDbPromise) {
    beaconDbPromise = openDB(BEACON_IDB_NAME, BEACON_IDB_VERSION, {
      upgrade(idb) {
        if (!idb.objectStoreNames.contains(STORE_BEACONS)) {
          const store = idb.createObjectStore(STORE_BEACONS, { keyPath: 'id' });
          store.createIndex('sessionId', 'sessionId', { unique: false });
          store.createIndex('capturedAt', 'capturedAt', { unique: false });
        }
      },
    });
  }
  return beaconDbPromise;
}

/**
 * Guards against cold-weather phone clock drift / stale RTC jumps.
 */
export function sanitizeCapturedAtMs(rawTs?: number | null, fallbackNow = Date.now()): number {
  if (typeof rawTs !== 'number' || !Number.isFinite(rawTs) || rawTs <= 0) {
    return fallbackNow;
  }
  if (rawTs > fallbackNow + MAX_CLOCK_SKEW_MS) {
    return fallbackNow;
  }
  // Reject clearly uninitialized epochs (before 2024)
  if (rawTs < 1704067200000) {
    return fallbackNow;
  }
  return Math.round(rawTs);
}

/**
 * Evaluates a fetch() request with a strict AbortController timeout (default 6s)
 * so 1-bar / Edge "zombie" connections never hang beacon uploads or flush loops.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = BEACON_UPLOAD_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  if (init.signal) {
    if (init.signal.aborted) {
      controller.abort();
    } else {
      init.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Haversine distance (meters) used for multipath jump filter and Spark write throttling.
 */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface GpsFilterResult {
  accepted: boolean;
  reason?: 'invalid_coords' | 'extreme_inaccuracy' | 'multipath_jump';
  speedMps?: number;
  isLowAccuracyWarning: boolean;
}

/**
 * Cameron Highlands canopy/ravine multipath filter (Gunung Irau, Siku, Jasar, Mossy Forest).
 * Rejects impossible jumps while still letting hikers see a Precise Location warning at >100m.
 */
export function evaluateGpsFixQuality(
  fix: Pick<TrailLocationFix, 'lat' | 'lng' | 'accuracy' | 'capturedAt'>,
  prevFix?: Pick<TrailLocationFix, 'lat' | 'lng' | 'accuracy' | 'capturedAt'> | null,
  options?: { maxAccuracyM?: number; maxSpeedMps?: number }
): GpsFilterResult {
  const maxAccuracyM = options?.maxAccuracyM ?? 180;
  const maxSpeedMps = options?.maxSpeedMps ?? MAX_PLAUSIBLE_HIKE_SPEED_MPS;

  if (
    !Number.isFinite(fix.lat) ||
    !Number.isFinite(fix.lng) ||
    Math.abs(fix.lat) > 90 ||
    Math.abs(fix.lng) > 180 ||
    (fix.lat === 0 && fix.lng === 0)
  ) {
    return { accepted: false, reason: 'invalid_coords', isLowAccuracyWarning: true };
  }

  const isLowAccuracyWarning =
    typeof fix.accuracy === 'number' && fix.accuracy > PRECISE_LOCATION_WARN_ACCURACY_M;

  if (typeof fix.accuracy === 'number' && fix.accuracy > maxAccuracyM) {
    return { accepted: false, reason: 'extreme_inaccuracy', isLowAccuracyWarning: true };
  }

  if (prevFix && Number.isFinite(prevFix.lat) && Number.isFinite(prevFix.lng)) {
    const dtSec = Math.max(1, (fix.capturedAt - prevFix.capturedAt) / 1000);
    if (dtSec > 0 && dtSec < 300) {
      const distM = distanceMeters(prevFix.lat, prevFix.lng, fix.lat, fix.lng);
      const speedMps = distM / dtSec;
      // Only reject abrupt spikes that exceed plausible mountain hike pace AND >60m jump
      if (distM > 60 && speedMps > maxSpeedMps) {
        return {
          accepted: false,
          reason: 'multipath_jump',
          speedMps,
          isLowAccuracyWarning,
        };
      }
      return { accepted: true, speedMps, isLowAccuracyWarning };
    }
  }

  return { accepted: true, isLowAccuracyWarning };
}

/**
 * Spark Quota Write Throttle: prevents high-frequency GPS callbacks from burning
 * the 20,000 daily Firestore write limit while keeping active hikes responsive.
 */
export function shouldAllowThrottledBeaconWrite(params: {
  lastWriteAtMs: number;
  lastWrittenFix: { lat: number; lng: number } | null;
  incomingFix: { lat: number; lng: number; capturedAt: number };
  minIntervalMs?: number;
  minDisplacementM?: number;
  force?: boolean;
}): boolean {
  if (params.force) return true;
  if (!params.lastWrittenFix || params.lastWriteAtMs <= 0) return true;

  const minIntervalMs = params.minIntervalMs ?? 30_000;
  const minDisplacementM = params.minDisplacementM ?? 15;
  const elapsed = params.incomingFix.capturedAt - params.lastWriteAtMs;
  if (elapsed >= minIntervalMs * 2) return true; // periodic heartbeat write (default 60s)
  if (elapsed < minIntervalMs) return false;

  const movedM = distanceMeters(
    params.lastWrittenFix.lat,
    params.lastWrittenFix.lng,
    params.incomingFix.lat,
    params.incomingFix.lng
  );
  return movedM >= minDisplacementM;
}

/**
 * Monotonic guard: prevents delayed/out-of-order offline queue pings from
 * overwriting a newer `lastKnownLocation` on the parent session document.
 */
export function shouldOverwriteLastKnownLocation(
  incomingCapturedAtMs: number,
  existingLastKnownAtMs?: number | null
): boolean {
  if (!Number.isFinite(incomingCapturedAtMs) || incomingCapturedAtMs <= 0) return false;
  if (typeof existingLastKnownAtMs !== 'number' || !Number.isFinite(existingLastKnownAtMs)) {
    return true;
  }
  return incomingCapturedAtMs > existingLastKnownAtMs;
}

/**
 * Stores a failed/offline beacon ping in IndexedDB with quota-eviction protection.
 */
export async function queueOfflineBeaconPing(
  sessionId: string,
  fix: Pick<TrailLocationFix, 'lat' | 'lng' | 'accuracy' | 'capturedAt'> & { altitude?: number | null }
): Promise<QueuedBeaconPing | null> {
  if (!sessionId) return null;
  const capturedAt = sanitizeCapturedAtMs(fix.capturedAt);
  const record: QueuedBeaconPing = {
    id: `${sessionId}_${capturedAt}_${Math.random().toString(36).slice(2, 6)}`,
    sessionId,
    lat: fix.lat,
    lng: fix.lng,
    accuracy: typeof fix.accuracy === 'number' ? Math.round(fix.accuracy) : null,
    altitude: typeof fix.altitude === 'number' ? Math.round(fix.altitude) : null,
    capturedAt,
    attempts: 0,
  };
  try {
    const idb = await getBeaconDb();
    await idb.put(STORE_BEACONS, record);
    // Cap store size so iOS/Android storage pressure never drops the entire DB
    const allKeys = (await idb.getAllKeys(STORE_BEACONS)) as string[];
    if (allKeys.length > MAX_QUEUED_BEACONS) {
      const all = (await idb.getAll(STORE_BEACONS)) as QueuedBeaconPing[];
      all.sort((a, b) => a.capturedAt - b.capturedAt);
      const excess = all.slice(0, all.length - MAX_QUEUED_BEACONS);
      const tx = idb.transaction(STORE_BEACONS, 'readwrite');
      for (const old of excess) {
        await tx.store.delete(old.id);
      }
      await tx.done;
    }
    return record;
  } catch (err) {
    console.warn('[trailLocationService] IndexedDB queue write failed:', err);
    return null;
  }
}

/**
 * Returns queued pings sorted ascending by `capturedAt` so breadcrumbs replay in true chronological order.
 */
export async function getQueuedBeaconPingsSorted(sessionId?: string): Promise<QueuedBeaconPing[]> {
  try {
    const idb = await getBeaconDb();
    const list = sessionId
      ? ((await idb.getAllFromIndex(STORE_BEACONS, 'sessionId', sessionId)) as QueuedBeaconPing[])
      : ((await idb.getAll(STORE_BEACONS)) as QueuedBeaconPing[]);
    return list.sort((a, b) => a.capturedAt - b.capturedAt);
  } catch {
    return [];
  }
}

/**
 * Uploads a beacon ping with a strict 6s AbortController timeout, falling back to IndexedDB
 * on offline state, timeout, or transport failure.
 */
export async function uploadBeaconWithQueueFallback(params: {
  sessionId: string;
  fix: Pick<TrailLocationFix, 'lat' | 'lng' | 'accuracy' | 'altitude' | 'capturedAt'>;
  uploader: (ping: QueuedBeaconPing, signal: AbortSignal) => Promise<void>;
  timeoutMs?: number;
}): Promise<{ uploaded: boolean; queuedOffline: boolean }> {
  const capturedAt = sanitizeCapturedAtMs(params.fix.capturedAt);
  const ping: QueuedBeaconPing = {
    id: `${params.sessionId}_${capturedAt}_${Math.random().toString(36).slice(2, 6)}`,
    sessionId: params.sessionId,
    lat: params.fix.lat,
    lng: params.fix.lng,
    accuracy: typeof params.fix.accuracy === 'number' ? Math.round(params.fix.accuracy) : null,
    altitude: typeof params.fix.altitude === 'number' ? Math.round(params.fix.altitude) : null,
    capturedAt,
    attempts: 0,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await queueOfflineBeaconPing(params.sessionId, ping);
    return { uploaded: false, queuedOffline: true };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? BEACON_UPLOAD_TIMEOUT_MS
  );
  try {
    await params.uploader(ping, controller.signal);
    return { uploaded: true, queuedOffline: false };
  } catch {
    await queueOfflineBeaconPing(params.sessionId, ping);
    return { uploaded: false, queuedOffline: true };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Flushes queued offline beacons **sorted ascending by `capturedAt`**, calling
 * `onPingUpload(ping, shouldUpdateLastKnown, signal)` with a 6s timeout per item.
 */
export async function flushQueuedBeaconPings(params: {
  sessionId?: string;
  existingLastKnownAtMs?: number | null;
  onPingUpload: (
    ping: QueuedBeaconPing,
    shouldUpdateLastKnown: boolean,
    signal: AbortSignal
  ) => Promise<void>;
  timeoutMs?: number;
}): Promise<{ flushed: number; remaining: number; latestKnownAtMs: number | null }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const left = await getQueuedBeaconPingsSorted(params.sessionId);
    return {
      flushed: 0,
      remaining: left.length,
      latestKnownAtMs: params.existingLastKnownAtMs ?? null,
    };
  }

  const queue = await getQueuedBeaconPingsSorted(params.sessionId);
  if (queue.length === 0) {
    return {
      flushed: 0,
      remaining: 0,
      latestKnownAtMs: params.existingLastKnownAtMs ?? null,
    };
  }

  let latestKnownAtMs: number | null =
    typeof params.existingLastKnownAtMs === 'number' && Number.isFinite(params.existingLastKnownAtMs)
      ? params.existingLastKnownAtMs
      : null;
  let flushed = 0;
  let idb: IDBPDatabase | null = null;
  try {
    idb = await getBeaconDb();
  } catch {
    return { flushed: 0, remaining: queue.length, latestKnownAtMs };
  }

  const seenFingerprints = new Set<string>();
  for (const ping of queue) {
    const fingerprint = `${ping.sessionId}|${ping.capturedAt}|${ping.lat.toFixed(5)}|${ping.lng.toFixed(5)}`;
    if (seenFingerprints.has(fingerprint)) {
      await idb.delete(STORE_BEACONS, ping.id).catch(() => {});
      flushed += 1;
      continue;
    }
    seenFingerprints.add(fingerprint);
    const shouldUpdateLastKnown = shouldOverwriteLastKnownLocation(ping.capturedAt, latestKnownAtMs);
    const controller = new AbortController();
    const timer = globalThis.setTimeout(
      () => controller.abort(),
      params.timeoutMs ?? BEACON_UPLOAD_TIMEOUT_MS
    );
    try {
      await params.onPingUpload(ping, shouldUpdateLastKnown, controller.signal);
      if (shouldUpdateLastKnown) {
        latestKnownAtMs = ping.capturedAt;
      }
      await idb.delete(STORE_BEACONS, ping.id);
      flushed += 1;
    } catch {
      await idb.put(STORE_BEACONS, { ...ping, attempts: ping.attempts + 1 }).catch(() => {});
      break;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  return {
    flushed,
    remaining: Math.max(0, queue.length - flushed),
    latestKnownAtMs,
  };
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

/**
 * Default hardened Web/PWA LocationProvider:
 *  - High-accuracy `watchPosition` (`maximumAge: 0, timeout: 15000`)
 *  - Restarts watcher + triggers immediate one-shot fix on visibilitychange / focus / online
 *  - 25s stale-fix watchdog auto-restarts watcher while tab is visible
 *  - Manages Screen Wake Lock lifecycle with auto re-acquire and state callback
 */
export class WebPwaLocationProvider implements LocationProvider {
  private watchId: number | null = null;
  private watchdogTimer: number | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;
  private running = false;
  private lastFix: TrailLocationFix | null = null;
  private lastErrorCode: number | null = null;
  private lastErrorMessage: string | null = null;
  private wakeLockState: WakeLockNoticeState = 'idle';
  private restartCount = 0;

  private listeners = new Set<LocationFixCallback>();
  private errorListeners = new Set<LocationErrorCallback>();
  private diagListeners = new Set<DiagnosticsCallback>();

  private enableWakeLock: boolean;

  constructor(options?: { enableWakeLock?: boolean }) {
    this.enableWakeLock = options?.enableWakeLock !== false;
  }

  onFix(callback: LocationFixCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  onError(callback: LocationErrorCallback): () => void {
    this.errorListeners.add(callback);
    return () => {
      this.errorListeners.delete(callback);
    };
  }

  onDiagnostics(callback: DiagnosticsCallback): () => void {
    this.diagListeners.add(callback);
    callback(this.getDiagnostics());
    return () => {
      this.diagListeners.delete(callback);
    };
  }

  setWakeLockEnabled(enabled: boolean): void {
    this.enableWakeLock = enabled;
    if (!this.running) return;
    if (enabled) {
      void this.acquireWakeLock();
    } else {
      void this.releaseWakeLock();
    }
  }

  getDiagnostics(): LocationProviderDiagnostics {
    const acc = this.lastFix?.accuracy ?? null;
    return {
      running: this.running,
      lastFixAt: this.lastFix?.capturedAt ?? null,
      lastAccuracyM: acc,
      preciseLocationWarning: typeof acc === 'number' && acc > PRECISE_LOCATION_WARN_ACCURACY_M,
      wakeLockState: this.wakeLockState,
      lastErrorCode: this.lastErrorCode,
      lastErrorMessage: this.lastErrorMessage,
      restartCount: this.restartCount,
    };
  }

  private emitDiagnostics(): void {
    const snap = this.getDiagnostics();
    this.diagListeners.forEach((cb) => cb(snap));
  }

  private emitFix(fix: TrailLocationFix): void {
    this.lastFix = fix;
    this.lastErrorCode = null;
    this.lastErrorMessage = null;
    this.listeners.forEach((cb) => cb(fix));
    this.emitDiagnostics();
  }

  private handleGeoSuccess = (
    pos: GeolocationPosition,
    source: 'web_watch' | 'web_oneshot'
  ): void => {
    const fix: TrailLocationFix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : null,
      altitude: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
      speed: typeof pos.coords.speed === 'number' ? pos.coords.speed : null,
      heading: typeof pos.coords.heading === 'number' ? pos.coords.heading : null,
      capturedAt: sanitizeCapturedAtMs(pos.timestamp, Date.now()),
      source,
    };
    this.emitFix(fix);
  };

  private handleGeoError = (err: GeolocationPositionError): void => {
    this.lastErrorCode = err?.code ?? 0;
    this.lastErrorMessage = err?.message || 'Unable to acquire GPS fix';
    this.errorListeners.forEach((cb) => cb(this.lastErrorCode!, this.lastErrorMessage!));
    this.emitDiagnostics();
  };

  private clearWatcher(): void {
    if (this.watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(this.watchId);
      } catch {
        // ignore clearWatch errors
      }
      this.watchId = null;
    }
  }

  private startWatcherInternal(): void {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.handleGeoError({ code: 2, message: 'Geolocation not supported' } as GeolocationPositionError);
      return;
    }
    this.clearWatcher();
    try {
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => this.handleGeoSuccess(pos, 'web_watch'),
        this.handleGeoError,
        HARDENED_GEO_OPTIONS
      );
    } catch {
      this.handleGeoError({ code: 2, message: 'Failed to start geolocation watcher' } as GeolocationPositionError);
    }
  }

  async getCurrentFix(): Promise<TrailLocationFix | null> {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return null;
    }
    return new Promise((resolve) => {
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const fix: TrailLocationFix = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : null,
              altitude: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
              speed: typeof pos.coords.speed === 'number' ? pos.coords.speed : null,
              heading: typeof pos.coords.heading === 'number' ? pos.coords.heading : null,
              capturedAt: sanitizeCapturedAtMs(pos.timestamp, Date.now()),
              source: 'web_oneshot',
            };
            this.emitFix(fix);
            resolve(fix);
          },
          (err) => {
            this.handleGeoError(err);
            resolve(null);
          },
          HARDENED_GEO_OPTIONS
        );
      } catch {
        resolve(null);
      }
    });
  }

  private restartWatcherAndFetch = (): void => {
    if (!this.running) return;
    this.restartCount += 1;
    this.startWatcherInternal();
    void this.getCurrentFix();
  };

  private handleVisibilityChange = (): void => {
    if (!this.running || typeof document === 'undefined') return;
    if (document.visibilityState === 'visible') {
      this.restartWatcherAndFetch();
      if (this.enableWakeLock) {
        void this.acquireWakeLock();
      }
    }
  };

  private handleWindowFocus = (): void => {
    if (!this.running) return;
    this.restartWatcherAndFetch();
  };

  private handleWindowOnline = (): void => {
    if (!this.running) return;
    this.restartWatcherAndFetch();
  };

  private isWakeLockSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
        'function'
    );
  }

  private async acquireWakeLock(): Promise<void> {
    if (!this.isWakeLockSupported()) {
      this.wakeLockState = 'unsupported';
      this.emitDiagnostics();
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    if (this.wakeLock && !this.wakeLock.released) {
      this.wakeLockState = 'active';
      this.emitDiagnostics();
      return;
    }
    try {
      const nav = navigator as unknown as {
        wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock.request('screen');
      this.wakeLock = sentinel;
      this.wakeLockState = 'active';
      sentinel.addEventListener?.('release', () => {
        if (this.wakeLock === sentinel) {
          this.wakeLock = null;
          this.wakeLockState = 'released';
          this.emitDiagnostics();
        }
      });
    } catch {
      this.wakeLockState = 'released';
    }
    this.emitDiagnostics();
  }

  private async releaseWakeLock(): Promise<void> {
    const sentinel = this.wakeLock;
    this.wakeLock = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // ignore
      }
    }
    this.wakeLockState = this.isWakeLockSupported() ? 'idle' : 'unsupported';
    this.emitDiagnostics();
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.startWatcherInternal();
    void this.getCurrentFix();

    if (this.enableWakeLock) {
      await this.acquireWakeLock();
    } else if (!this.isWakeLockSupported()) {
      this.wakeLockState = 'unsupported';
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWindowFocus);
      window.addEventListener('online', this.handleWindowOnline);
      // 25-second stale-fix watchdog while page is visible
      this.watchdogTimer = window.setInterval(() => {
        if (!this.running) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        const sinceLast = Date.now() - (this.lastFix?.capturedAt ?? 0);
        if (sinceLast >= STALE_FIX_WATCHDOG_MS) {
          this.restartWatcherAndFetch();
        }
      }, 10_000);
    }
    this.emitDiagnostics();
  }

  async stop(): Promise<void> {
    this.running = false;
    this.clearWatcher();
    if (this.watchdogTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.handleWindowFocus);
      window.removeEventListener('online', this.handleWindowOnline);
    }
    await this.releaseWakeLock();
    this.emitDiagnostics();
  }
}

interface CapacitorBackgroundGeolocationLocation {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  speed?: number | null;
  bearing?: number | null;
  time?: number | null;
}

interface CapacitorBackgroundGeolocationError {
  code?: string | number;
  message?: string;
}

interface CapacitorBackgroundGeolocationPlugin {
  addWatcher: (
    options: {
      backgroundMessage?: string;
      backgroundTitle?: string;
      requestPermissions?: boolean;
      stale?: boolean;
      distanceFilter?: number;
    },
    callback: (
      location?: CapacitorBackgroundGeolocationLocation | null,
      error?: CapacitorBackgroundGeolocationError | null
    ) => void
  ) => Promise<string> | string;
  removeWatcher: (options: { id: string }) => Promise<void> | void;
}

/**
 * Capacitor Native Background Location Provider (zero static `@capacitor/*` imports).
 *
 * Resolves `(window as any)?.Capacitor?.Plugins?.BackgroundGeolocation` dynamically when
 * `isCapacitorNativePlatform()` is true so web builds never fail when native packages
 * are absent. Falls back seamlessly to `WebPwaLocationProvider` whenever the plugin
 * is unavailable or throws.
 */
export class CapacitorBackgroundLocationProvider implements LocationProvider {
  private listeners = new Set<LocationFixCallback>();
  private errorListeners = new Set<LocationErrorCallback>();
  private diagListeners = new Set<DiagnosticsCallback>();
  private watcherId: string | null = null;
  private activePlugin: CapacitorBackgroundGeolocationPlugin | null = null;
  private running = false;
  private usingFallback = false;
  private lastFix: TrailLocationFix | null = null;
  private lastErrorCode: number | null = null;
  private lastErrorMessage: string | null = null;
  private fallback: WebPwaLocationProvider;

  constructor(options?: { enableWakeLock?: boolean }) {
    this.fallback = new WebPwaLocationProvider(options);
    this.fallback.onFix((fix) => {
      if (this.usingFallback) {
        this.emitFix(fix);
      }
    });
    this.fallback.onError((code, message) => {
      if (this.usingFallback) {
        this.emitError(code, message);
      }
    });
    this.fallback.onDiagnostics(() => {
      if (this.usingFallback) {
        this.emitDiagnostics();
      }
    });
  }

  onFix(callback: LocationFixCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  onError(callback: LocationErrorCallback): () => void {
    this.errorListeners.add(callback);
    return () => {
      this.errorListeners.delete(callback);
    };
  }

  onDiagnostics(callback: DiagnosticsCallback): () => void {
    this.diagListeners.add(callback);
    callback(this.getDiagnostics());
    return () => {
      this.diagListeners.delete(callback);
    };
  }

  setWakeLockEnabled(enabled: boolean): void {
    this.fallback.setWakeLockEnabled(enabled);
  }

  getDiagnostics(): LocationProviderDiagnostics {
    if (this.usingFallback) {
      return this.fallback.getDiagnostics();
    }
    const acc = this.lastFix?.accuracy ?? null;
    const fbDiag = this.fallback.getDiagnostics();
    return {
      running: this.running,
      lastFixAt: this.lastFix?.capturedAt ?? null,
      lastAccuracyM: acc,
      preciseLocationWarning: typeof acc === 'number' && acc > PRECISE_LOCATION_WARN_ACCURACY_M,
      wakeLockState: fbDiag.wakeLockState,
      lastErrorCode: this.lastErrorCode,
      lastErrorMessage: this.lastErrorMessage,
      restartCount: fbDiag.restartCount,
    };
  }

  private emitDiagnostics(): void {
    const snap = this.getDiagnostics();
    this.diagListeners.forEach((cb) => cb(snap));
  }

  private emitFix(fix: TrailLocationFix): void {
    this.lastFix = fix;
    this.lastErrorCode = null;
    this.lastErrorMessage = null;
    this.listeners.forEach((cb) => cb(fix));
    this.emitDiagnostics();
  }

  private emitError(code: number, message: string): void {
    this.lastErrorCode = code;
    this.lastErrorMessage = message;
    this.errorListeners.forEach((cb) => cb(code, message));
    this.emitDiagnostics();
  }

  private getNativePlugin(): CapacitorBackgroundGeolocationPlugin | null {
    if (!isCapacitorNativePlatform() || typeof window === 'undefined') {
      return null;
    }
    const bgGeo = (window as any)?.Capacitor?.Plugins?.BackgroundGeolocation as
      | CapacitorBackgroundGeolocationPlugin
      | undefined;
    if (!bgGeo || typeof bgGeo.addWatcher !== 'function') {
      return null;
    }
    return bgGeo;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    const bgGeo = this.getNativePlugin();
    if (!bgGeo) {
      this.usingFallback = true;
      await this.fallback.start();
      this.emitDiagnostics();
      return;
    }

    try {
      this.usingFallback = false;
      this.activePlugin = bgGeo;
      const watcherId = await Promise.resolve(
        bgGeo.addWatcher(
          {
            backgroundMessage: 'CamGo Trails is tracking your hike in the background.',
            backgroundTitle: 'CamGo Trails Active',
            requestPermissions: true,
            stale: false,
            distanceFilter: 10,
          },
          (location, error) => {
            if (!this.running) return;
            if (error) {
              const rawCode = error.code;
              const numericCode =
                rawCode === 'NOT_AUTHORIZED' || rawCode === 1
                  ? 1
                  : typeof rawCode === 'number'
                    ? rawCode
                    : 2;
              this.emitError(
                numericCode,
                error.message || 'Background geolocation watcher error'
              );
              return;
            }
            if (
              !location ||
              typeof location.latitude !== 'number' ||
              typeof location.longitude !== 'number'
            ) {
              return;
            }
            const fix: TrailLocationFix = {
              lat: location.latitude,
              lng: location.longitude,
              accuracy: typeof location.accuracy === 'number' ? location.accuracy : null,
              altitude: typeof location.altitude === 'number' ? location.altitude : null,
              speed: typeof location.speed === 'number' ? location.speed : null,
              heading: typeof location.bearing === 'number' ? location.bearing : null,
              capturedAt: sanitizeCapturedAtMs(location.time, Date.now()),
              source: 'capacitor_bg',
            };
            this.emitFix(fix);
          }
        )
      );

      if (!this.running) {
        if (watcherId && typeof bgGeo.removeWatcher === 'function') {
          await Promise.resolve(bgGeo.removeWatcher({ id: String(watcherId) })).catch(() => {});
        }
        return;
      }

      this.watcherId = watcherId ? String(watcherId) : null;
      this.emitDiagnostics();
    } catch {
      this.activePlugin = null;
      this.watcherId = null;
      this.usingFallback = true;
      await this.fallback.start();
      this.emitDiagnostics();
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    const activeWatcherId = this.watcherId;
    const plugin = this.activePlugin ?? this.getNativePlugin();
    this.watcherId = null;
    this.activePlugin = null;

    if (activeWatcherId && plugin && typeof plugin.removeWatcher === 'function') {
      try {
        await Promise.resolve(plugin.removeWatcher({ id: activeWatcherId }));
      } catch {
        // ignore native watcher removal errors on teardown
      }
    }

    this.usingFallback = false;
    await this.fallback.stop();
    this.emitDiagnostics();
  }

  async getCurrentFix(): Promise<TrailLocationFix | null> {
    const fix = await this.fallback.getCurrentFix();
    return fix ?? this.lastFix;
  }
}

export function createDefaultLocationProvider(options?: {
  enableWakeLock?: boolean;
}): WebPwaLocationProvider {
  if (isCapacitorNativePlatform()) {
    return new CapacitorBackgroundLocationProvider(options) as unknown as WebPwaLocationProvider;
  }
  return new WebPwaLocationProvider(options);
}
