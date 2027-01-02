import { useState, useEffect, useRef, useCallback } from 'react';
import {
  PRECISE_LOCATION_WARN_ACCURACY_M,
  WebPwaLocationProvider,
  createDefaultLocationProvider,
  type TrailLocationFix,
  type WakeLockNoticeState,
} from '../utils/trailLocationService';

export type GpsTrackingStatus =
  | 'idle'
  | 'acquiring'
  | 'active'
  | 'stalled_recovering'
  | 'permission_denied'
  | 'unavailable'
  | 'timeout'
  | 'unsupported';

export interface PersistentGpsPosition {
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
}

interface UsePersistentGeolocationOptions {
  isActive: boolean;
  wakeLockEnabledWhenActive?: boolean;
  heartbeatIntervalMs?: number;
  staleThresholdMs?: number;
  lowPowerPollingIntervalMs?: number | null;
  onPositionFix: (pos: PersistentGpsPosition) => void;
  onErrorFix?: (code: number, message: string) => void;
}

/**
 * React hook wrapping `WebPwaLocationProvider` so UI components never register
 * raw `navigator.geolocation.watchPosition()` listeners directly.
 *
 * Inherits:
 * - `{ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }`
 * - Auto-restart + immediate `getCurrentPosition()` on visibilitychange / focus / online
 * - 25-second stale-fix watchdog
 * - Screen Wake Lock with automatic re-acquire on foreground
 * - `accuracy > 100m` Precise Location warning flag
 */
export function usePersistentGeolocation({
  isActive,
  wakeLockEnabledWhenActive = false,
  staleThresholdMs = 25000,
  lowPowerPollingIntervalMs = null,
  onPositionFix,
  onErrorFix,
}: UsePersistentGeolocationOptions) {
  const [gpsStatus, setGpsStatus] = useState<GpsTrackingStatus>('idle');
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFixAt, setLastFixAt] = useState<number | null>(null);
  const [lastAccuracyM, setLastAccuracyM] = useState<number | null>(null);
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState<boolean>(true);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [wakeLockNoticeState, setWakeLockNoticeState] = useState<WakeLockNoticeState>('idle');

  const wakeLockSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function';

  const providerRef = useRef<WebPwaLocationProvider | null>(null);
  const onPositionRef = useRef(onPositionFix);
  const onErrorRef = useRef(onErrorFix);

  onPositionRef.current = onPositionFix;
  onErrorRef.current = onErrorFix;

  const mapFix = useCallback((fix: TrailLocationFix): PersistentGpsPosition => {
    return {
      lat: fix.lat,
      lng: fix.lng,
      accuracy: fix.accuracy,
      altitude: fix.altitude,
      speed: fix.speed,
      heading: fix.heading,
      timestamp: fix.capturedAt,
    };
  }, []);

  const stopWatcher = useCallback(() => {
    if (providerRef.current) {
      void providerRef.current.stop();
    }
  }, []);

  const forceRefreshFix = useCallback(() => {
    const provider = providerRef.current;
    if (!provider) return;
    setGpsStatus((prev) => (prev === 'permission_denied' ? prev : 'stalled_recovering'));
    void provider.getCurrentFix();
  }, []);

  useEffect(() => {
    if (!isActive) {
      if (providerRef.current) {
        void providerRef.current.stop();
        providerRef.current = null;
      }
      setGpsStatus('idle');
      setErrorCode(null);
      setErrorMessage(null);
      setWakeLockActive(false);
      setWakeLockNoticeState(wakeLockSupported ? 'idle' : 'unsupported');
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unsupported');
      setWakeLockNoticeState(wakeLockSupported ? 'idle' : 'unsupported');
      return;
    }

    const shouldHoldWakeLock = Boolean(wakeLockEnabledWhenActive && keepAwakeEnabled);
    const provider = createDefaultLocationProvider({ enableWakeLock: shouldHoldWakeLock });
    providerRef.current = provider;
    setGpsStatus('acquiring');

    const unsubFix = provider.onFix((fix) => {
      setLastFixAt(fix.capturedAt);
      setLastAccuracyM(fix.accuracy);
      setErrorCode(null);
      setErrorMessage(null);
      setGpsStatus('active');
      onPositionRef.current(mapFix(fix));
    });

    const unsubErr = provider.onError((code, msg) => {
      setErrorCode(code);
      setErrorMessage(msg);
      if (code === 1) setGpsStatus('permission_denied');
      else if (code === 2) setGpsStatus('unavailable');
      else if (code === 3) setGpsStatus('timeout');
      onErrorRef.current?.(code, msg);
    });

    const unsubDiag = provider.onDiagnostics((diag) => {
      setWakeLockNoticeState(diag.wakeLockState);
      setWakeLockActive(diag.wakeLockState === 'active');
    });

    void provider.start();

    let lowPowerTimer: number | null = null;
    if (typeof lowPowerPollingIntervalMs === 'number' && lowPowerPollingIntervalMs > 0) {
      lowPowerTimer = window.setInterval(() => {
        void provider.getCurrentFix();
      }, lowPowerPollingIntervalMs);
    }

    // UI stale status indicator check (aligned with provider's 25s restart watchdog)
    const statusPoll = window.setInterval(() => {
      const diag = provider.getDiagnostics();
      if (!diag.running) return;
      if (diag.lastFixAt && Date.now() - diag.lastFixAt > staleThresholdMs) {
        setGpsStatus((prev) => (prev === 'permission_denied' ? prev : 'stalled_recovering'));
      }
    }, 5000);

    return () => {
      if (lowPowerTimer !== null) window.clearInterval(lowPowerTimer);
      window.clearInterval(statusPoll);
      unsubFix();
      unsubErr();
      unsubDiag();
      void provider.stop();
      if (providerRef.current === provider) {
        providerRef.current = null;
      }
    };
  }, [
    isActive,
    lowPowerPollingIntervalMs,
    staleThresholdMs,
    wakeLockEnabledWhenActive,
    keepAwakeEnabled,
    wakeLockSupported,
    mapFix,
  ]);

  // Dynamically toggle Wake Lock without tearing down the GPS watcher
  useEffect(() => {
    if (!providerRef.current) return;
    providerRef.current.setWakeLockEnabled(Boolean(wakeLockEnabledWhenActive && keepAwakeEnabled));
  }, [wakeLockEnabledWhenActive, keepAwakeEnabled]);

  const preciseLocationWarning =
    typeof lastAccuracyM === 'number' && lastAccuracyM > PRECISE_LOCATION_WARN_ACCURACY_M;

  return {
    gpsStatus,
    errorCode,
    errorMessage,
    lastFixAt,
    lastAccuracyM,
    preciseLocationWarning,
    wakeLockSupported,
    wakeLockActive,
    wakeLockNoticeState,
    keepAwakeEnabled,
    setKeepAwakeEnabled,
    forceRefreshFix,
    stopWatcher,
  };
}
