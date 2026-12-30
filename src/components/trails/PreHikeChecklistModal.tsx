import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  ClipboardCheck,
  Droplets,
  Flashlight,
  Footprints,
  X,
} from 'lucide-react';
import { Language } from '../../types';
import {
  FootwearType,
  PreHikeChecklistData,
  loadPreHikeChecklistLocal,
  savePreHikeChecklist,
} from '../../utils/trailExtrasDb';

export interface PreHikeChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (data: PreHikeChecklistData) => void;
  sessionKey: string;
  initialBatteryPct?: number | null;
  language: Language;
}

export const PreHikeChecklistModal: React.FC<PreHikeChecklistModalProps> = ({
  isOpen,
  onClose,
  onComplete,
  sessionKey,
  initialBatteryPct,
  language,
}) => {
  const isBm = language === 'bm';
  const [permitRef, setPermitRef] = useState('');
  const [footwear, setFootwear] = useState<FootwearType>('Trail Runners');
  const [waterLiters, setWaterLiters] = useState('1.5');
  const [hasHeadlamp, setHasHeadlamp] = useState(true);
  const [batteryPct, setBatteryPct] = useState<string>(
    typeof initialBatteryPct === 'number' ? String(Math.round(initialBatteryPct)) : '85'
  );
  const [powerBankMah, setPowerBankMah] = useState('10000');

  useEffect(() => {
    if (!isOpen) return;
    const saved = loadPreHikeChecklistLocal(sessionKey);
    if (saved && !saved.skipped) {
      setPermitRef(saved.permitRef || '');
      setFootwear(saved.footwear || 'Trail Runners');
      setWaterLiters(String(saved.waterLiters || 1.5));
      setHasHeadlamp(Boolean(saved.hasHeadlamp));
      if (typeof saved.batteryPct === 'number') setBatteryPct(String(Math.round(saved.batteryPct)));
      if (typeof saved.powerBankMah === 'number') setPowerBankMah(String(saved.powerBankMah));
    } else if (typeof initialBatteryPct === 'number') {
      setBatteryPct(String(Math.round(initialBatteryPct)));
    }
  }, [isOpen, sessionKey, initialBatteryPct]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const record: PreHikeChecklistData = {
      sessionKey,
      permitRef: permitRef.trim(),
      footwear,
      waterLiters: Math.max(0, parseFloat(waterLiters) || 1.5),
      hasHeadlamp,
      batteryPct: batteryPct.trim() ? Math.max(1, Math.min(100, Number(batteryPct))) : null,
      powerBankMah: powerBankMah.trim() ? Math.max(0, Number(powerBankMah)) : null,
      savedAt: new Date().toISOString(),
      skipped: false,
    };
    await savePreHikeChecklist(record);
    onComplete(record);
    onClose();
  };

  const handleSkip = async () => {
    const record: PreHikeChecklistData = {
      sessionKey,
      permitRef: '',
      footwear: 'Trail Runners',
      waterLiters: 0,
      hasHeadlamp: false,
      batteryPct: typeof initialBatteryPct === 'number' ? Math.round(initialBatteryPct) : null,
      powerBankMah: null,
      savedAt: new Date().toISOString(),
      skipped: true,
    };
    await savePreHikeChecklist(record);
    onComplete(record);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[265] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#081713] border border-emerald-500/45 shadow-2xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>{isBm ? 'Pra-Pendakian (Boleh Langkau)' : 'Pre-Hike Gear (Skippable)'}</span>
            </div>
            <h3 className="text-base font-black text-white">
              {isBm ? 'Permit Perhutanan & Kelengkapan' : 'Forestry Permit & Gear Check'}
            </h3>
            <p className="text-[11px] text-emerald-100/60">
              {isBm
                ? 'Ringkasan ini akan dimasukkan ke Kad Serahan SAR secara automatik.'
                : 'Auto-included inside your SAR Handoff Card (EN & BM).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
            aria-label="Close checklist"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Forestry Permit Reference */}
          <div>
            <label className="block text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1">
              {isBm
                ? 'No. Rujukan Permit Jabatan Perhutanan (Pilihan)'
                : 'Jabatan Perhutanan Permit Ref (Optional)'}
            </label>
            <input
              type="text"
              value={permitRef}
              onChange={(e) => setPermitRef(e.target.value)}
              placeholder={isBm ? 'Cth: JPN-CH-2026-0842' : 'e.g., JPN-CH-2026-0842'}
              className="w-full h-10 px-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-sm text-white placeholder:text-emerald-100/35 focus:outline-none focus:border-emerald-400"
            />
          </div>

          {/* Footwear Type */}
          <div>
            <label className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1.5">
              <Footprints className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isBm ? 'Jenis Kasut' : 'Footwear Type'}</span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Trail Runners', 'Hiking Boots', 'Casual'] as FootwearType[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setFootwear(item)}
                  className={`py-2 px-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                    footwear === item
                      ? 'bg-emerald-600/30 border-emerald-400 text-emerald-100'
                      : 'bg-[#0c1f1a] border-[#1a3a31] text-emerald-100/65 hover:text-white'
                  }`}
                >
                  {isBm
                    ? item === 'Trail Runners'
                      ? 'Kasut Denai'
                      : item === 'Hiking Boots'
                      ? 'But Mendaki'
                      : 'Kasual'
                    : item}
                </button>
              ))}
            </div>
          </div>

          {/* Water & Headlamp */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="flex items-center gap-1 text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1">
                <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                <span>{isBm ? 'Air (Liter)' : 'Water (L)'}</span>
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10"
                value={waterLiters}
                onChange={(e) => setWaterLiters(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1">
                <Flashlight className="w-3.5 h-3.5 text-amber-400" />
                <span>{isBm ? 'Lampu Kepala' : 'Headlamp'}</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5 h-10">
                <button
                  type="button"
                  onClick={() => setHasHeadlamp(true)}
                  className={`rounded-xl border text-xs font-bold cursor-pointer ${
                    hasHeadlamp
                      ? 'bg-emerald-600/30 border-emerald-400 text-emerald-100'
                      : 'bg-[#0c1f1a] border-[#1a3a31] text-emerald-100/60'
                  }`}
                >
                  {isBm ? 'Ya' : 'Yes'}
                </button>
                <button
                  type="button"
                  onClick={() => setHasHeadlamp(false)}
                  className={`rounded-xl border text-xs font-bold cursor-pointer ${
                    !hasHeadlamp
                      ? 'bg-rose-600/25 border-rose-400 text-rose-200'
                      : 'bg-[#0c1f1a] border-[#1a3a31] text-emerald-100/60'
                  }`}
                >
                  {isBm ? 'Tidak' : 'No'}
                </button>
              </div>
            </div>
          </div>

          {/* Starting Battery & Power Bank */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="flex items-center gap-1 text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1">
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isBm ? 'Bateri Telefon (%)' : 'Start Battery (%)'}</span>
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={batteryPct}
                onChange={(e) => setBatteryPct(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-bold uppercase text-emerald-100/80 mb-1">
                {isBm ? 'Power Bank (mAh)' : 'Power Bank (mAh)'}
              </label>
              <input
                type="number"
                step="1000"
                min="0"
                value={powerBankMah}
                onChange={(e) => setPowerBankMah(e.target.value)}
                placeholder="10000"
                className="w-full h-10 px-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-sm font-mono text-white focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleSkip()}
            className="h-11 px-4 rounded-xl bg-[#0c1f1a] hover:bg-white/10 border border-[#1a3a31] text-xs font-bold text-emerald-100/75 cursor-pointer"
          >
            {isBm ? 'Langkau' : 'Skip'}
          </button>
          <button
            type="submit"
            className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer shadow-lg"
          >
            {isBm ? 'Simpan & Sedia Mendaki' : 'Save & Continue'}
          </button>
        </div>
      </form>
    </div>
  );
};
