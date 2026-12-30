import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bell, Clock, Sunset } from 'lucide-react';
import { Language } from '../../types';
import { evaluateSafeReturnClock } from '../../utils/solarCalc';

export interface SafeReturnClockProps {
  hikeStartIso?: string | null;
  estDurationHours: number;
  language: Language;
  compact?: boolean;
}

export const SafeReturnClock: React.FC<SafeReturnClockProps> = ({
  hikeStartIso,
  estDurationHours,
  language,
  compact = false,
}) => {
  const isBm = language === 'bm';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const notifiedRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const hikeStartMs = useMemo(() => {
    if (hikeStartIso) {
      const parsed = Date.parse(hikeStartIso);
      if (Number.isFinite(parsed)) return parsed;
    }
    return nowMs;
  }, [hikeStartIso, nowMs]);

  const clock = useMemo(
    () =>
      evaluateSafeReturnClock({
        hikeStartMs,
        estDurationHours,
        nowMs,
      }),
    [hikeStartMs, estDurationHours, nowMs]
  );

  const isAlertActive = clock.isTurnaroundReached || clock.isProjectedPastSunset;

  useEffect(() => {
    if (!isAlertActive || notifiedRef.current) return;
    notifiedRef.current = true;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([220, 120, 220]);
      }
    } catch {
      // Ignore vibration denial
    }
    try {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification(
          isBm ? 'Amaran Masa Patah Balik CamGo' : 'CamGo Safe Turnaround Alert',
          {
            body: isBm
              ? `Matahari terbenam ~${clock.sunsetFormatted12h}. Sila mula berpatah balik sekarang (penimbal 45 minit).`
              : `Cameron sunset ~${clock.sunsetFormatted12h}. Begin turning back now to keep a 45-min daylight buffer.`,
          }
        );
      }
    } catch {
      // Ignore notification restrictions
    }
  }, [isAlertActive, isBm, clock.sunsetFormatted12h]);

  const enableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      if (Notification.permission === 'default') {
        await Notification.requestPermission();
      }
    } catch {
      // Ignore permission errors
    }
  };

  const containerStyle = clock.isAfterSunset
    ? 'bg-rose-950/75 border-rose-400/70 text-rose-100'
    : isAlertActive
    ? 'bg-amber-950/70 border-amber-400/70 text-amber-100'
    : 'bg-[#091814] border-[#1a3a31] text-emerald-100';

  const turnaroundCountdown =
    clock.minutesToTurnaround > 60
      ? `${Math.floor(clock.minutesToTurnaround / 60)}h ${clock.minutesToTurnaround % 60}m`
      : clock.minutesToTurnaround > 0
      ? `${clock.minutesToTurnaround}m`
      : isBm
      ? 'LEWAT'
      : 'PAST';

  return (
    <div className={`rounded-xl border px-3 py-2.5 space-y-1.5 ${containerStyle}`}>
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider min-w-0">
          <Sunset
            className={`w-3.5 h-3.5 shrink-0 ${
              isAlertActive ? 'text-amber-300' : 'text-emerald-400'
            }`}
          />
          <span className="truncate">
            {isBm ? 'Jam Pulang Selamat' : 'Safe Return Clock'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 font-mono font-bold">
          <span>
            {isBm ? 'Senja' : 'Sunset'} {clock.sunsetFormatted12h}
          </span>
          {typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'default' && (
              <button
                type="button"
                onClick={() => void enableNotifications()}
                className="p-0.5 rounded hover:bg-white/10 text-emerald-300 cursor-pointer"
                title={isBm ? 'Aktifkan notifikasi' : 'Enable turnaround notification'}
              >
                <Bell className="w-3 h-3" />
              </button>
            )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
        <div className="rounded-lg bg-black/30 px-2 py-1">
          <div className="text-emerald-100/55 uppercase font-mono">
            {isBm ? 'Patah Balik' : 'Turnaround'}
          </div>
          <div className="font-mono font-black text-white text-[11px] tabular-nums">
            {clock.latestTurnaroundFormatted}
          </div>
        </div>
        <div className="rounded-lg bg-black/30 px-2 py-1">
          <div className="text-emerald-100/55 uppercase font-mono">
            {isBm ? 'Jangka Tiba' : 'Est. Return'}
          </div>
          <div
            className={`font-mono font-black text-[11px] tabular-nums ${
              clock.isProjectedPastSunset ? 'text-amber-300' : 'text-white'
            }`}
          >
            {clock.projectedReturnFormatted}
          </div>
        </div>
        <div className="rounded-lg bg-black/30 px-2 py-1">
          <div className="text-emerald-100/55 uppercase font-mono flex items-center gap-1">
            <Clock className="w-2.5 h-2.5" />
            <span>{isBm ? 'Baki' : 'Window'}</span>
          </div>
          <div
            className={`font-mono font-black text-[11px] tabular-nums ${
              clock.minutesToTurnaround <= 0
                ? 'text-rose-300'
                : clock.minutesToTurnaround <= 30
                ? 'text-amber-300'
                : 'text-emerald-300'
            }`}
          >
            {turnaroundCountdown}
          </div>
        </div>
      </div>

      {isAlertActive && !compact && (
        <div className="flex items-start gap-1.5 pt-0.5 text-[10.5px] font-semibold leading-snug">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
          <span>
            {clock.isAfterSunset
              ? isBm
                ? 'Sudah selepas waktu matahari terbenam. Gunakan lampu kepala & keluar dengan berhati-hati.'
                : 'Past sunset. Turn on headlamp, stay on main ridge path & alert emergency contact.'
              : clock.isTurnaroundReached
              ? isBm
                ? 'Ambang patah balik dicapai! Mula turun sekarang (penimbal siang 45 minit).'
                : 'Turnaround threshold reached! Head back now to preserve a 45-min daylight buffer.'
              : isBm
              ? 'Jangkaan pulang melewati penimbal 45 minit sebelum senja. Bawa lampu kepala & cepatkan langkah.'
              : 'Projected finish passes the 45-min pre-sunset buffer. Pack a headlamp or turn back earlier.'}
          </span>
        </div>
      )}
    </div>
  );
};
