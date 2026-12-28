import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Phone,
  ShieldAlert,
  Siren,
  TestTube2,
} from 'lucide-react';
import type { AutoEmergencyReason } from '../hooks/useFallAndInactivityMonitor';

interface FallCountdownOverlayProps {
  isOpen: boolean;
  countdownSec: number;
  totalSec: number;
  reason: AutoEmergencyReason;
  isTestSimulation: boolean;
  smsUrl: string;
  recipientPhone?: string;
  lang: 'en' | 'ms';
  onCancel: () => void;
  onSendNow: () => void;
}

export const FallCountdownOverlay: React.FC<FallCountdownOverlayProps> = ({
  isOpen,
  countdownSec,
  totalSec,
  reason,
  isTestSimulation,
  smsUrl,
  recipientPhone,
  lang,
  onCancel,
  onSendNow,
}) => {
  if (!isOpen) return null;

  const isBm = lang === 'ms';
  const safeTotal = Math.max(1, totalSec);
  const progress = Math.max(0, Math.min(1, countdownSec / safeTotal));
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const title =
    reason === 'AUTO_FALL'
      ? isBm
        ? 'Impak / Jatuh Dikesan'
        : 'Fall / Impact Detected'
      : isBm
      ? 'Tiada Pergerakan Dikesan'
      : 'No Movement Detected';

  const subtitle = isTestSimulation
    ? isBm
      ? 'Mod Simulasi Ujian — Tiada amaran Firestore sebenar akan dihantar.'
      : 'Test Simulation Mode — No real Firestore SOS will be dispatched.'
    : isBm
    ? 'Sahkan anda selamat sebelum amaran kecemasan dihantar secara automatik.'
    : 'Confirm you are safe before your emergency alert dispatches automatically.';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fall-countdown-title"
      className="fixed inset-0 z-[1200] flex flex-col items-center justify-between bg-red-950/97 px-5 py-7 text-white backdrop-blur-md"
    >
      {/* Top Status Bar */}
      <div className="flex w-full max-w-md flex-col items-center gap-2 text-center">
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${
            isTestSimulation
              ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
              : 'border-red-300/60 bg-red-600/30 text-red-100 animate-pulse'
          }`}
        >
          {isTestSimulation ? (
            <>
              <TestTube2 className="h-3.5 w-3.5" />
              {isBm ? 'SIMULASI SENSOR' : 'SENSOR TEST'}
            </>
          ) : (
            <>
              <Siren className="h-3.5 w-3.5" />
              {isBm ? 'AMARAN AUTOMATIK AKTIF' : 'DEAD-MAN SWITCH ACTIVE'}
            </>
          )}
        </div>
        <h2
          id="fall-countdown-title"
          className="text-2xl font-black tracking-tight text-white"
        >
          {title}
        </h2>
        <p className="text-xs leading-relaxed text-red-100/90">{subtitle}</p>
      </div>

      {/* Countdown Ring */}
      <div className="relative my-2 flex h-52 w-52 items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 200 200">
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="12"
          />
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke={isTestSimulation ? '#fbbf24' : '#f87171'}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.9s linear' }}
          />
        </svg>
        <div className="absolute flex flex-col items-center justify-center">
          <span className="font-mono text-6xl font-black tabular-nums leading-none text-white">
            {countdownSec}
          </span>
          <span className="mt-1 text-[11px] font-bold uppercase tracking-widest text-red-200">
            {isBm ? 'SAAT LAGI' : 'SECONDS LEFT'}
          </span>
        </div>
      </div>

      {/* Action Buttons & SMS Fallback */}
      <div className="flex w-full max-w-md flex-col gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 px-5 py-4 text-base font-black uppercase tracking-wide text-slate-950 shadow-xl shadow-emerald-950/50 active:scale-[0.98]"
        >
          <CheckCircle2 className="h-6 w-6 shrink-0" />
          <span>{isBm ? 'SAYA OK — BATAL AMARAN' : "I'M OK — CANCEL ALERT"}</span>
        </button>

        <button
          type="button"
          onClick={onSendNow}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-red-300/70 bg-red-600 px-5 py-3.5 text-sm font-black uppercase tracking-wide text-white shadow-lg active:scale-[0.98]"
        >
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>
            {isTestSimulation
              ? isBm
                ? 'TAMATKAN UJIAN SEKARANG'
                : 'FINISH TEST SIMULATION'
              : isBm
              ? 'HANTAR SOS SEKARANG'
              : 'SEND SOS NOW'}
          </span>
        </button>

        {/* Pre-filled SMS Fallback Card */}
        <div className="rounded-xl border border-white/15 bg-black/35 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isBm
                ? 'Tiada data? Hantar koordinat GPS terus melalui SMS:'
                : 'No mobile data? Send GPS coordinates directly via SMS:'}
            </span>
          </div>
          <div className="flex gap-2">
            <a
              href={smsUrl}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>
                {isBm ? 'Buka SMS Kecemasan' : 'Open Emergency SMS'}
                {recipientPhone ? ` (${recipientPhone})` : ''}
              </span>
            </a>
            <a
              href="tel:999"
              className="flex items-center justify-center gap-1 rounded-lg bg-red-700/80 px-3 py-2 text-xs font-bold text-white hover:bg-red-600"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>999</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
