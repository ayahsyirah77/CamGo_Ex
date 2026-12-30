import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  Bug,
  CheckCircle2,
  CloudOff,
  Flag,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Language } from '../../types';
import {
  ConditionPinType,
  TrailConditionPinRecord,
  getAllConditionPins,
  markConditionPinsSynced,
  saveConditionPin,
} from '../../utils/trailExtrasDb';

const PIN_OPTIONS: Array<{
  type: ConditionPinType;
  labelEn: string;
  labelBm: string;
  accent: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    type: 'fallen_tree',
    labelEn: 'Fallen Tree',
    labelBm: 'Pokok Tumbang',
    accent: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
    icon: Trees,
  },
  {
    type: 'wasp_nest',
    labelEn: 'Wasp Nest',
    labelBm: 'Sarang Tebuan',
    accent: 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200',
    icon: Bug,
  },
  {
    type: 'flash_flood_mudslide',
    labelEn: 'Flash Flood / Mudslide',
    labelBm: 'Banjir Kilat / Tanah Runtuh',
    accent: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
    icon: Waves,
  },
  {
    type: 'trail_blocked',
    labelEn: 'Trail Blocked',
    labelBm: 'Laluan Terhalang',
    accent: 'bg-orange-500/20 border-orange-400/50 text-orange-200',
    icon: AlertOctagon,
  },
];

export interface TrailConditionPinProps {
  trailId: string;
  trailName: string;
  sessionId?: string | null;
  currentLat: number;
  currentLng: number;
  accuracyM?: number | null;
  language: Language;
}

/**
 * Batch-flushes all offline-queued trail condition pins to Firestore
 * using a single doc write with `arrayUnion` on `trail_condition_pins/{trailId}`
 * (minimizing Spark write quota).
 */
export async function flushPendingConditionPins(): Promise<number> {
  if (!db || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 0;
  }
  const all = await getAllConditionPins();
  const pending = all.filter((p) => p.syncStatus === 'pending');
  if (!pending.length) return 0;

  const grouped = new Map<string, TrailConditionPinRecord[]>();
  for (const pin of pending) {
    const key = pin.trailId || 'general';
    const arr = grouped.get(key) || [];
    arr.push(pin);
    grouped.set(key, arr);
  }

  let flushed = 0;
  for (const [tId, pins] of grouped.entries()) {
    try {
      await setDoc(
        doc(db, 'trail_condition_pins', tId),
        {
          trailId: tId,
          updatedAt: new Date().toISOString(),
          pins: arrayUnion(...pins.map((p) => ({ ...p, syncStatus: 'synced' }))),
        },
        { merge: true }
      );
      await markConditionPinsSynced(pins.map((p) => p.id));
      flushed += pins.length;
    } catch {
      // Retain pending status in IndexedDB for next reconnect
    }
  }
  return flushed;
}

export const TrailConditionPin: React.FC<TrailConditionPinProps> = ({
  trailId,
  trailName,
  sessionId,
  currentLat,
  currentLng,
  accuracyM,
  language,
}) => {
  const isBm = language === 'bm';
  const [open, setOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const refreshPending = useCallback(async () => {
    const all = await getAllConditionPins();
    setPendingCount(all.filter((p) => p.syncStatus === 'pending').length);
  }, []);

  useEffect(() => {
    void refreshPending();
    const handleOnline = () => {
      void flushPendingConditionPins().then((count) => {
        void refreshPending();
        if (count > 0) {
          setToast(
            isBm
              ? `${count} laporan laluan disegerakkan.`
              : `${count} queued trail pin(s) synced.`
          );
          window.setTimeout(() => setToast(null), 2600);
        }
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isBm, refreshPending]);

  const handleReportPin = async (opt: (typeof PIN_OPTIONS)[number]) => {
    const pin: TrailConditionPinRecord = {
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: opt.type,
      labelEn: opt.labelEn,
      labelBm: opt.labelBm,
      trailId,
      trailName,
      sessionId: sessionId || null,
      lat: currentLat,
      lng: currentLng,
      accuracyM: accuracyM ?? null,
      timestamp: new Date().toISOString(),
      syncStatus: 'pending',
    };
    await saveConditionPin(pin);
    await refreshPending();
    setOpen(false);
    setToast(
      isBm
        ? `Dilaporkan (Disimpan): ${opt.labelBm}`
        : `Pinned offline: ${opt.labelEn}`
    );
    window.setTimeout(() => setToast(null), 2800);

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      const synced = await flushPendingConditionPins();
      if (synced > 0) {
        await refreshPending();
        setToast(
          isBm ? `Dihantar: ${opt.labelBm}` : `Synced: ${opt.labelEn}`
        );
        window.setTimeout(() => setToast(null), 2400);
      }
    }
  };

  return (
    <>
      {/* Floating Quick-Report Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-20 right-4 z-[240] h-11 px-3.5 rounded-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs shadow-2xl border-2 border-stone-950 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
        aria-label={isBm ? 'Lapor Keadaan Laluan' : 'Report Trail Condition'}
      >
        <Flag className="w-4 h-4 shrink-0" />
        <span>{isBm ? 'Lapor' : 'Pin'}</span>
        {pendingCount > 0 && (
          <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-stone-950 text-amber-300 text-[9px] font-mono">
            {pendingCount}
          </span>
        )}
      </button>

      {/* Non-blocking Toast */}
      {toast && (
        <div className="fixed bottom-34 right-4 z-[245] px-3 py-2 rounded-xl bg-[#081713] border border-emerald-400/50 text-emerald-100 text-[11px] font-bold shadow-xl flex items-center gap-1.5">
          {typeof navigator !== 'undefined' && navigator.onLine === false ? (
            <CloudOff className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>{toast}</span>
        </div>
      )}

      {/* One-Tap 4-Icon Quick Drawer */}
      {open && (
        <div className="fixed inset-0 z-[255] bg-black/60 backdrop-blur-[2px] flex items-end justify-center p-3">
          <div className="w-full max-w-sm rounded-3xl bg-[#081713] border border-amber-400/50 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-300">
                  {isBm ? 'Lapor Pantas Luar Talian' : 'Offline Quick Pin'}
                </div>
                <h4 className="text-sm font-black text-white">
                  {isBm ? 'Keadaan Laluan' : 'Trail Condition Pin'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
                aria-label="Close trail condition drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {PIN_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => void handleReportPin(opt)}
                    className={`rounded-2xl border p-3 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer active:scale-95 transition-transform ${opt.accent}`}
                  >
                    <Icon className="w-6 h-6" />
                    <span className="text-[11px] font-extrabold leading-tight">
                      {isBm ? opt.labelBm : opt.labelEn}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-[10px] font-mono text-emerald-100/55 text-center">
              {isBm
                ? `GPS: ${currentLat.toFixed(5)}, ${currentLng.toFixed(5)} · Beratur automatik`
                : `GPS: ${currentLat.toFixed(5)}, ${currentLng.toFixed(5)} · Queues offline in IDB`}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
