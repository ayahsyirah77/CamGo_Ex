import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateHaversineDistance } from '../utils/beaconUtils';
import { playStillnessWarningTone } from '../services/trailSafetyService';
import type { TrailMotionEventType } from '../services/trailTrackingStore';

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

// Extreme slip triggers on a sharp lateral/jerk spike below hard drop threshold
const SLIP_DELTA_THRESHOLDS_MS2: Record<FallSensitivity, number> = {
  low: 19,
  medium: 15,
  high: 12,
};

export const FALL_COUNTDOWN_SECONDS = 45;
export const INACTIVITY_CHECKIN_MS = 5 * 60 * 1000; // 5-minute inactivity prompt
export const INACTIVITY_PROMPT_RESPONSE_SEC = 60; // Unanswered -> pre_alert escalation
const POST_IMPACT_STILLNESS_MS = 30_000;
const MIN_DISPLACEMENT_METERS = 10;
const MOTION_DEBOUNCE_MS = 12_000;

interface UseFallAndInactivityMonitorOptions {
  active: boolean;
  isResting: boolean;
  isSilentDestination?: boolean;
  isSurvivalMode: boolean;
  currentLat: number;
  currentLng: number;
  settings: FallInactivitySettings;
  onTriggerEmergency: (reason: AutoEmergencyReason, isTest: boolean) => void;
  onMotionEvent?: (event: {
    type: TrailMotionEventType;
    magnitude: number;
    note?: string;
  }) => void;
  onStepMotionDetected?: () => void;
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
  isInactivityPromptOpen: boolean;
  inactivityPromptSecLeft: number;
  isPreAlertActive: boolean;
  lastMotionEventType: TrailMotionEventType | null;
  requestMotionPermission: () => Promise<boolean>;
  triggerManualCountdown: (reason: AutoEmergencyReason, isTest?: boolean) => void;
  testFallSensor: () => Promise<void>;
  cancelAlert: () => void;
  acknowledgeOkayCheckIn: () => void;
  sendSosNow: () => void;
}

export function useFallAndInactivityMonitor({
  active,
  isResting,
  isSilentDestination = false,
  isSurvivalMode,
  currentLat,
  currentLng,
  settings,
  onTriggerEmergency,
  onMotionEvent,
  onStepMotionDetected,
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
  const [isInactivityPromptOpen, setIsInactivityPromptOpen] = useState(false);
  const [inactivityPromptSecLeft, setInactivityPromptSecLeft] = useState(INACTIVITY_PROMPT_RESPONSE_SEC);
  const [isPreAlertActive, setIsPreAlertActive] = useState(false);
  const [lastMotionEventType, setLastMotionEventType] = useState<TrailMotionEventType | null>(null);

  const impactTimestampRef = useRef<number | null>(null);
  const lastDropOrSlipAtRef = useRef<number>(0);
  const prevMagRef = useRef<number | null>(null);
  const postImpactMotionCountRef = useRef(0);
  const lastMotionAtRef = useRef(Date.now());
  const gpsAnchorRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  const accelVarianceSamplesRef = useRef<number[]>([]);
  const wakeLockSentinelRef = useRef<{ release?: () => Promise<void> } | null>(null);

  const onTriggerRef = useRef(onTriggerEmergency);
  onTriggerRef.current = onTriggerEmergency;
  const onMotionEventRef = useRef(onMotionEvent);
  onMotionEventRef.current = onMotionEvent;
  const onStepMotionRef = useRef(onStepMotionDetected);
  onStepMotionRef.current = onStepMotionDetected;

  const isCountdownOpenRef = useRef(isCountdownOpen);
  isCountdownOpenRef.current = isCountdownOpen;
  const isPromptOpenRef = useRef(isInactivityPromptOpen);
  isPromptOpenRef.current = isInactivityPromptOpen;
  const isPreAlertRef = useRef(isPreAlertActive);
  isPreAlertRef.current = isPreAlertActive;

  const emitMotionEvent = useCallback(
    (type: TrailMotionEventType, magnitude: number, note?: string) => {
      setLastMotionEventType(type);
      onMotionEventRef.current?.({ type, magnitude, note });
    },
    []
  );

  const clearInactivityAndPreAlert = useCallback(
    (emitResumed = false) => {
      const wasActive = isPromptOpenRef.current || isPreAlertRef.current;
      setIsInactivityPromptOpen(false);
      setInactivityPromptSecLeft(INACTIVITY_PROMPT_RESPONSE_SEC);
      setIsPreAlertActive(false);
      setInactivityElapsedMin(0);
      if (emitResumed && wasActive) {
        emitMotionEvent('resumed', 0, 'Valid hiker movement resumed');
      }
    },
    [emitMotionEvent]
  );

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
      clearInactivityAndPreAlert(false);
      setCountdownReason(reason);
      setIsTestSimulation(isTest);
      setCountdownSec(FALL_COUNTDOWN_SECONDS);
      setIsCountdownOpen(true);
      playStillnessWarningTone(true);
    },
    [clearInactivityAndPreAlert]
  );

  const testFallSensor = useCallback(async () => {
    await requestMotionPermission();
    emitMotionEvent('hard_drop', 32, 'Simulated hard drop test');
    triggerManualCountdown('AUTO_FALL', true);
  }, [requestMotionPermission, triggerManualCountdown, emitMotionEvent]);

  const acknowledgeOkayCheckIn = useCallback(() => {
    lastMotionAtRef.current = Date.now();
    gpsAnchorRef.current = { lat: currentLat, lng: currentLng, atMs: Date.now() };
    clearInactivityAndPreAlert(true);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(0);
      }
    } catch {
      // ignore
    }
  }, [currentLat, currentLng, clearInactivityAndPreAlert]);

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
    clearInactivityAndPreAlert(true);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(0);
      }
    } catch {
      // ignore
    }
  }, [currentLat, currentLng, clearInactivityAndPreAlert]);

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

  // Layer 1 & Layer 2: Hard Drop & Extreme Slip Spike Detection (debounced) + 30s Stillness Check
  useEffect(() => {
    if (!active || !settings.fallDetectionEnabled || typeof window === 'undefined') {
      impactTimestampRef.current = null;
      setPostImpactChecking(false);
      return;
    }

    const dropThresholdMs2 = SENSITIVITY_THRESHOLDS_MS2[settings.sensitivity];
    const slipDeltaThresholdMs2 = SLIP_DELTA_THRESHOLDS_MS2[settings.sensitivity];

    const onMotion = (ev: DeviceMotionEvent) => {
      const ag = ev.accelerationIncludingGravity || ev.acceleration;
      if (!ag) return;
      const ax = ag.x ?? 0;
      const ay = ag.y ?? 0;
      const az = ag.z ?? 0;
      const totalMag = Math.sqrt(ax * ax + ay * ay + az * az);
      const prevMag = prevMagRef.current;
      const jerkDelta = prevMag !== null ? Math.abs(totalMag - prevMag) : 0;
      prevMagRef.current = totalMag;
      const now = Date.now();

      // Track recent magnitude variance for step/low-motion check
      const samples = accelVarianceSamplesRef.current;
      samples.push(totalMag);
      if (samples.length > 24) samples.shift();

      const mean = samples.reduce((s, v) => s + v, 0) / samples.length;
      const variance = samples.reduce((s, v) => s + (v - mean) ** 2, 0) / samples.length;
      if (variance > 0.35) {
        lastMotionAtRef.current = now;
        if (variance > 1.2) {
          onStepMotionRef.current?.();
        }
      }

      if (isCountdownOpenRef.current) return;

      const debounced = now - lastDropOrSlipAtRef.current < MOTION_DEBOUNCE_MS;

      // Hard Drop / High-Impact Spike
      if (!debounced && totalMag > dropThresholdMs2 && impactTimestampRef.current === null) {
        lastDropOrSlipAtRef.current = now;
        impactTimestampRef.current = now;
        postImpactMotionCountRef.current = 0;
        setPostImpactChecking(true);
        setPostImpactSecondsLeft(30);
        clearInactivityAndPreAlert(false);
        emitMotionEvent('hard_drop', totalMag, `Hard drop impact spike (${totalMag.toFixed(1)} m/s²)`);
        return;
      }

      // Extreme Slip (sharp lateral/jerk spike below hard drop threshold)
      const lateralMag = Math.sqrt(ax * ax + ay * ay);
      if (
        !debounced &&
        impactTimestampRef.current === null &&
        jerkDelta >= slipDeltaThresholdMs2 &&
        lateralMag >= 14
      ) {
        lastDropOrSlipAtRef.current = now;
        impactTimestampRef.current = now;
        postImpactMotionCountRef.current = 0;
        setPostImpactChecking(true);
        setPostImpactSecondsLeft(30);
        clearInactivityAndPreAlert(false);
        emitMotionEvent('extreme_slip', jerkDelta, `Extreme slip jerk spike (Δ${jerkDelta.toFixed(1)} m/s²)`);
        return;
      }

      // During 30-second stillness confirmation window, steady walking cancels false alarm
      if (impactTimestampRef.current !== null) {
        const elapsed = now - impactTimestampRef.current;
        if (elapsed > 2500 && variance > 3.2) {
          postImpactMotionCountRef.current += 1;
          if (postImpactMotionCountRef.current >= 4) {
            impactTimestampRef.current = null;
            postImpactMotionCountRef.current = 0;
            setPostImpactChecking(false);
            setPostImpactSecondsLeft(0);
            emitMotionEvent('resumed', totalMag, 'Recovered walking after spike');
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
  }, [active, settings.fallDetectionEnabled, settings.sensitivity, triggerManualCountdown, emitMotionEvent, clearInactivityAndPreAlert]);

  // 5-Minute Inactivity Check-In ("Are you okay?") -> Pre-Alert Escalation (paused while resting or silent destination)
  useEffect(() => {
    if (
      !active ||
      isResting ||
      isSilentDestination ||
      !settings.inactivityCheckEnabled ||
      isCountdownOpen ||
      postImpactChecking
    ) {
      clearInactivityAndPreAlert(false);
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
      clearInactivityAndPreAlert(true);
      return;
    }

    const checkId = window.setInterval(() => {
      if (!gpsAnchorRef.current || isCountdownOpenRef.current || impactTimestampRef.current !== null) return;
      const stillSince = Math.max(gpsAnchorRef.current.atMs, lastMotionAtRef.current - 60_000);
      const elapsedMs = Math.max(0, Date.now() - stillSince);
      const mins = Math.floor(elapsedMs / 60_000);
      setInactivityElapsedMin(mins);

      // Fire 5-minute "Are you okay?" check-in prompt
      if (elapsedMs >= INACTIVITY_CHECKIN_MS && !isPromptOpenRef.current && !isPreAlertRef.current) {
        setIsInactivityPromptOpen(true);
        setInactivityPromptSecLeft(INACTIVITY_PROMPT_RESPONSE_SEC);
        emitMotionEvent('inactivity_prompt', 0, '5-minute inactivity check-in prompt shown');
        playStillnessWarningTone(true);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([300, 120, 300]);
          }
        } catch {
          // ignore
        }
      }

      // Extended immobilization safeguard
      if (mins >= settings.inactivityMinutes) {
        triggerManualCountdown('AUTO_IMMOBILIZED', false);
      }
    }, 10_000);

    return () => window.clearInterval(checkId);
  }, [
    active,
    isResting,
    isSilentDestination,
    settings.inactivityCheckEnabled,
    settings.inactivityMinutes,
    currentLat,
    currentLng,
    isCountdownOpen,
    postImpactChecking,
    triggerManualCountdown,
    emitMotionEvent,
    clearInactivityAndPreAlert,
  ]);

  // Countdown while "Are you okay?" 5-minute check-in prompt is open -> escalate to pre_alert
  useEffect(() => {
    if (!isInactivityPromptOpen) return;

    const chimeId = window.setInterval(() => {
      playStillnessWarningTone(true);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([350, 150, 350]);
        }
      } catch {
        // ignore
      }
    }, 6000);

    const timerId = window.setInterval(() => {
      setInactivityPromptSecLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          window.clearInterval(chimeId);
          setIsInactivityPromptOpen(false);
          setIsPreAlertActive(true);
          emitMotionEvent('pre_alert', 0, 'Unanswered 5-minute inactivity prompt escalated to pre_alert');
          return INACTIVITY_PROMPT_RESPONSE_SEC;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(timerId);
      window.clearInterval(chimeId);
    };
  }, [isInactivityPromptOpen, emitMotionEvent]);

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
    isInactivityPromptOpen,
    inactivityPromptSecLeft,
    isPreAlertActive,
    lastMotionEventType,
    requestMotionPermission,
    triggerManualCountdown,
    testFallSensor,
    cancelAlert,
    acknowledgeOkayCheckIn,
    sendSosNow,
  };
}
