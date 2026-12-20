import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlaskConical,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ScanLine,
  Trash2,
  X,
} from 'lucide-react';
import {
  ADMIN_TEST_AR_TARGETS,
  ArAssetType,
  ArStampTarget,
} from '../config/arTargets';
import {
  DirectoryPlaceOption,
  loadArStampTargets,
  loadDirectoryPlacesForAr,
  resetArStampTargetsToDefault,
  saveArStampTargets,
} from '../services/arTargetsService';
import { Language } from '../types';
import {
  downloadMarkerCardPng,
  getMarkerAccent,
  getMarkerSubtitleText,
} from '../utils/arMarkerCanvas';
import { ArMarkerCardPreview } from './ArMarkerCardPreview';

interface ArTargetsAdminPanelProps {
  adminUid?: string;
  lang: Language | 'ms';
}

const ASSET_TYPE_OPTIONS: Array<{ value: ArAssetType; labelEn: string; labelMs: string }> = [
  { value: 'default_badge', labelEn: 'Default 3D Starter Badge', labelMs: 'Lencana 3D Lalai' },
  { value: 'glb', labelEn: '3D Model (.glb)', labelMs: 'Model 3D (.glb)' },
  { value: 'image', labelEn: 'Image / Badge (.png/.jpg)', labelMs: 'Imej / Lencana (.png/.jpg)' },
  { value: 'video', labelEn: 'Video Loop (.mp4)', labelMs: 'Video Gelung (.mp4)' },
];

const TEST_STAMP_PRESETS: Array<{ id: string; en: string; ms: string; color: string }> = [
  { id: 'test_mossy_forest', en: 'TEST: Mossy Forest', ms: 'UJI: Hutan Berlumut', color: '#10b981' },
  { id: 'test_boh_tea', en: 'TEST: BOH Tea', ms: 'UJI: Ladang Teh BOH', color: '#f59e0b' },
  { id: 'test_strawberry', en: 'TEST: KHM Strawberries', ms: 'UJI: KHM Strawberries', color: '#f43f5e' },
];

interface CardFormState {
  editingIndex: number | null; // index inside sorted targets array, or null when adding
  targetIndex: number;
  stampId: string;
  titleEn: string;
  titleMs: string;
  subtitle: string;
  accentColor: string;
  badgeLabel: string;
  isTestMode: boolean;
  imageUrl: string;
  assetType: ArAssetType;
  assetUrl: string;
  starsReward: number;
  scale: string;
  position: string;
  rotateAnimation: boolean;
}

function createBlankForm(nextIndex: number, isTestMode = false): CardFormState {
  return {
    editingIndex: null,
    targetIndex: nextIndex,
    stampId: isTestMode ? `test_marker_${nextIndex}` : '',
    titleEn: '',
    titleMs: '',
    subtitle: isTestMode ? 'Test Mode — No Passport Save' : 'CamGo AR Stamp',
    accentColor: isTestMode ? '#f59e0b' : '#10b981',
    badgeLabel: isTestMode ? `TEST ${nextIndex}` : `STAMP ${nextIndex}`,
    isTestMode,
    imageUrl: '',
    assetType: 'default_badge',
    assetUrl: '',
    starsReward: isTestMode ? 0 : 1,
    scale: '0.5 0.5 0.5',
    position: '0 0 0.1',
    rotateAnimation: true,
  };
}

function cardToFormState(target: ArStampTarget, arrayIndex: number): CardFormState {
  const isTest = Boolean(target.isTestMode);
  return {
    editingIndex: arrayIndex,
    targetIndex: target.targetIndex,
    stampId: target.stampId,
    titleEn: target.placeName,
    titleMs: target.placeNameMs || target.placeName,
    subtitle: getMarkerSubtitleText(target),
    accentColor: getMarkerAccent(target),
    badgeLabel:
      target.badgeLabel?.trim() || (isTest ? `TEST ${target.targetIndex}` : `STAMP ${target.targetIndex}`),
    isTestMode: isTest,
    imageUrl: target.imageUrl || '',
    assetType: target.assetType,
    assetUrl: target.assetUrl || '',
    starsReward: isTest ? 0 : target.starsReward,
    scale: target.scale || (target.assetType === 'glb' ? '0.5 0.5 0.5' : '1 1 1'),
    position: target.position || '0 0 0.1',
    rotateAnimation: target.rotateAnimation !== false,
  };
}

function formStateToTarget(form: CardFormState): ArStampTarget {
  const cleanAccent = /^#[0-9a-fA-F]{3,8}$/.test(form.accentColor.trim())
    ? form.accentColor.trim()
    : form.isTestMode
      ? '#f59e0b'
      : '#10b981';

  return {
    targetIndex: Math.max(0, Math.floor(Number(form.targetIndex) || 0)),
    stampId: form.stampId.trim(),
    placeName: form.titleEn.trim(),
    placeNameMs: form.titleMs.trim() || form.titleEn.trim(),
    starsReward: form.isTestMode
      ? 0
      : Math.max(0, Math.min(5, Math.round(Number(form.starsReward) || 0))),
    assetType: form.assetType,
    assetUrl: form.assetUrl.trim(),
    scale: form.scale.trim() || (form.assetType === 'glb' ? '0.5 0.5 0.5' : '1 1 1'),
    position: form.position.trim() || '0 0 0.1',
    rotateAnimation: form.rotateAnimation,
    isTestMode: form.isTestMode,
    subtitle:
      form.subtitle.trim() ||
      (form.isTestMode ? 'Test Mode — No Passport Save' : 'CamGo AR Stamp'),
    accentColor: cleanAccent,
    labelColor: cleanAccent,
    badgeLabel:
      form.badgeLabel.trim() ||
      (form.isTestMode ? `TEST ${form.targetIndex}` : `STAMP ${form.targetIndex}`),
    ...(form.imageUrl.trim() ? { imageUrl: form.imageUrl.trim() } : {}),
  };
}

export const ArTargetsAdminPanel: React.FC<ArTargetsAdminPanelProps> = ({ adminUid, lang }) => {
  const isMs = lang === 'ms' || lang === 'bm';

  const [targets, setTargets] = useState<ArStampTarget[]>([]);
  const [directoryPlaces, setDirectoryPlaces] = useState<DirectoryPlaceOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [formState, setFormState] = useState<CardFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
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

  const sortedTargets = useMemo(
    () => [...targets].sort((a, b) => a.targetIndex - b.targetIndex),
    [targets]
  );

  const nextAvailableIndex = useMemo(() => {
    const maxIdx = sortedTargets.reduce((max, t) => Math.max(max, t.targetIndex), -1);
    return maxIdx + 1;
  }, [sortedTargets]);

  const openAddForm = (asTestMode = false) => {
    setFormError(null);
    setConfirmDeleteIdx(null);
    setFormState(createBlankForm(nextAvailableIndex, asTestMode));
  };

  const openEditForm = (target: ArStampTarget, sortedIdx: number) => {
    setFormError(null);
    setConfirmDeleteIdx(null);
    setFormState(cardToFormState(target, sortedIdx));
  };

  const handleToggleFormTestMode = (checked: boolean) => {
    setFormState((prev) => {
      if (!prev) return prev;
      const nextBadge = checked
        ? prev.badgeLabel.startsWith('STAMP ')
          ? prev.badgeLabel.replace('STAMP ', 'TEST ')
          : prev.badgeLabel || `TEST ${prev.targetIndex}`
        : prev.badgeLabel.startsWith('TEST ')
          ? prev.badgeLabel.replace('TEST ', 'STAMP ')
          : prev.badgeLabel || `STAMP ${prev.targetIndex}`;
      const nextSubtitle = checked
        ? 'Test Mode — No Passport Save'
        : prev.subtitle === 'Test Mode — No Passport Save'
          ? 'CamGo AR Stamp'
          : prev.subtitle;
      const nextStampId = checked
        ? prev.stampId.startsWith('test_')
          ? prev.stampId
          : `test_marker_${prev.targetIndex}`
        : prev.stampId.startsWith('test_')
          ? ''
          : prev.stampId;
      return {
        ...prev,
        isTestMode: checked,
        starsReward: checked ? 0 : Math.max(1, prev.starsReward || 1),
        badgeLabel: nextBadge,
        subtitle: nextSubtitle,
        stampId: nextStampId,
        accentColor: checked && prev.accentColor === '#10b981' ? '#f59e0b' : prev.accentColor,
      };
    });
  };

  const handleFormPlaceSelect = (selectedId: string) => {
    const matched = directoryPlaces.find((p) => p.id === selectedId);
    setFormState((prev) => {
      if (!prev) return prev;
      if (!matched) {
        return { ...prev, stampId: selectedId };
      }
      return {
        ...prev,
        stampId: matched.id,
        titleEn: matched.name,
        titleMs: matched.nameMs || matched.name,
      };
    });
    setFormError(null);
  };

  const handleApplyForm = (evt: React.FormEvent) => {
    evt.preventDefault();
    if (!formState) return;

    const cleanId = formState.stampId.trim();
    const cleanTitle = formState.titleEn.trim();
    if (!cleanId) {
      setFormError(
        isMs
          ? 'Sila pilih tempat Direktori atau masukkan Stamp ID.'
          : 'Please select a Directory place or enter a Stamp ID.'
      );
      return;
    }
    if (!cleanTitle) {
      setFormError(
        isMs ? 'Sila masukkan Tajuk (EN).' : 'Please enter an English card title.'
      );
      return;
    }

    const updatedCard = formStateToTarget(formState);
    setTargets((prev) => {
      const currentSorted = [...prev].sort((a, b) => a.targetIndex - b.targetIndex);
      if (formState.editingIndex !== null && formState.editingIndex < currentSorted.length) {
        currentSorted[formState.editingIndex] = updatedCard;
      } else {
        currentSorted.push(updatedCard);
      }
      return currentSorted.sort((a, b) => a.targetIndex - b.targetIndex);
    });

    setFormState(null);
    setFormError(null);
    setStatusMessage({
      type: 'success',
      text: isMs
        ? `Kad #${updatedCard.targetIndex} dikemas kini dalam senarai. Tekan "Simpan Langsung" untuk menyiarkan ke Firestore.`
        : `Card #${updatedCard.targetIndex} updated in list. Click "Save Live" to publish to Firestore.`,
    });
  };

  const handleConfirmRemove = (sortedIdx: number) => {
    const removed = sortedTargets[sortedIdx];
    setTargets(sortedTargets.filter((_, i) => i !== sortedIdx));
    setConfirmDeleteIdx(null);
    if (formState?.editingIndex === sortedIdx) {
      setFormState(null);
    }
    if (removed) {
      setStatusMessage({
        type: 'success',
        text: isMs
          ? `Kad #${removed.targetIndex} (${removed.placeName}) dialih keluar. Tekan "Simpan Langsung" untuk menyimpan.`
          : `Card #${removed.targetIndex} (${removed.placeName}) removed. Click "Save Live" to persist.`,
      });
    }
  };

  const handleDownloadPng = async (card: ArStampTarget, key: string) => {
    setDownloadingKey(key);
    try {
      const { usedFallback } = await downloadMarkerCardPng(card, 800);
      setStatusMessage({
        type: 'success',
        text: usedFallback
          ? isMs
            ? `PNG dimuat turun (menggunakan corak geometri kontras tinggi kerana imej luar disekat CORS): #${card.targetIndex}.`
            : `Downloaded PNG for #${card.targetIndex} using high-contrast geometric fallback (external image blocked by CORS).`
          : isMs
            ? `Kad penanda PNG dimuat turun (800×800): #${card.targetIndex} · ${card.placeName}.`
            : `Downloaded 800×800 marker PNG: #${card.targetIndex} · ${card.placeName}.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isMs
              ? 'Gagal menjana fail PNG.'
              : 'Failed to generate PNG marker card.',
      });
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleAddPresetTestCard = (preset: ArStampTarget) => {
    setTargets((prev) => {
      if (prev.some((t) => t.stampId === preset.stampId)) {
        return prev;
      }
      return [...prev, { ...preset }].sort((a, b) => a.targetIndex - b.targetIndex);
    });
    setStatusMessage({
      type: 'success',
      text: isMs
        ? `Penanda ujian "${preset.placeName}" ditambah ke senarai. Tekan "Simpan Langsung" jika mahu simpan.`
        : `Test marker "${preset.placeName}" added to the list. Click "Save Live" to publish if desired.`,
    });
  };

  const handleSaveLive = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const saved = await saveArStampTargets(sortedTargets, adminUid);
      setTargets(saved);
      setStatusMessage({
        type: 'success',
        text: isMs
          ? `Berjaya disimpan secara langsung (${saved.length} kad penanda AR).`
          : `Saved live to Firestore (${saved.length} AR marker cards).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not save AR marker cards.',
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
          ? 'Kad penanda AR telah ditetapkan semula kepada nilai lalai.'
          : 'AR marker cards reset to defaults and synced live.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not reset AR marker cards.',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Marker Cards Manager */}
      <div className="p-4 rounded-2xl bg-[#0b1b15]/95 border border-emerald-500/25 backdrop-blur-md flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
            <ScanLine className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white">
              {isMs ? 'Pengurus Kad Penanda AR' : 'Marker Cards Manager'}
            </h3>
            <p className="text-xs text-stone-400">
              {isMs
                ? 'Tambah, sunting, padam & muat turun kad PNG (800×800) untuk MindAR Compiler. Disimpan dalam appConfig/arStampTargets.'
                : 'Add, edit, remove & download 800×800 PNG cards for the MindAR Compiler. Saved live to appConfig/arStampTargets.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddForm(false)}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>{isMs ? '+ Tambah Kad Penanda' : 'Add Marker Card'}</span>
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

      {/* Confirm Reset Banner */}
      {confirmReset && (
        <div className="p-3.5 rounded-2xl bg-rose-950/50 border border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isMs
                ? 'Tetapkan semula semua kad penanda AR kepada senarai lalai?'
                : 'Reset all AR marker cards back to the default configuration?'}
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

      {/* Toast / Status Message */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span className="break-words">{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="p-1 rounded-lg hover:bg-white/10 text-stone-300 cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Add / Edit Marker Card Form */}
      {formState && (
        <form
          onSubmit={handleApplyForm}
          className="p-4 sm:p-5 rounded-2xl bg-[#071510]/95 border border-emerald-400/35 shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              {formState.isTestMode ? (
                <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <ScanLine className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <h4 className="text-sm font-extrabold text-white truncate">
                {formState.editingIndex !== null
                  ? isMs
                    ? `Sunting Kad Penanda #${formState.targetIndex}`
                    : `Edit Marker Card #${formState.targetIndex}`
                  : isMs
                    ? 'Tambah Kad Penanda Baharu'
                    : 'Add New Marker Card'}
              </h4>
            </div>
            <button
              type="button"
              onClick={() => {
                setFormState(null);
                setFormError(null);
              }}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Live High-Contrast Preview */}
            <div className="lg:col-span-3 space-y-2 max-w-[240px] mx-auto lg:mx-0 w-full">
              <ArMarkerCardPreview card={formStateToTarget(formState)} />
              <p className="text-[10px] text-stone-400 text-center">
                {isMs
                  ? 'Pratonton kad kontras tinggi (PNG 800×800)'
                  : 'High-contrast card preview (exports 800×800 PNG)'}
              </p>
            </div>

            {/* Form Fields */}
            <div className="lg:col-span-9 space-y-3 text-xs">
              {/* Safe Test-Mode Toggle */}
              <div
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  formState.isTestMode
                    ? 'bg-amber-950/40 border-amber-500/40'
                    : 'bg-zinc-900/70 border-white/10'
                }`}
              >
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formState.isTestMode}
                    onChange={(e) => handleToggleFormTestMode(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <FlaskConical className="w-3.5 h-3.5 text-amber-400" />
                    {isMs ? 'Mod Ujian (Selamat)' : 'Test Mode (Safe)'}
                  </span>
                </label>
                <span className="text-[11px] text-stone-300">
                  {formState.isTestMode
                    ? isMs
                      ? 'Tidak pernah memanggil claimArStamp() atau mengubah Pasport.'
                      : 'Never calls claimArStamp() or modifies Passport & Ranks.'
                    : isMs
                      ? 'Dipautkan ke tempat Direktori langsung.'
                      : 'Linked to a live Firestore Directory place.'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Indeks Sasaran' : 'Target Index'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={formState.targetIndex}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        targetIndex: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-400 font-medium">
                    {formState.isTestMode
                      ? isMs
                        ? 'ID Ujian (test_*)'
                        : 'Test Stamp ID (test_*)'
                      : isMs
                        ? 'Tempat Direktori (Stamp ID)'
                        : 'Directory Place (Stamp ID)'}
                  </span>
                  {formState.isTestMode ? (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={formState.stampId}
                        onChange={(e) =>
                          setFormState({ ...formState, stampId: e.target.value })
                        }
                        placeholder="test_mossy_forest"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-amber-500/35 text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {TEST_STAMP_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setFormState({
                                ...formState,
                                stampId: preset.id,
                                titleEn: preset.en,
                                titleMs: preset.ms,
                                accentColor: preset.color,
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-[10px] font-mono text-amber-200 cursor-pointer"
                          >
                            {preset.id}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <select
                      value={formState.stampId}
                      onChange={(e) => handleFormPlaceSelect(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">
                        {isMs ? '— Pilih tempat direktori —' : '— Select directory place —'}
                      </option>
                      {formState.stampId &&
                        !directoryPlaces.some((p) => p.id === formState.stampId) && (
                          <option value={formState.stampId}>
                            {formState.stampId} ({isMs ? 'ID tersuai' : 'unmatched ID'})
                          </option>
                        )}
                      {directoryPlaces.map((place) => (
                        <option key={place.id} value={place.id}>
                          {place.name} ({place.id})
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Tajuk (EN)' : 'Title (EN)'}
                  </span>
                  <input
                    type="text"
                    value={formState.titleEn}
                    onChange={(e) => setFormState({ ...formState, titleEn: e.target.value })}
                    placeholder="Mossy Forest"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Tajuk (BM)' : 'Title (BM)'}
                  </span>
                  <input
                    type="text"
                    value={formState.titleMs}
                    onChange={(e) => setFormState({ ...formState, titleMs: e.target.value })}
                    placeholder="Hutan Berlumut"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Label Lencana' : 'Badge Label'}
                  </span>
                  <input
                    type="text"
                    value={formState.badgeLabel}
                    onChange={(e) => setFormState({ ...formState, badgeLabel: e.target.value })}
                    placeholder="STAMP 0"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono uppercase focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Sarikata Kad' : 'Card Subtitle'}
                  </span>
                  <input
                    type="text"
                    value={formState.subtitle}
                    onChange={(e) => setFormState({ ...formState, subtitle: e.target.value })}
                    placeholder="CamGo AR Stamp"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Warna Aksen' : 'Accent Color'}
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(formState.accentColor) ? formState.accentColor : '#10b981'}
                      onChange={(e) =>
                        setFormState({ ...formState, accentColor: e.target.value })
                      }
                      className="h-9 w-11 rounded-lg bg-zinc-900 border border-white/15 cursor-pointer shrink-0 p-0.5"
                    />
                    <input
                      type="text"
                      value={formState.accentColor}
                      onChange={(e) =>
                        setFormState({ ...formState, accentColor: e.target.value })
                      }
                      placeholder="#10b981"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-stone-400 font-medium">
                    {isMs
                      ? 'URL Imej Kad Pilihan (kosong = geometri automatik)'
                      : 'Custom Card Image URL (optional — blank auto-generates geometric marker)'}
                  </span>
                  <input
                    type="text"
                    value={formState.imageUrl}
                    onChange={(e) => setFormState({ ...formState, imageUrl: e.target.value })}
                    placeholder="https://... or /ar/my-marker.png"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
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
                    disabled={formState.isTestMode}
                    value={formState.isTestMode ? 0 : formState.starsReward}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        starsReward: Math.max(0, Math.min(5, Math.round(Number(e.target.value) || 0))),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">
                    {isMs ? 'Jenis Aset 3D' : 'AR Asset Type'}
                  </span>
                  <select
                    value={formState.assetType}
                    onChange={(e) =>
                      setFormState({ ...formState, assetType: e.target.value as ArAssetType })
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
                  <span className="text-stone-400 font-medium">AR Asset URL (.glb / .png / .mp4)</span>
                  <input
                    type="text"
                    value={formState.assetUrl}
                    onChange={(e) => setFormState({ ...formState, assetUrl: e.target.value })}
                    placeholder="/ar/strawberry.glb or leave empty for 3D starter badge"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">Scale (x y z)</span>
                  <input
                    type="text"
                    value={formState.scale}
                    onChange={(e) => setFormState({ ...formState, scale: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-stone-400 font-medium">Position (x y z)</span>
                  <input
                    type="text"
                    value={formState.position}
                    onChange={(e) => setFormState({ ...formState, position: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="flex items-center gap-2 pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formState.rotateAnimation}
                    onChange={(e) =>
                      setFormState({ ...formState, rotateAnimation: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                  <span className="text-stone-300 font-medium">
                    {isMs ? 'Putaran Perlahan' : 'Slow Rotate'}
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setFormState(null);
                    setFormError(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-stone-200 font-semibold cursor-pointer"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold cursor-pointer"
                >
                  {formState.editingIndex !== null
                    ? isMs
                      ? 'Kemaskini Kad'
                      : 'Update Card'
                    : isMs
                      ? 'Tambah ke Senarai'
                      : 'Add Card to List'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Responsive Marker Cards Grid */}
      {loading ? (
        <div className="p-8 rounded-2xl bg-zinc-950/70 border border-white/10 flex items-center justify-center gap-2 text-xs text-stone-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>{isMs ? 'Memuatkan kad penanda AR...' : 'Loading AR marker cards...'}</span>
        </div>
      ) : sortedTargets.length === 0 ? (
        <div className="p-8 rounded-2xl bg-zinc-950/70 border border-white/10 text-center space-y-2 text-xs text-stone-400">
          <p>{isMs ? 'Tiada kad penanda AR lagi.' : 'No AR marker cards configured yet.'}</p>
          <button
            type="button"
            onClick={() => openAddForm(false)}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 text-zinc-950 font-bold cursor-pointer"
          >
            {isMs ? 'Tambah Kad Pertama' : 'Add Your First Card'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {sortedTargets.map((card, sortedIdx) => {
            const downloadKey = `live-${sortedIdx}-${card.stampId}`;
            const isTest = Boolean(card.isTestMode);
            return (
              <div
                key={`marker-card-${sortedIdx}-${card.stampId}`}
                className={`p-3.5 rounded-2xl backdrop-blur-md border flex flex-col gap-3 transition-colors ${
                  isTest
                    ? 'bg-[#161105]/85 border-amber-500/35'
                    : 'bg-[#081510]/85 border-white/12'
                }`}
              >
                {/* Header Badges */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 font-mono text-[11px] font-extrabold text-white shrink-0">
                      #{card.targetIndex}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide shrink-0 ${
                        isTest
                          ? 'bg-amber-500/20 border border-amber-400/45 text-amber-300'
                          : 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-300'
                      }`}
                    >
                      {isTest ? 'TEST MODE' : 'LIVE'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-stone-400 truncate">
                    {isTest ? '0★' : `+${card.starsReward}★`} · {card.assetType}
                  </span>
                </div>

                {/* Crisp Marker Card Preview */}
                <ArMarkerCardPreview card={card} />

                {/* Metadata */}
                <div className="min-w-0 space-y-0.5">
                  <h4 className="text-sm font-extrabold text-white truncate">
                    {card.placeName}
                  </h4>
                  <p className="text-[11px] text-stone-300 truncate">{card.placeNameMs}</p>
                  <p className="text-[10px] font-mono text-stone-400 truncate">
                    ID: {card.stampId}
                  </p>
                </div>

                {/* Card Actions: Edit / Download PNG / Remove */}
                {confirmDeleteIdx === sortedIdx ? (
                  <div className="pt-2 border-t border-rose-500/30 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-rose-200 font-semibold truncate">
                      {isMs ? 'Padam kad ini?' : 'Remove card?'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteIdx(null)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-stone-200 cursor-pointer"
                      >
                        {isMs ? 'Batal' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmRemove(sortedIdx)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
                      >
                        {isMs ? 'Padam' : 'Confirm'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-white/10 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openEditForm(card, sortedIdx)}
                      className="py-1.5 px-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isMs ? 'Sunting' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadPng(card, downloadKey)}
                      disabled={downloadingKey === downloadKey}
                      className="py-1.5 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {downloadingKey === downloadKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteIdx(sortedIdx)}
                      className="py-1.5 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-200 font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isMs ? 'Padam' : 'Remove'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Dedicated Admin-Only Test Markers Section (Safe — Zero Passport/Directory Impact) */}
      <section className="p-4 rounded-2xl bg-[#130f05]/90 border border-amber-500/35 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-extrabold text-amber-100">
                {isMs ? 'Penanda Ujian (Admin Sahaja)' : 'Test Markers (Admin Only)'}
              </h4>
              <p className="text-[11px] text-amber-200/75">
                {isMs
                  ? 'Kad kontras tinggi untuk ujian penjejakan AR & kompilasi public/ar/camgo-targets.mind. Tiada bintang Pasport disimpan.'
                  : 'High-contrast printable/scannable markers for AR tracking tests and compiling public/ar/camgo-targets.mind. Never saves Passport stars.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddForm(true)}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isMs ? 'Kad Ujian Baharu' : 'New Test Card'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ADMIN_TEST_AR_TARGETS.map((testCard) => {
            const downloadKey = `preset-${testCard.stampId}`;
            const alreadyInList = targets.some((t) => t.stampId === testCard.stampId);
            return (
              <div
                key={testCard.stampId}
                className="p-3 rounded-2xl bg-zinc-950/85 border border-amber-500/25 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-extrabold">
                    TEST {testCard.targetIndex}
                  </span>
                  <span className="text-[10px] font-mono text-stone-400 truncate">
                    {testCard.stampId}
                  </span>
                </div>

                <ArMarkerCardPreview card={testCard} />

                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white truncate">
                    {isMs ? testCard.placeNameMs : testCard.placeName}
                  </p>
                  <p className="text-[10px] text-amber-300/80 truncate">
                    {isMs
                      ? 'Mod Ujian — Tiada simpanan Pasport'
                      : 'Test Mode — No Passport Save'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPng(testCard, downloadKey)}
                    disabled={downloadingKey === downloadKey}
                    className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {downloadingKey === downloadKey ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{isMs ? 'Muat Turun PNG' : 'Download PNG'}</span>
                  </button>

                  {!alreadyInList && (
                    <button
                      type="button"
                      onClick={() => handleAddPresetTestCard(testCard)}
                      className="py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-stone-200 text-xs font-semibold cursor-pointer transition-colors shrink-0"
                      title={isMs ? 'Tambah ke senarai' : 'Add to Marker List'}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
