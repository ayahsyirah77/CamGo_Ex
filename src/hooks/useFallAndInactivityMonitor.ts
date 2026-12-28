import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateHaversineDistance } from '../utils/beaconUtils';
import { playStillnessWarningTone } from '../services/trailSafetyService';

export type FallSensitivity = 'low' | 'medium' | 'high';
export type AutoEmergencyReason = 'AUTO_FALL' | 'AUTO_IMMOBILIZED';

export interface FallInactivitySettings {
  fallDetectionEnabled: boolean;
  inactivityCheckEnabled: boolean;
  sensitivity: FallSensitivity;
  inactivityMinutes: 10 | 15 | 30;
}

const SENSITIVITY_THRESHOLDS_MS2: Record<FallSensitivity, number> = {
  low: 32,
  medium: 26,
  high: 20,
};

export const FALL_COUNTDOWN_SECONDS = 45;
const POST_IMPACT_STILLNESS_MS = 30_000;
const MIN_DISPLACEMENT_METERS = 10;

interface UseFallAndInactivityMonitorOptions {
  active: boolean;
  isResting: boolean;
  isSurvivalMode: boolean;
  currentLat: number;
  currentLng: number;
  settings: FallInactivitySettings;
  onTriggerEmergency: (reason: AutoEmergencyReason, isTest: boolean) => void;
}

export interface FallAndInactivityMonitorState {
  isCountdownOpen: boolean;
  countdownSec: number;
  countdownTotalSec: number;
  countdownReason: AutoEmergencyReason;
  isTestSimulation: boolean;
  postImpactChecking: boolean;
  postImpactSecondsLeft: number;
  isBackgrounded: boolean;
  wakeLockActive: boolean;
  motionPermissionState: 'unknown' | 'granted' | 'denied' | 'unsupported';
  inactivityElapsedMin: number;
  requestMotionPermission: () => Promise<boolean>;
  triggerManualCountdown: (reason: AutoEmergencyReason, isTest?: boolean) => void;
  testFallSensor: () => Promise<void>;
  cancelAlert: () => void;
  sendSosNow: () => void;
}

export function useFallAndInactivityMonitor({
  active,
  isResting,
  isSurvivalMode,
  currentLat,
  currentLng,
  settings,
  onTriggerEmergency,
}: UseFallAndInactivityMonitorOptions): FallAndInactivityMonitorState {
  const [isCountdownOpen, setIsCountdownOpen] = useState(false);
  const [countdownSec, setCountdownSec] = useState(FALL_COUNTDOWN_SECONDS);
  const [countdownReason, setCountdownReason] = useState<AutoEmergencyReason>('AUTO_FALL');
  const [isTestSimulation, setIsTestSimulation] = useState(false);
  const [postImpactChecking, setPostImpactChecking] = useState(false);
  const [postImpactSecondsLeft, setPostImpactSecondsLeft] = useState(0);
  const [isBackgrounded, setIsBackgrounded] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [motionPermissionState, setMotionPermissionState] = useState<
    'unknown' | 'granted' | 'denied' | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return 'unsupported';
    return 'unknown';
  });
  const [inactivityElapsedMin, setInactivityElapsedMin] = useState(0);

  const impactTimestampRef = useRef<number | null>(null);
  const postImpactMotionCountRef = useRef(0);
  const lastMotionAtRef = useRef(Date.now());
  const gpsAnchorRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  const accelVarianceSamplesRef = useRef<number[]>([]);
  const wakeLockSentinelRef = useRef<{ release?: () => Promise<void> } | null>(null);
  const onTriggerRef = useRef(onTriggerEmergency);
  onTriggerRef.current = onTriggerEmergency;
  const isCountdownOpenRef = useRef(isCountdownOpen);
  isCountdownOpenRef.current = isCountdownOpen;

  const requestMotionPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionPermissionState('unsupported');
      return false;
    }
    try {
      const dme = (
        window as unknown as {
          DeviceMotionEvent?: { requestPermission?: () => Promise<'granted' | 'denied'> };
        }
      ).DeviceMotionEvent;
      if (dme && typeof dme.requestPermission === 'function') {
        const result = await dme.requestPermission();
        const granted = result === 'granted';
        setMotionPermissionState(granted ? 'granted' : 'denied');
        return granted;
      }
      setMotionPermissionState('granted');
      return true;
    } catch {
      setMotionPermissionState('denied');
      return false;
    }
  }, []);

  const triggerManualCountdown = useCallback(
    (reason: AutoEmergencyReason, isTest = false) => {
      impactTimestampRef.current = null;
      setPostImpactChecking(false);
      setPostImpactSecondsLeft(0);
      setCountdownReason(reason);
      setIsTestSimulation(isTest);
      setCountdownSec(FALL_COUNTDOWN_SECONDS);
      setIsCountdownOpen(true);
      playStillnessWarningTone(true);
    },
    []
  );

  const testFallSensor = useCallback(async () => {
    await requestMotionPermission();
    triggerManualCountdown('AUTO_FALL', true);
  }, [requestMotionPermission, triggerManualCountdown]);

  const cancelAlert = useCallback(() => {
    setIsCountdownOpen(false);
    setCountdownSec(FALL_COUNTDOWN_SECONDS);
    setIsTestSimulation(false);
    impactTimestampRef.current = null;
    postImpactMotionCountRef.current = 0;
    setPostImpactChecking(false);
    setPostImpactSecondsLeft(0);
    lastMotionAtRef.current = Date.now();
    gpsAnchorRef.current = { lat: currentLat, lng: currentLng, atMs: Date.now() };
    setInactivityElapsedMin(0);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(0);
      }
    } catch {
      // ignore
    }
  }, [currentLat, currentLng]);

  const sendSosNow = useCallback(() => {
    const testFlag = isTestSimulation;
    const reason = countdownReason;
    setIsCountdownOpen(false);
    setCountdownSec(FALL_COUNTDOWN_SECONDS);
    setIsTestSimulation(false);
    impactTimestampRef.current = null;
    setPostImpactChecking(false);
    onTriggerRef.current(reason, testFlag);
  }, [countdownReason, isTestSimulation]);

  // Screen Wake Lock (released during Survival Mode to conserve battery)
  useEffect(() => {
    if (!active || isSurvivalMode) {
      if (wakeLockSentinelRef.current?.release) {
        wakeLockSentinelRef.current.release().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }

    let cancelled = false;
    const acquire = async () => {
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav?.wakeLock?.request && document.visibilityState === 'visible') {
          const sentinel = await nav.wakeLock.request('screen');
          if (cancelled) {
            sentinel.release().catch(() => {});
            return;
          }
          wakeLockSentinelRef.current = sentinel;
          setWakeLockActive(true);
        }
      } catch {
        setWakeLockActive(false);
      }
    };

    void acquire();
    const onVis = () => {
      const hidden = document.visibilityState !== 'visible';
      setIsBackgrounded(hidden);
      if (!hidden) void acquire();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      if (wakeLockSentinelRef.current?.release) {
        wakeLockSentinelRef.current.release().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
      setWakeLockActive(false);
    };
  }, [active, isSurvivalMode]);

  // Layer 1 & Layer 2: DeviceMotion Impact Spike + 30s Post-Impact Stillness Check
  useEffect(() => {
    if (!active || !settings.fallDetectionEnabled || typeof window === 'undefined') {
      impactTimestampRef.current = null;
      setPostImpactChecking(false);
      return;
    }

    const thresholdMs2 = SENSITIVITY_THRESHOLDS_MS2[settings.sensitivity];

    const onMotion = (ev: DeviceMotionEvent) => {
      const ag = ev.accelerationIncludingGravity || ev.acceleration;
      if (!ag) return;
      const ax = ag.x ?? 0;
      const ay = ag.y ?? 0;
      const az = ag.z ?? 0;
      const totalMag = Math.sqrt(ax * ax + ay * ay + az * az);
      const now = Date.now();

      // Track recent magnitude variance for low-motion check
      const samples = accelVarianceSamplesRef.current;
      samples.push(totalMag);
      if (samples.length > 24) samples.shift();

      const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
      const variance = samples.reduce((s, v) => s + (v - mean) ** 2, 0) / samples.length;
      if (variance > 0.35) {
        lastMotionAtRef.current = now;
      }

      if (isCountdownOpenRef.current) return;

      // Detect high-impact spike
      if (totalMag > thresholdMs2 && impactTimestampRef.current === null) {
        impactTimestampRef.current = now;
        postImpactMotionCountRef.current = 0;
        setPostImpactChecking(true);
        setPostImpactSecondsLeft(30);
        return;
      }

      // During 30-second stillness confirmation window, significant steady movement cancels false alarm
      if (impactTimestampRef.current !== null) {
        const elapsed = now - impactTimestampRef.current;
        if (elapsed > 2500 && variance > 3.2) {
          postImpactMotionCountRef.current += 1;
          if (postImpactMotionCountRef.current >= 4) {
            impactTimestampRef.current = null;
            postImpactMotionCountRef.current = 0;
            setPostImpactChecking(false);
            setPostImpactSecondsLeft(0);
          }
        }
      }
    };

    window.addEventListener('devicemotion', onMotion);
    const tick = window.setInterval(() => {
      if (impactTimestampRef.current === null || isCountdownOpenRef.current) return;
      const elapsed = Date.now() - impactTimestampRef.current;
      const left = Math.max(0, Math.ceil((POST_IMPACT_STILLNESS_MS - elapsed) / 1000));
      setPostImpactSecondsLeft(left);
      if (elapsed >= POST_IMPACT_STILLNESS_MS) {
        impactTimestampRef.current = null;
        setPostImpactChecking(false);
        setPostImpactSecondsLeft(0);
        triggerManualCountdown('AUTO_FALL', false);
      }
    }, 1000);

    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.clearInterval(tick);
    };
  }, [active, settings.fallDetectionEnabled, settings.sensitivity, triggerManualCountdown]);

  // GPS Stillness / Immobilization Check (paused while status === 'resting')
  useEffect(() => {
    if (!active || isResting || !settings.inactivityCheckEnabled || isCountdownOpen) {
      setInactivityElapsedMin(0);
      gpsAnchorRef.current = { lat: currentLat, lng: currentLng, atMs: Date.now() };
      return;
    }

    if (!Number.isFinite(currentLat) || !Number.isFinite(currentLng)) return;
    if (!gpsAnchorRef.current) {
      gpsAnchorRef.current = { lat: currentLat, lng: currentLng, atMs: Date.now() };
      return;
    }

    const displaced = calculateHaversineDistance(
      gpsAnchorRef.current.lat,
      gpsAnchorRef.current.lng,
      currentLat,
      currentLng
    );

    if (displaced >= MIN_DISPLACEMENT_METERS) {
      gpsAnchorRef.current = { lat: currentLat, lng: currentLng, atMs: Date.now() };
      lastMotionAtRef.current = Date.now();
      setInactivityElapsedMin(0);
      return;
    }

    const checkId = window.setInterval(() => {
      if (!gpsAnchorRef.current || isCountdownOpenRef.current) return;
      const stillSince = Math.max(gpsAnchorRef.current.atMs, lastMotionAtRef.current - 60_000);
      const mins = Math.floor((Date.now() - stillSince) / 60_000);
      setInactivityElapsedMin(Math.max(0, mins));
      if (mins >= settings.inactivityMinutes) {
        triggerManualCountdown('AUTO_IMMOBILIZED', false);
      }
    }, 15_000);

    return () => window.clearInterval(checkId);
  }, [
    active,
    isResting,
    settings.inactivityCheckEnabled,
    settings.inactivityMinutes,
    currentLat,
    currentLng,
    isCountdownOpen,
    triggerManualCountdown,
  ]);

  // Layer 3: 45-second Dead-Man's Switch Countdown with haptic vibration & chime
  useEffect(() => {
    if (!isCountdownOpen) return;

    const alarmId = window.setInterval(() => {
      playStillnessWarningTone(true);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([450, 150, 450]);
        }
      } catch {
        // ignore
      }
    }, 4000);

    const timerId = window.setInterval(() => {
      setCountdownSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          window.clearInterval(alarmId);
          const testFlag = isTestSimulation;
          const reason = countdownReason;
          setIsCountdownOpen(false);
          setIsTestSimulation(false);
          onTriggerRef.current(reason, testFlag);
          return FALL_COUNTDOWN_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(timerId);
      window.clearInterval(alarmId);
    };
  }, [isCountdownOpen, isTestSimulation, countdownReason]);

  return {
    isCountdownOpen,
    countdownSec,
    countdownTotalSec: FALL_COUNTDOWN_SECONDS,
    countdownReason,
    isTestSimulation,
    postImpactChecking,
    postImpactSecondsLeft,
    isBackgrounded,
    wakeLockActive,
    motionPermissionState,
    inactivityElapsedMin,
    requestMotionPermission,
    triggerManualCountdown,
    testFallSensor,
    cancelAlert,
    sendSosNow,
  };
}
