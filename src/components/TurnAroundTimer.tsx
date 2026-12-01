import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Sunset, X } from 'lucide-react';
import { Language } from '../types';
import {
  TurnAroundStatus,
  triggerTurnAroundChime,
} from '../utils/trailSafetyMath';

interface TurnAroundPillProps {
  language: Language;
  status: TurnAroundStatus;
  onClick?: () => void;
}

export const TurnAroundPill: React.FC<TurnAroundPillProps> = ({
  language,
  status,
  onClick,
}) => {
  const isBm = language === 'bm';
  const pillStyle = status.isPastTurnAround
    ? 'bg-rose-950/85 border-rose-500/60 text-rose-200'
    : status.isTurnAroundWarning
    ? 'bg-amber-950/85 border-amber-400/60 text-amber-200'
    : 'bg-stone-900/80 border-white/15 text-stone-200 hover:border-amber-400/40';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2.5 py-1 rounded-xl border text-[10.5px] font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-colors tabular-nums shrink-0 ${pillStyle}`}
      title={
        isBm
          ? `Masa Patah Balik Selamat (~${status.estimatedDescentMinutes} min turun ke permulaan)`
          : `Safe Turn-Around Time (~${status.estimatedDescentMinutes} min descent buffer)`
      }
    >
      <Sunset
        className={`w-3.5 h-3.5 shrink-0 ${
          status.isPastTurnAround
            ? 'text-rose-400'
            : status.isTurnAroundWarning
            ? 'text-amber-300'
            : 'text-orange-300'
        }`}
      />
      <span className="whitespace-nowrap">
        {isBm ? 'Patah Balik:' : 'Turn-Around By:'}{' '}
        <strong className="text-white">{status.turnAroundByFormatted}</strong>
      </span>
      <span className="text-stone-500">·</span>
      <span className="whitespace-nowrap text-amber-200/90">
        {isBm ? 'Senja' : 'Sunset'}: {status.countdownToSunset}
      </span>
    </button>
  );
};

interface TurnAroundWarningBannerProps {
  language: Language;
  status: TurnAroundStatus;
  isRecording: boolean;
}

export const TurnAroundWarningBanner: React.FC<TurnAroundWarningBannerProps> = ({
  language,
  status,
  isRecording,
}) => {
  const isBm = language === 'bm';
  const [dismissed, setDismissed] = useState(false);
  const chimedRef = useRef(false);

  useEffect(() => {
    if (!status.isTurnAroundWarning) {
      chimedRef.current = false;
      setDismissed(false);
      return;
    }
    if (status.isTurnAroundWarning && isRecording && !chimedRef.current) {
      chimedRef.current = true;
      triggerTurnAroundChime();
    }
  }, [status.isTurnAroundWarning, isRecording]);

  if (!status.isTurnAroundWarning || dismissed) {
    return null;
  }

  return (
    <div
      role="alert"
      className={`p-3 rounded-2xl border shadow-xl flex items-start justify-between gap-2.5 animate-in fade-in duration-200 ${
        status.isPastTurnAround
          ? 'bg-rose-950/90 border-rose-500/70 text-rose-100'
          : 'bg-amber-950/90 border-amber-400/70 text-amber-100'
      }`}
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertTriangle
          className={`w-4 h-4 shrink-0 mt-0.5 ${
            status.isPastTurnAround ? 'text-rose-400' : 'text-amber-300'
          }`}
        />
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-mono font-black uppercase tracking-wide">
            {isBm ? 'Amaran Masa Patah Balik' : 'Turn-Around Warning'}
            {' · '}
            <span className="tabular-nums">{status.turnAroundByFormatted}</span>
          </div>
          <p className="text-xs font-medium leading-snug">
            {isBm
              ? `Patah balik segera untuk keluar sebelum gelap (~${status.sunsetFormatted}) — pastikan lampu kepala sedia.`
              : `Turn back soon to exit before dark (~${status.sunsetFormatted}) — keep headlamp ready.`}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={isBm ? 'Tutup amaran' : 'Dismiss warning'}
        className="min-h-[36px] min-w-[36px] rounded-xl bg-black/30 hover:bg-black/50 flex items-center justify-center shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
