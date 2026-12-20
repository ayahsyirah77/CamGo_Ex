import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { ArAssetType, ArStampTarget } from '../config/arTargets';
import {
  DirectoryPlaceOption,
  loadArStampTargets,
  loadDirectoryPlacesForAr,
  resetArStampTargetsToDefault,
  saveArStampTargets,
} from '../services/arTargetsService';
import { Language } from '../types';

interface ArTargetsAdminPanelProps {
  adminUid?: string;
  lang: Language | 'ms';
}

const ASSET_TYPE_OPTIONS: Array<{ value: ArAssetType; labelEn: string; labelMs: string }> = [
  { value: 'glb', labelEn: '3D Model (.glb)', labelMs: 'Model 3D (.glb)' },
  { value: 'image', labelEn: 'Image / Badge (.png/.jpg)', labelMs: 'Imej / Lencana (.png/.jpg)' },
  { value: 'video', labelEn: 'Video Loop (.mp4)', labelMs: 'Video Gelung (.mp4)' },
  { value: 'default_badge', labelEn: 'Default 3D Starter Badge', labelMs: 'Lencana 3D Lalai' },
];

export const ArTargetsAdminPanel: React.FC<ArTargetsAdminPanelProps> = ({ adminUid, lang }) => {
  const isMs = lang === 'ms' || lang === 'bm';

  const [targets, setTargets] = useState<ArStampTarget[]>([]);
  const [directoryPlaces, setDirectoryPlaces] = useState<DirectoryPlaceOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([loadArStampTargets(), loadDirectoryPlacesForAr()])
      .then(([loaded, placesList]) => {
        if (active) {
          setTargets([...loaded].sort((a, b) => a.targetIndex - b.targetIndex));
          setDirectoryPlaces(placesList);
        }
      })
      .catch((err) => {
        if (active) {
          setStatusMessage({
            type: 'error',
            text: err instanceof Error ? err.message : 'Failed to load AR targets.',
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectDirectoryPlace = (idx: number, selectedId: string) => {
    const matched = directoryPlaces.find((p) => p.id === selectedId);
    setTargets((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        if (!matched) {
          return { ...item, stampId: selectedId };
        }
        return {
          ...item,
          stampId: matched.id,
          placeName: matched.name,
          placeNameMs: matched.nameMs || matched.name,
        };
      })
    );
    setStatusMessage(null);
  };

  const updateField = <K extends keyof ArStampTarget>(
    idx: number,
    field: K,
    value: ArStampTarget[K]
  ) => {
    setTargets((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
    setStatusMessage(null);
  };

  const handleAddTarget = () => {
    const maxIndex = targets.reduce((max, t) => Math.max(max, t.targetIndex), -1);
    const nextIndex = maxIndex + 1;
    setTargets((prev) => [
      ...prev,
      {
        targetIndex: nextIndex,
        stampId: `stamp_${nextIndex}`,
        placeName: '',
        placeNameMs: '',
        starsReward: 1,
        assetType: 'default_badge',
        assetUrl: '',
        scale: '0.5 0.5 0.5',
        position: '0 0 0.1',
        rotateAnimation: true,
      },
    ]);
    setStatusMessage(null);
  };

  const handleDeleteTarget = (idx: number) => {
    setTargets((prev) => prev.filter((_, i) => i !== idx));
    setStatusMessage(null);
  };

  const handleSaveLive = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const saved = await saveArStampTargets(targets, adminUid);
      setTargets(saved);
      setStatusMessage({
        type: 'success',
        text: isMs
          ? `Berjaya disimpan secara langsung (${saved.length} sasaran AR).`
          : `Saved live to Firestore (${saved.length} AR targets).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save AR targets.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setStatusMessage(null);
    setConfirmReset(false);
    try {
      const restored = await resetArStampTargetsToDefault(adminUid);
      setTargets(restored);
      setStatusMessage({
        type: 'success',
        text: isMs
          ? 'Sasaran AR telah ditetapkan semula kepada nilai lalai.'
          : 'AR targets reset to defaults and synced live.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not reset AR targets.',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-[#0b1b15] border border-emerald-500/25 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
            <ScanLine className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white">
              {isMs ? 'Konfigurasi Sasaran Cop WebAR' : 'WebAR Stamp Targets Manager'}
            </h3>
            <p className="text-xs text-stone-400">
              {isMs
                ? 'Urus penanda dalam appConfig/arStampTargets tanpa perlu bina semula aplikasi.'
                : 'Manage live markers stored in appConfig/arStampTargets without rebuilding.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddTarget}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{isMs ? 'Tambah Sasaran' : 'Add Target'}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            disabled={resetting || saving}
            className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isMs ? 'Set Semula' : 'Reset'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSaveLive()}
            disabled={saving || resetting || loading}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isMs ? 'Simpan Langsung' : 'Save Live'}</span>
          </button>
        </div>
      </div>

      {confirmReset && (
        <div className="p-3.5 rounded-2xl bg-rose-950/50 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isMs
                ? 'Tetapkan semula semua sasaran AR kepada senarai lalai?'
                : 'Reset all AR stamp targets back to the default configuration?'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1.5 rounded-lg bg-white/10 text-stone-200 cursor-pointer"
            >
              {isMs ? 'Batal' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => void handleResetDefaults()}
              className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
            >
              {isMs ? 'Ya, Set Semula' : 'Yes, Reset'}
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 rounded-2xl bg-zinc-950/70 border border-white/10 flex items-center justify-center gap-2 text-xs text-stone-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>{isMs ? 'Memuatkan sasaran AR...' : 'Loading AR targets...'}</span>
        </div>
      ) : (
        <div className="space-y-3">
          {targets.map((target, idx) => (
            <div
              key={`ar-target-row-${idx}`}
              className="p-4 rounded-2xl bg-zinc-950/80 border border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] font-bold">
                    #{target.targetIndex}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {target.placeName || (isMs ? 'Sasaran Baharu' : 'New Target')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteTarget(idx)}
                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 cursor-pointer"
                  aria-label="Delete target"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">Target Index</span>
                  <input
                    type="number"
                    min={0}
                    value={target.targetIndex}
                    onChange={(e) =>
                      updateField(idx, 'targetIndex', Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Tempat Direktori (Stamp ID)' : 'Directory Place (Stamp ID)'}
                  </span>
                  <select
                    value={target.stampId}
                    onChange={(e) => handleSelectDirectoryPlace(idx, e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">
                      {isMs ? '— Pilih tempat direktori —' : '— Select directory place —'}
                    </option>
                    {target.stampId &&
                      !directoryPlaces.some((p) => p.id === target.stampId) && (
                        <option value={target.stampId}>
                          {target.stampId} ({isMs ? 'ID tersuai' : 'unmatched ID'})
                        </option>
                      )}
                    {directoryPlaces.map((place) => (
                      <option key={place.id} value={place.id}>
                        {place.name} ({place.id})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Nama Tempat (EN)' : 'Place Name (EN)'}
                  </span>
                  <input
                    type="text"
                    value={target.placeName}
                    onChange={(e) => updateField(idx, 'placeName', e.target.value)}
                    placeholder="Tanah Rata Town"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Nama Tempat (BM)' : 'Place Name (BM)'}
                  </span>
                  <input
                    type="text"
                    value={target.placeNameMs}
                    onChange={(e) => updateField(idx, 'placeNameMs', e.target.value)}
                    placeholder="Pekan Tanah Rata"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Ganjaran Bintang' : 'Stars Reward'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={target.starsReward}
                    onChange={(e) =>
                      updateField(
                        idx,
                        'starsReward',
                        Math.max(0, Math.min(5, Math.round(Number(e.target.value) || 0)))
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Jenis Aset' : 'Asset Type'}
                  </span>
                  <select
                    value={target.assetType}
                    onChange={(e) =>
                      updateField(idx, 'assetType', e.target.value as ArAssetType)
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  >
                    {ASSET_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {isMs ? opt.labelMs : opt.labelEn}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-400 font-medium">Asset URL</span>
                  <input
                    type="text"
                    value={target.assetUrl}
                    onChange={(e) => updateField(idx, 'assetUrl', e.target.value)}
                    placeholder="/ar/strawberry.glb or https://..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">Scale (x y z)</span>
                  <input
                    type="text"
                    value={target.scale ?? ''}
                    onChange={(e) => updateField(idx, 'scale', e.target.value)}
                    placeholder="0.5 0.5 0.5"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">Position (x y z)</span>
                  <input
                    type="text"
                    value={target.position ?? ''}
                    onChange={(e) => updateField(idx, 'position', e.target.value)}
                    placeholder="0 0 0.1"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="flex items-center gap-2 pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(target.rotateAnimation)}
                    onChange={(e) => updateField(idx, 'rotateAnimation', e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                  <span className="text-stone-300 font-medium">
                    {isMs ? 'Putaran Perlahan' : 'Slow Rotate Animation'}
                  </span>
                </label>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
