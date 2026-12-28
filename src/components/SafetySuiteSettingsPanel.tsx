import React from 'react';
import {
  Activity,
  BatteryLow,
  BellRing,
  EyeOff,
  Lock,
  ShieldCheck,
  TestTube2,
} from 'lucide-react';
import type { FallInactivitySettings, FallSensitivity } from '../hooks/useFallAndInactivityMonitor';

interface SafetySuiteSettingsPanelProps {
  settings: FallInactivitySettings;
  onChange: (next: FallInactivitySettings) => void;
  onTestSensor: () => void;
  onRequestPermission: () => void;
  motionPermissionState: 'unknown' | 'granted' | 'denied' | 'unsupported';
  wakeLockActive: boolean;
  isBackgrounded: boolean;
  postImpactChecking: boolean;
  postImpactSecondsLeft: number;
  batterySupported: boolean;
  batteryLevel: number | null;
  survivalMode: boolean;
  onToggleManualSurvival: () => void;
  queuedBreadcrumbCount: number;
  lang: 'en' | 'ms';
}

export const SafetySuiteSettingsPanel: React.FC<SafetySuiteSettingsPanelProps> = ({
  settings,
  onChange,
  onTestSensor,
  onRequestPermission,
  motionPermissionState,
  wakeLockActive,
  isBackgrounded,
  postImpactChecking,
  postImpactSecondsLeft,
  batterySupported,
  batteryLevel,
  survivalMode,
  onToggleManualSurvival,
  queuedBreadcrumbCount,
  lang,
}) => {
  const isBm = lang === 'ms';

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-slate-900/90 p-3.5 text-white">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-white">
              {isBm ? 'Tetapan Keselamatan Pintar' : 'Smart Safety Suite'}
            </h4>
            <p className="text-[10px] text-slate-400">
              {isBm
                ? 'Pengesanan jatuh, tidak aktif & jimat bateri'
                : 'Fall detection, stillness & battery survival'}
            </p>
          </div>
        </div>
        {queuedBreadcrumbCount > 0 && (
          <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
            {queuedBreadcrumbCount} {isBm ? 'beratur' : 'queued'}
          </span>
        )}
      </div>

      {/* Live Warnings */}
      {postImpactChecking && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-950/70 px-3 py-2 text-[11px] font-semibold text-amber-200">
          <Activity className="h-4 w-4 shrink-0 animate-pulse" />
          <span>
            {isBm
              ? `Impak dikesan — memeriksa pergerakan (${postImpactSecondsLeft}s)`
              : `Impact detected — checking stillness (${postImpactSecondsLeft}s)`}
          </span>
        </div>
      )}

      {(isBackgrounded || !wakeLockActive) && (
        <div className="flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-950/50 px-3 py-1.5 text-[10px] text-sky-200">
          {isBackgrounded ? (
            <EyeOff className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {isBm
              ? 'Biarkan skrin terbuka untuk pengesanan sensor jatuh yang paling tepat.'
              : 'Keep screen active for most reliable fall sensor & GPS tracking.'}
          </span>
        </div>
      )}

      {/* Toggles */}
      <div className="space-y-2">
        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-slate-800/60 px-3 py-2">
          <span className="text-xs font-semibold text-slate-200">
            {isBm ? 'Pengesanan Jatuh Automatik' : 'Auto Fall Detection'}
          </span>
          <input
            type="checkbox"
            checked={settings.fallDetectionEnabled}
            onChange={(e) => {
              const checked = e.target.checked;
              if (checked && motionPermissionState === 'unknown') {
                void onRequestPermission();
              }
              onChange({ ...settings, fallDetectionEnabled: checked });
            }}
            className="h-4 w-4 accent-emerald-400"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-slate-800/60 px-3 py-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <BellRing className="h-3.5 w-3.5 text-amber-300" />
            {isBm ? 'Semakan Tidak Aktif' : 'Inactivity Check-In'}
          </span>
          <input
            type="checkbox"
            checked={settings.inactivityCheckEnabled}
            onChange={(e) =>
              onChange({ ...settings, inactivityCheckEnabled: e.target.checked })
            }
            className="h-4 w-4 accent-emerald-400"
          />
        </label>
      </div>

      {/* Sensitivity & Window */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-white/10 bg-slate-800/50 p-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {isBm ? 'Sensitiviti' : 'Sensitivity'}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['low', 'medium', 'high'] as FallSensitivity[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChange({ ...settings, sensitivity: lvl })}
                className={`rounded-lg py-1 text-[10px] font-bold capitalize transition ${
                  settings.sensitivity === lvl
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-700/70 text-slate-300'
                }`}
              >
                {lvl === 'low'
                  ? isBm
                    ? 'Ren'
                    : 'Low'
                  : lvl === 'medium'
                  ? isBm
                    ? 'Sed'
                    : 'Med'
                  : isBm
                  ? 'Ting'
                  : 'High'}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-800/50 p-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {isBm ? 'Tempoh Diam' : 'Inactivity'}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {([10, 15, 30] as const).map((min) => (
              <button
                key={min}
                type="button"
                onClick={() => onChange({ ...settings, inactivityMinutes: min })}
                className={`rounded-lg py-1 text-[10px] font-bold transition ${
                  settings.inactivityMinutes === min
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-700/70 text-slate-300'
                }`}
              >
                {min}m
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Action Buttons: Test Sensor + Manual Battery Survival Mode */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onTestSensor}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
        >
          <TestTube2 className="h-3.5 w-3.5 shrink-0" />
          <span>{isBm ? 'Uji Sensor' : 'Test Sensor'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleManualSurvival}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
            survivalMode
              ? 'border-red-400/50 bg-red-500/20 text-red-200'
              : 'border-white/15 bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          <BatteryLow className="h-3.5 w-3.5 shrink-0" />
          <span>
            {survivalMode
              ? isBm
                ? 'Matikan OLED'
                : 'Exit OLED'
              : batterySupported && batteryLevel !== null
              ? isBm
                ? `Jimat (${batteryLevel}%)`
                : `Survival (${batteryLevel}%)`
              : isBm
              ? 'Mod OLED'
              : 'Battery Mode'}
          </span>
        </button>
      </div>
    </div>
  );
};
