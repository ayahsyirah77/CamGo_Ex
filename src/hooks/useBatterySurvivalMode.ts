import { useCallback, useEffect, useRef, useState } from 'react';

export type BatterySurvivalStage = 'normal' | 'warning' | 'critical';

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface UseBatterySurvivalModeOptions {
  active: boolean;
  isTorchOn?: boolean;
  onWarningStage?: (batteryPercent: number) => void;
  onCriticalLastGasp?: (batteryPercent: number) => void;
}

export interface BatterySurvivalModeState {
  batterySupported: boolean;
  batteryLevel: number | null;
  isCharging: boolean | null;
  stage: BatterySurvivalStage;
  survivalMode: boolean;
  survivalModeAt: string | null;
  lastGaspSentAt: string | null;
  powerBankOverrideOff: boolean;
  torchWarning: boolean;
  enableManualSurvivalMode: () => void;
  turnOffOverride: () => void;
  toggleManualSurvivalMode: () => void;
}

export function useBatterySurvivalMode({
  active,
  isTorchOn = false,
  onWarningStage,
  onCriticalLastGasp,
}: UseBatterySurvivalModeOptions): BatterySurvivalModeState {
  const [batterySupported, setBatterySupported] = useState(false);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean | null>(null);
  const [manualEnabled, setManualEnabled] = useState(false);
  const [powerBankOverrideOff, setPowerBankOverrideOff] = useState(false);
  const [survivalModeAt, setSurvivalModeAt] = useState<string | null>(null);
  const [lastGaspSentAt, setLastGaspSentAt] = useState<string | null>(null);

  const warningFiredRef = useRef(false);
  const criticalFiredRef = useRef(false);
  const onWarningRef = useRef(onWarningStage);
  const onCriticalRef = useRef(onCriticalLastGasp);
  onWarningRef.current = onWarningStage;
  onCriticalRef.current = onCriticalLastGasp;

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
    };
    if (typeof nav.getBattery !== 'function') {
      setBatterySupported(false);
      return;
    }

    let mounted = true;
    let batRef: BatteryManagerLike | null = null;

    const readBattery = () => {
      if (!mounted || !batRef) return;
      const pct = Math.round(batRef.level * 100);
      const charging = Boolean(batRef.charging);
      setBatteryLevel(pct);
      setIsCharging(charging);

      // Auto-reset & disable survival mode when charging above 25%
      if (charging && pct > 25) {
        warningFiredRef.current = false;
        criticalFiredRef.current = false;
        setPowerBankOverrideOff(false);
        setManualEnabled(false);
        setSurvivalModeAt(null);
      }
    };

    nav
      .getBattery()
      .then((bat) => {
        if (!mounted) return;
        batRef = bat;
        setBatterySupported(true);
        readBattery();
        bat.addEventListener?.('levelchange', readBattery);
        bat.addEventListener?.('chargingchange', readBattery);
      })
      .catch(() => {
        if (mounted) setBatterySupported(false);
      });

    return () => {
      mounted = false;
      batRef?.removeEventListener?.('levelchange', readBattery);
      batRef?.removeEventListener?.('chargingchange', readBattery);
    };
  }, []);

  const stage: BatterySurvivalStage =
    batteryLevel !== null && batteryLevel <= 10 && isCharging !== true
      ? 'critical'
      : (batteryLevel !== null && batteryLevel <= 20 && isCharging !== true) || manualEnabled
      ? 'warning'
      : 'normal';

  const survivalMode =
    active && (manualEnabled || (!powerBankOverrideOff && stage !== 'normal'));

  // Trigger one-shot Warning (<=20%) and Critical Last-Gasp (<=10%) callbacks
  useEffect(() => {
    if (!active || batteryLevel === null || isCharging === true) return;

    if (batteryLevel <= 20 && !warningFiredRef.current) {
      warningFiredRef.current = true;
      if (!survivalModeAt) setSurvivalModeAt(new Date().toISOString());
      onWarningRef.current?.(batteryLevel);
    }

    if (batteryLevel <= 10 && !criticalFiredRef.current) {
      criticalFiredRef.current = true;
      const nowIso = new Date().toISOString();
      setLastGaspSentAt(nowIso);
      if (!survivalModeAt) setSurvivalModeAt(nowIso);
      onCriticalRef.current?.(batteryLevel);
    }
  }, [active, batteryLevel, isCharging, survivalModeAt]);

  const enableManualSurvivalMode = useCallback(() => {
    setPowerBankOverrideOff(false);
    setManualEnabled(true);
    setSurvivalModeAt((prev) => prev || new Date().toISOString());
  }, []);

  const turnOffOverride = useCallback(() => {
    setManualEnabled(false);
    setPowerBankOverrideOff(true);
  }, []);

  const toggleManualSurvivalMode = useCallback(() => {
    if (survivalMode) {
      turnOffOverride();
    } else {
      enableManualSurvivalMode();
    }
  }, [survivalMode, turnOffOverride, enableManualSurvivalMode]);

  const torchWarning =
    isTorchOn && batteryLevel !== null && batteryLevel <= 20 && isCharging !== true;

  return {
    batterySupported,
    batteryLevel,
    isCharging,
    stage,
    survivalMode,
    survivalModeAt,
    lastGaspSentAt,
    powerBankOverrideOff,
    torchWarning,
    enableManualSurvivalMode,
    turnOffOverride,
    toggleManualSurvivalMode,
  };
}
