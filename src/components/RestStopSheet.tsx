import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Coffee,
  Play,
  Plus,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react';

export interface RestReasonOption {
  id: string;
  labelEn: string;
  labelBm: string;
}

export const REST_REASON_OPTIONS: RestReasonOption[] = [
  { id: 'viewpoint', labelEn: 'Viewpoint / Photo Stop', labelBm: 'Pemandangan / Gambar' },
  { id: 'lunch', labelEn: 'Lunch / Snack', labelBm: 'Makan / Snek' },
  { id: 'summit', labelEn: 'Summit Rest', labelBm: 'Rehat Puncak' },
  { id: 'group', labelEn: 'Waiting for Group', labelBm: 'Tunggu Kumpulan' },
  { id: 'weather', labelEn: 'Weather Shelter', labelBm: 'Berteduh Cuaca' },
];

const DURATION_PRESETS = [15, 30, 45, 60];

interface RestStopSheetProps {
  isOpen: boolean;
  lang: 'en' | 'ms';
  onClose: () => void;
  onStartRest: (durationMinutes: number, reasonLabel: string) => void;
}

export const RestStopSheet: React.FC<RestStopSheetProps> = ({
  isOpen,
  lang,
  onClose,
  onStartRest,
}) => {
  const isBm = lang === 'ms';
  const [durationMin, setDurationMin] = useState<number>(30);
  const [selectedReasonId, setSelectedReasonId] = useState<string>('viewpoint');

  useEffect(() => {
    if (isOpen) {
      setDurationMin(30);
      setSelectedReasonId('viewpoint');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedReason =
    REST_REASON_OPTIONS.find((r) => r.id === selectedReasonId) || REST_REASON_OPTIONS[0];
  const reasonLabel = isBm ? selectedReason.labelBm : selectedReason.labelEn;

  return (
    <div className="fixed inset-0 z-[1100] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl border border-emerald-500/25 bg-slate-900 p-5 text-white shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
              <Coffee className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {isBm ? 'Ambil Rehat / Hentian' : 'Take a Break / Rest Stop'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {isBm
                  ? 'Jeda amaran tidak aktif sementara anda berehat'
                  : 'Pause inactivity alerts while resting safely'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBm ? 'Tutup' : 'Close'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Duration Presets */}
        <div className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              {isBm ? 'Tempoh Rehat' : 'Break Duration'}
            </span>
            <span className="rounded-lg bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300">
              {durationMin} {isBm ? 'min' : 'min'}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDurationMin(preset)}
                className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                  durationMin === preset
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-slate-800/80 text-slate-300 hover:border-white/25'
                }`}
              >
                {preset}m
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span className="text-[10px] font-medium text-slate-400">5m</span>
            <input
              type="range"
              min={5}
              max={120}
              step={5}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-amber-400"
            />
            <span className="text-[10px] font-medium text-slate-400">120m</span>
          </div>
        </div>

        {/* Reason Chips */}
        <div className="mb-4">
          <span className="mb-2 block text-xs font-semibold text-slate-300">
            {isBm ? 'Sebab Rehat' : 'Rest Reason'}
          </span>
          <div className="flex flex-wrap gap-2">
            {REST_REASON_OPTIONS.map((opt) => {
              const active = opt.id === selectedReasonId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedReasonId(opt.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-slate-800/70 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {isBm ? opt.labelBm : opt.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* Safety Note */}
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/50 p-3 text-[11px] leading-relaxed text-emerald-100">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            {isBm
              ? 'Amaran tidak aktif akan dijeda semasa rehat. Pengesanan Jatuh Automatik & SOS Manual kekal AKTIF.'
              : 'Inactivity alerts will pause during your break. Auto Fall Detection & Manual SOS stay ACTIVE.'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onStartRest(durationMin, reasonLabel)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3.5 text-sm font-black text-slate-950 shadow-lg hover:bg-amber-300 active:scale-[0.98]"
        >
          <Timer className="h-4 w-4" />
          <span>{isBm ? 'Mula Pemasa Rehat' : 'Start Break Timer'}</span>
        </button>
      </div>
    </div>
  );
};

interface ActiveRestBannerProps {
  restUntilIso: string;
  restReason?: string;
  isExpired: boolean;
  lang: 'en' | 'ms';
  onExtend15Min: () => void;
  onResumeHike: () => void;
}

export const ActiveRestBanner: React.FC<ActiveRestBannerProps> = ({
  restUntilIso,
  restReason,
  isExpired,
  lang,
  onExtend15Min,
  onResumeHike,
}) => {
  const isBm = lang === 'ms';
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    const update = () => {
      const targetMs = new Date(restUntilIso).getTime();
      const diff = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [restUntilIso]);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      className={`rounded-2xl border p-3.5 transition ${
        isExpired
          ? 'border-red-400/60 bg-red-950/85 text-red-50'
          : 'border-amber-400/45 bg-amber-950/60 text-amber-50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isExpired
                ? 'bg-red-500/30 text-red-200 animate-pulse'
                : 'bg-amber-500/25 text-amber-300'
            }`}
          >
            {isExpired ? <BellRing className="h-5 w-5" /> : <Coffee className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide">
              <span>
                {isExpired
                  ? isBm
                    ? 'MASA REHAT TAMAT'
                    : 'BREAK TIMER ENDED'
                  : isBm
                  ? `BEREHAT — ${formatted} lagi`
                  : `RESTING — ${formatted} left`}
              </span>
            </div>
            <p className="text-[11px] opacity-85">
              {restReason || (isBm ? 'Hentian selamat' : 'Safe rest stop')} ·{' '}
              {isExpired
                ? isBm
                  ? 'Sambung mendaki atau lanjutkan masa'
                  : 'Resume hike or extend break'
                : isBm
                ? 'Pengesanan Jatuh & SOS masih AKTIF'
                : 'Fall Detection & SOS remain ACTIVE'}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onExtend15Min}
          className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isBm ? '+15 Min' : '+15 Min'}</span>
        </button>
        <button
          type="button"
          onClick={onResumeHike}
          className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
        >
          <Play className="h-3.5 w-3.5" />
          <span>{isBm ? 'Sambung Mendaki' : 'Resume Hike'}</span>
        </button>
      </div>
    </div>
  );
};
