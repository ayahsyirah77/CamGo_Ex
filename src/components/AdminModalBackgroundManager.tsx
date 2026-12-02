import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_MODAL_BG_URL,
  MAX_MODAL_THEMES_DOC_BYTES,
  MODAL_THEME_SLOTS,
  ModalThemeId,
  ModalThemesConfig,
  compressModalBackgroundToBase64,
  estimateModalThemesByteSize,
  getCachedModalThemes,
  resolveModalBackgroundUrl,
  saveModalThemes,
  subscribeModalThemes,
} from '../services/modalThemesService';

interface AdminModalBackgroundManagerProps {
  onActivityLog?: (msg: string) => void;
}

export const AdminModalBackgroundManager: React.FC<
  AdminModalBackgroundManagerProps
> = ({ onActivityLog }) => {
  const [savedConfig, setSavedConfig] = useState<ModalThemesConfig>(() =>
    getCachedModalThemes()
  );
  const [draftConfig, setDraftConfig] = useState<ModalThemesConfig>(() =>
    getCachedModalThemes()
  );
  const [selectedModalId, setSelectedModalId] =
    useState<Exclude<ModalThemeId, 'global'>>('trails');

  const [uploadingTarget, setUploadingTarget] = useState<
    'global' | 'override' | null
  >(null);
  const [savingTarget, setSavingTarget] = useState<
    'global' | 'override' | 'resetAll' | null
  >(null);
  const [dragTarget, setDragTarget] = useState<'global' | 'override' | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    target: 'global' | 'override';
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsub = subscribeModalThemes((cfg) => {
      setSavedConfig(cfg);
      setDraftConfig((prev) => ({
        globalBgUrl: prev.globalBgUrl || cfg.globalBgUrl,
        modalOverrides: { ...cfg.modalOverrides, ...prev.modalOverrides },
        updatedAt: cfg.updatedAt,
        updatedBy: cfg.updatedBy,
      }));
    });
    return () => unsub();
  }, []);

  const showFeedback = (
    target: 'global' | 'override',
    type: 'success' | 'error' | 'info',
    text: string
  ) => {
    setFeedback({ target, type, text });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const payloadBytes = useMemo(
    () => estimateModalThemesByteSize(draftConfig),
    [draftConfig]
  );
  const payloadKb = Math.max(1, Math.round(payloadBytes / 1024));
  const maxKb = Math.round(MAX_MODAL_THEMES_DOC_BYTES / 1024);
  const payloadPct = Math.min(
    100,
    Math.round((payloadBytes / MAX_MODAL_THEMES_DOC_BYTES) * 100)
  );

  const selectedSlotMeta =
    MODAL_THEME_SLOTS.find((s) => s.id === selectedModalId) ||
    MODAL_THEME_SLOTS[0];

  const handleFilePick = async (
    target: 'global' | 'override',
    file: File
  ) => {
    const lowerName = file.name.toLowerCase();
    const isValid =
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
        file.type.toLowerCase()
      ) || /\.(jpe?g|png|webp)$/i.test(lowerName);

    if (!isValid) {
      showFeedback(
        target,
        'error',
        'Please select a JPG, PNG, or WEBP image file.'
      );
      return;
    }

    setUploadingTarget(target);
    try {
      const { dataUrl, byteSize } = await compressModalBackgroundToBase64(file);
      const nextDraft: ModalThemesConfig =
        target === 'global'
          ? { ...draftConfig, globalBgUrl: dataUrl }
          : {
              ...draftConfig,
              modalOverrides: {
                ...draftConfig.modalOverrides,
                [selectedModalId]: dataUrl,
              },
            };

      const nextBytes = estimateModalThemesByteSize(nextDraft);
      if (nextBytes > MAX_MODAL_THEMES_DOC_BYTES) {
        showFeedback(
          target,
          'error',
          `Adding this compressed Base64 (${Math.round(
            byteSize / 1024
          )} KB) puts the Firestore document at ${Math.round(
            nextBytes / 1024
          )} KB (limit ${maxKb} KB). Use a direct ImgBB/HTTPS URL or reset other Base64 slots.`
        );
        return;
      }

      setDraftConfig(nextDraft);
      showFeedback(
        target,
        'info',
        `Compressed Base64 ready (${Math.round(
          byteSize / 1024
        )} KB). Click Save to publish to Firestore.`
      );
    } catch (err: any) {
      showFeedback(
        target,
        'error',
        err?.message || 'Failed to compress selected image.'
      );
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSaveGlobal = async () => {
    setSavingTarget('global');
    try {
      const nextConfig: ModalThemesConfig = {
        ...savedConfig,
        globalBgUrl: (draftConfig.globalBgUrl || '').trim(),
        modalOverrides: draftConfig.modalOverrides,
      };
      const res = await saveModalThemes(nextConfig);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showFeedback(
        'global',
        'success',
        res.syncedCloud
          ? 'Global pop-up modal backdrop saved to Firestore (app_settings/modal_themes).'
          : 'Global backdrop cached locally (offline mode).'
      );
      onActivityLog?.('Updated Global Pop-Up Modal Background');
    } catch (err: any) {
      showFeedback(
        'global',
        'error',
        err?.message || 'Failed to save global modal backdrop.'
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleResetGlobal = async () => {
    setSavingTarget('global');
    try {
      const nextConfig: ModalThemesConfig = {
        ...savedConfig,
        globalBgUrl: '',
        modalOverrides: draftConfig.modalOverrides,
      };
      const res = await saveModalThemes(nextConfig);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showFeedback(
        'global',
        'success',
        'Global backdrop reset to default Cameron Highlands mountain image.'
      );
      onActivityLog?.('Reset Global Pop-Up Modal Background to default');
    } catch (err: any) {
      showFeedback(
        'global',
        'error',
        err?.message || 'Could not reset global backdrop.'
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleSaveOverride = async () => {
    setSavingTarget('override');
    try {
      const val = (draftConfig.modalOverrides?.[selectedModalId] || '').trim();
      const nextOverrides = { ...savedConfig.modalOverrides };
      if (val) {
        nextOverrides[selectedModalId] = val;
      } else {
        delete nextOverrides[selectedModalId];
      }
      const nextConfig: ModalThemesConfig = {
        ...savedConfig,
        globalBgUrl: (draftConfig.globalBgUrl || savedConfig.globalBgUrl || '').trim(),
        modalOverrides: nextOverrides,
      };
      const res = await saveModalThemes(nextConfig);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showFeedback(
        'override',
        'success',
        `${selectedSlotMeta.label} backdrop synced to Firestore (app_settings/modal_themes).`
      );
      onActivityLog?.(`Updated modal backdrop for ${selectedSlotMeta.label}`);
    } catch (err: any) {
      showFeedback(
        'override',
        'error',
        err?.message || 'Failed to save modal override.'
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleResetOverride = async () => {
    setSavingTarget('override');
    try {
      const nextOverrides = { ...savedConfig.modalOverrides };
      delete nextOverrides[selectedModalId];
      const nextConfig: ModalThemesConfig = {
        ...savedConfig,
        modalOverrides: nextOverrides,
      };
      const res = await saveModalThemes(nextConfig);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showFeedback(
        'override',
        'success',
        `${selectedSlotMeta.label} reverted to Global / Default backdrop.`
      );
      onActivityLog?.(`Reset modal backdrop for ${selectedSlotMeta.label}`);
    } catch (err: any) {
      showFeedback(
        'override',
        'error',
        err?.message || 'Failed to reset modal override.'
      );
    } finally {
      setSavingTarget(null);
    }
  };

  const handleResetAllToDefault = async () => {
    setSavingTarget('resetAll');
    try {
      const res = await saveModalThemes({
        globalBgUrl: '',
        modalOverrides: {},
      });
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showFeedback(
        'global',
        'success',
        'All global and per-modal backgrounds reset to default mountain image.'
      );
      onActivityLog?.('Reset all Pop-Up Modal Backgrounds to default');
    } catch (err: any) {
      showFeedback('global', 'error', err?.message || 'Failed to reset all.');
    } finally {
      setSavingTarget(null);
    }
  };

  const globalPreviewUrl =
    (draftConfig.globalBgUrl || '').trim() || DEFAULT_MODAL_BG_URL;
  const currentOverrideVal =
    draftConfig.modalOverrides?.[selectedModalId] || '';
  const overridePreviewUrl = resolveModalBackgroundUrl(
    draftConfig,
    selectedModalId
  );
  const customOverrideCount = Object.keys(
    savedConfig.modalOverrides || {}
  ).length;

  return (
    <div className="p-6 rounded-3xl bg-stone-900/95 border border-violet-500/35 shadow-2xl space-y-5">
      {/* Header & Document Size Meter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-violet-500/20 text-violet-300 border border-violet-500/35 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-stone-100 flex items-center gap-2 flex-wrap">
              <span>Full-Page Pop-Up Background Manager</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/35 text-[10px] font-mono font-bold text-violet-300">
                FIRESTORE: app_settings/modal_themes
              </span>
            </h4>
            <p className="text-xs text-stone-400 mt-0.5">
              Customize the frosted-glass scenic backdrop globally across every pop-up view or override individual modals using an image URL (e.g. ImgBB) or compressed Base64 upload.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3 py-2 rounded-2xl bg-stone-950/90 border border-white/10 space-y-1 min-w-[180px]">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-stone-400">Firestore Doc Size</span>
              <span
                className={`font-bold tabular-nums ${
                  payloadPct > 85 ? 'text-rose-400' : 'text-emerald-300'
                }`}
              >
                {payloadKb} KB / {maxKb} KB
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-stone-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  payloadPct > 85 ? 'bg-rose-500' : 'bg-violet-400'
                }`}
                style={{ width: `${payloadPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingTarget !== null}
            onClick={handleResetAllToDefault}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-xs font-bold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
            <span>Reset All to Default Image</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Column 1: Global Pop-Up Backdrop */}
        <div className="rounded-2xl bg-stone-950/85 border border-emerald-500/30 p-4 flex flex-col justify-between gap-3.5 shadow-xl">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                <h5 className="text-sm font-bold text-white">
                  Global Pop-Up Modal Background
                </h5>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                {savedConfig.globalBgUrl ? 'CUSTOM GLOBAL' : 'DEFAULT ASSET'}
              </span>
            </div>
            <p className="text-[11px] text-stone-400">
              Applies behind all full-page views (Highland Trails, Taxi, Portals, Bus, Weather/Traffic capsules, Dashboard) unless overridden per modal.
            </p>
          </div>

          {/* Frosted-glass Preview */}
          <div className="relative h-36 rounded-xl overflow-hidden border border-white/15 bg-slate-950">
            <img
              src={globalPreviewUrl}
              alt="Global modal backdrop preview"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.src = DEFAULT_MODAL_BG_URL;
              }}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 backdrop-blur-md bg-slate-950/75 flex flex-col justify-between p-3">
              <span className="self-start px-2 py-0.5 rounded-md bg-stone-950/80 border border-white/15 text-[9.5px] font-mono font-bold text-emerald-300">
                {draftConfig.globalBgUrl.trim()
                  ? 'Custom Frosted Glass Preview'
                  : 'Default Frosted Mountain Preview'}
              </span>
              <div className="space-y-0.5">
                <div className="text-xs font-extrabold text-white">
                  Sample Modal Header &amp; Readable Body Copy
                </div>
                <div className="text-[10px] text-stone-300">
                  Overlay: backdrop-blur-md bg-slate-950/75
                </div>
              </div>
            </div>
          </div>

          {/* Base64 Compressed Drop Zone */}
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('global');
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragTarget(null);
              const f = e.dataTransfer?.files?.[0];
              if (f) handleFilePick('global', f);
            }}
            className={`min-h-[68px] rounded-xl border-2 border-dashed px-3 py-2 flex flex-col items-center justify-center text-center gap-1 cursor-pointer transition-all ${
              dragTarget === 'global'
                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                : 'border-white/15 hover:border-emerald-400/50 bg-stone-900/70 text-stone-300'
            }`}
          >
            {uploadingTarget === 'global' ? (
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Compressing Base64...</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-100">
                  <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Upload Compressed Base64 Image (JPG/PNG/WEBP)</span>
                </div>
                <span className="text-[10px] text-stone-400">
                  Auto-compressed (~90–140 KB) for Firestore sync
                </span>
              </>
            )}
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={uploadingTarget !== null || savingTarget !== null}
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFilePick('global', picked);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {/* Direct URL Input */}
          <input
            type="url"
            value={draftConfig.globalBgUrl}
            onChange={(e) =>
              setDraftConfig((prev) => ({
                ...prev,
                globalBgUrl: e.target.value,
              }))
            }
            placeholder="Or paste direct image URL (e.g. https://i.ibb.co/...)"
            className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500/50"
          />

          {feedback?.target === 'global' && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] font-medium flex items-start gap-1.5 ${
                feedback.type === 'error'
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                  : feedback.type === 'info'
                  ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
                  : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingTarget !== null || uploadingTarget !== null}
              onClick={handleSaveGlobal}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingTarget === 'global' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Global Background</span>
            </button>
            <button
              type="button"
              disabled={
                savingTarget !== null ||
                (!draftConfig.globalBgUrl && !savedConfig.globalBgUrl)
              }
              onClick={handleResetGlobal}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Default Image</span>
            </button>
          </div>
        </div>

        {/* Column 2: Per-Modal Override */}
        <div className="rounded-2xl bg-stone-950/85 border border-violet-500/30 p-4 flex flex-col justify-between gap-3.5 shadow-xl">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-violet-400 shrink-0" />
                <h5 className="text-sm font-bold text-white">
                  Per-Modal Background Override
                </h5>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border bg-violet-500/15 text-violet-300 border-violet-500/30">
                {customOverrideCount} OVERRIDE{customOverrideCount === 1 ? '' : 'S'}
              </span>
            </div>

            <select
              value={selectedModalId}
              onChange={(e) =>
                setSelectedModalId(
                  e.target.value as Exclude<ModalThemeId, 'global'>
                )
              }
              aria-label="Select pop-up modal to customize"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-stone-900 border border-violet-500/35 text-xs sm:text-sm font-bold text-white outline-none focus:border-violet-400 cursor-pointer"
            >
              {MODAL_THEME_SLOTS.map((slot) => {
                const hasCustom = Boolean(savedConfig.modalOverrides?.[slot.id]);
                return (
                  <option key={slot.id} value={slot.id}>
                    [{slot.category}] {slot.label}
                    {hasCustom ? ' ★ Custom' : ''}
                  </option>
                );
              })}
            </select>
            <p className="text-[11px] text-stone-400">
              {selectedSlotMeta.description}
            </p>
          </div>

          {/* Per-Modal Frosted Preview */}
          <div className="relative h-36 rounded-xl overflow-hidden border border-white/15 bg-slate-950">
            <img
              src={overridePreviewUrl}
              alt={`${selectedSlotMeta.label} preview`}
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.src = DEFAULT_MODAL_BG_URL;
              }}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 backdrop-blur-md bg-slate-950/75 flex flex-col justify-between p-3">
              <span className="self-start px-2 py-0.5 rounded-md bg-stone-950/80 border border-white/15 text-[9.5px] font-mono font-bold text-violet-300">
                {currentOverrideVal.trim()
                  ? `Custom: ${selectedSlotMeta.label}`
                  : 'Inheriting Global / Default'}
              </span>
              <div className="text-xs font-extrabold text-white">
                {selectedSlotMeta.label}
              </div>
            </div>
          </div>

          {/* Base64 Compressed Uploader */}
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('override');
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragTarget(null);
              const f = e.dataTransfer?.files?.[0];
              if (f) handleFilePick('override', f);
            }}
            className={`min-h-[68px] rounded-xl border-2 border-dashed px-3 py-2 flex flex-col items-center justify-center text-center gap-1 cursor-pointer transition-all ${
              dragTarget === 'override'
                ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                : 'border-white/15 hover:border-violet-400/50 bg-stone-900/70 text-stone-300'
            }`}
          >
            {uploadingTarget === 'override' ? (
              <div className="flex items-center gap-2 text-xs font-bold text-violet-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Compressing Base64...</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-xs font-bold text-stone-100">
                  <Upload className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>
                    Upload Base64 for {selectedSlotMeta.label}
                  </span>
                </div>
                <span className="text-[10px] text-stone-400">
                  Drag &amp; drop or choose JPG/PNG/WEBP
                </span>
              </>
            )}
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={uploadingTarget !== null || savingTarget !== null}
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFilePick('override', picked);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {/* Direct URL Input for Selected Modal */}
          <input
            type="url"
            value={currentOverrideVal}
            onChange={(e) =>
              setDraftConfig((prev) => ({
                ...prev,
                modalOverrides: {
                  ...prev.modalOverrides,
                  [selectedModalId]: e.target.value,
                },
              }))
            }
            placeholder="Or paste ImgBB / direct image URL for this modal..."
            className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-violet-500/50"
          />

          {feedback?.target === 'override' && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] font-medium flex items-start gap-1.5 ${
                feedback.type === 'error'
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                  : feedback.type === 'info'
                  ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
                  : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingTarget !== null || uploadingTarget !== null}
              onClick={handleSaveOverride}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-stone-950 font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingTarget === 'override' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Save Modal Override</span>
            </button>
            <button
              type="button"
              disabled={
                savingTarget !== null ||
                (!currentOverrideVal &&
                  !savedConfig.modalOverrides?.[selectedModalId])
              }
              onClick={handleResetOverride}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Default Image</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
