import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Music,
  Pause,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_SPLASH_BG_URL,
  DEFAULT_SPLASH_CONFIG,
  MAX_SPLASH_DOC_BYTES,
  MAX_SPLASH_IMAGE_BYTES,
  SplashConfig,
  ambientAudio,
  checkAudioUrlReachability,
  compressSplashImageToBase64,
  estimateSplashConfigBytes,
  getCachedSplashConfig,
  resetSplashConfig,
  resolveSplashBgUrl,
  saveSplashConfig,
  subscribeSplashConfig,
} from '../services/splashService';
import { SplashScreen } from './SplashScreen';
import { CamLogo } from './CamLogo';
import { Language } from '../types';

interface AdminSplashAudioManagerProps {
  language?: Language;
  onActivityLog?: (msg: string) => void;
}

export const AdminSplashAudioManager: React.FC<AdminSplashAudioManagerProps> = ({
  language = 'en',
  onActivityLog,
}) => {
  const [savedConfig, setSavedConfig] = useState<SplashConfig>(() =>
    getCachedSplashConfig()
  );
  const [draftConfig, setDraftConfig] = useState<SplashConfig>(() =>
    getCachedSplashConfig()
  );

  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isCheckingAudio, setIsCheckingAudio] = useState(false);
  const [isTestingAudio, setIsTestingAudio] = useState(false);
  const [audioCheckResult, setAudioCheckResult] = useState<{
    ok: boolean;
    corsStatus: 'cors-ok' | 'opaque-playable' | 'error';
    message: string;
  } | null>(null);

  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Interactive Phone Mockup state
  const [previewKey, setPreviewKey] = useState(1);
  const [previewEntered, setPreviewEntered] = useState(false);
  const [isAudioPlayingLive, setIsAudioPlayingLive] = useState(() =>
    ambientAudio.isPlaying()
  );
  const savedConfigRef = React.useRef<SplashConfig>(savedConfig);
  useEffect(() => {
    savedConfigRef.current = savedConfig;
  }, [savedConfig]);

  useEffect(() => {
    const unsub = subscribeSplashConfig((cfg) => {
      const prevSaved = savedConfigRef.current;
      savedConfigRef.current = cfg;
      setSavedConfig(cfg);
      setDraftConfig((prev) => {
        const hasUnsaved =
          prev.bgImageUrl !== prevSaved.bgImageUrl ||
          prev.audioUrl !== prevSaved.audioUrl ||
          prev.audioEnabledByDefault !== prevSaved.audioEnabledByDefault;
        return hasUnsaved ? prev : cfg;
      });
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsubAudio = ambientAudio.subscribe((playing) => {
      setIsAudioPlayingLive(playing);
      if (!playing) {
        setIsTestingAudio(false);
      }
    });
    return () => {
      unsubAudio();
    };
  }, []);

  const showToast = (type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const payloadBytes = useMemo(
    () => estimateSplashConfigBytes(draftConfig),
    [draftConfig]
  );
  const payloadKb = Math.max(1, Math.round(payloadBytes / 1024));
  const maxDocKb = Math.round(MAX_SPLASH_DOC_BYTES / 1024);
  const payloadPct = Math.min(
    100,
    Math.round((payloadBytes / MAX_SPLASH_DOC_BYTES) * 100)
  );

  const previewBgUrl = resolveSplashBgUrl(draftConfig);
  const isDirty =
    draftConfig.bgImageUrl !== savedConfig.bgImageUrl ||
    draftConfig.audioUrl !== savedConfig.audioUrl ||
    draftConfig.audioEnabledByDefault !== savedConfig.audioEnabledByDefault;

  const handleImageUpload = async (file: File) => {
    const validMime = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
      file.type.toLowerCase()
    );
    const validExt = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validMime && !validExt) {
      showToast('error', 'Please select a valid JPG, PNG, or WEBP image file.');
      return;
    }

    setIsUploadingImage(true);
    try {
      const { dataUrl, byteSize } = await compressSplashImageToBase64(file);
      if (byteSize > MAX_SPLASH_IMAGE_BYTES + 20 * 1024) {
        showToast(
          'error',
          `Compressed image (${Math.round(byteSize / 1024)} KB) exceeds 400 KB limit. Try a smaller image or direct URL.`
        );
        return;
      }
      setDraftConfig((prev) => ({ ...prev, bgImageUrl: dataUrl }));
      setPreviewEntered(false);
      setPreviewKey((k) => k + 1);
      showToast(
        'info',
        `Image compressed (${Math.round(byteSize / 1024)} KB). Click Save Changes to publish.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to process selected image.'
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleTestAudio = async () => {
    if (isTestingAudio) {
      ambientAudio.stop();
      setIsTestingAudio(false);
      return;
    }

    setIsCheckingAudio(true);
    const check = await checkAudioUrlReachability(draftConfig.audioUrl);
    setAudioCheckResult(check);
    setIsCheckingAudio(false);

    if (!check.ok) {
      showToast('error', check.message);
      return;
    }

    const started = await ambientAudio.start(draftConfig.audioUrl);
    setIsTestingAudio(started);
    if (!started) {
      showToast('error', 'Browser blocked audio preview. Try clicking again.');
    }
  };

  const handleSaveChanges = async () => {
    setIsSaving(true);
    try {
      const res = await saveSplashConfig(draftConfig);
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      showToast(
        'success',
        res.syncedCloud
          ? 'Splash screen & ambient audio saved to Firestore (app_settings/splash_config).'
          : 'Splash config saved locally (offline cache).'
      );
      onActivityLog?.('Updated Splash Screen & Ambient Audio configuration');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to save splash screen settings. Check admin permissions.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setIsResetting(true);
    ambientAudio.stop();
    setIsTestingAudio(false);
    setAudioCheckResult(null);
    try {
      const res = await resetSplashConfig();
      setSavedConfig(res.config);
      setDraftConfig(res.config);
      setPreviewEntered(false);
      setPreviewKey((k) => k + 1);
      showToast(
        'success',
        res.syncedCloud
          ? 'Splash screen & audio reverted to factory defaults in Firestore.'
          : 'Splash screen & audio reverted to factory defaults locally.'
      );
      onActivityLog?.('Reset Splash Screen & Ambient Audio to defaults');
    } catch (err) {
      setDraftConfig({ ...DEFAULT_SPLASH_CONFIG });
      showToast(
        'error',
        err instanceof Error ? err.message : 'Could not sync reset to Firestore.'
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleReplayPreview = () => {
    ambientAudio.stop();
    setIsTestingAudio(false);
    setPreviewEntered(false);
    setPreviewKey((k) => k + 1);
  };

  return (
    <section className="p-5 sm:p-6 rounded-3xl bg-stone-900/95 border border-emerald-500/35 shadow-2xl space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h4 className="text-base font-bold text-stone-100">
                Splash Screen &amp; Ambient Audio
              </h4>
              <span className="text-[11px] font-mono text-emerald-300/90">
                app_settings/splash_config
              </span>
              {isDirty && (
                <span className="text-[11px] font-semibold text-amber-300">
                  · Unsaved preview active
                </span>
              )}
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              Customize the entry splash screen wallpaper, ambient highland sound loop, and default sound toggle synced live to visitors.
            </p>
          </div>
        </div>

        {/* Firestore Payload Size Meter */}
        <div className="px-3.5 py-2 rounded-2xl bg-stone-950/90 border border-white/10 space-y-1 min-w-[200px] shrink-0">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-stone-400">Document Size</span>
            <span
              className={`font-bold tabular-nums ${
                payloadPct > 85 ? 'text-rose-400' : 'text-emerald-300'
              }`}
            >
              {payloadKb} KB / {maxDocKb} KB
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full transition-all ${
                payloadPct > 85 ? 'bg-rose-500' : 'bg-emerald-400'
              }`}
              style={{ width: `${payloadPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace: Left Controls + Right Live Interactive Mobile Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-7 space-y-5">
          {/* 1. Splash Background Image */}
          <div className="rounded-2xl bg-stone-950/80 border border-white/10 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                <h5 className="text-sm font-bold text-white">
                  Splash Background Image
                </h5>
              </div>
              <span className="text-[11px] font-mono text-stone-400">
                {draftConfig.bgImageUrl.trim() ? 'Custom Asset' : 'Default Highland Mist'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* Thumbnail Preview */}
              <div className="sm:col-span-4">
                <div className="relative aspect-[9/12] max-h-40 w-full rounded-xl overflow-hidden border border-white/15 bg-stone-900">
                  <img
                    src={previewBgUrl}
                    alt="Splash background thumbnail"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = DEFAULT_SPLASH_BG_URL;
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-transparent to-transparent flex items-end p-2">
                    <span className="text-[10px] font-mono text-stone-200 truncate">
                      {draftConfig.bgImageUrl.startsWith('data:')
                        ? `Compressed (${payloadKb} KB)`
                        : draftConfig.bgImageUrl.trim()
                        ? 'External URL'
                        : 'Default Asset'}
                    </span>
                  </div>
                </div>
              </div>

              {/* URL Input & File Upload */}
              <div className="sm:col-span-8 space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-stone-300">
                    Direct Image URL (e.g., ImgBB, CDN)
                  </label>
                  <input
                    type="url"
                    value={draftConfig.bgImageUrl}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        bgImageUrl: e.target.value,
                      }))
                    }
                    placeholder="https://i.ibb.co/... (leave blank for default)"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 placeholder-stone-500 outline-none focus:border-emerald-500/60"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="min-h-[40px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-emerald-500/35 text-xs font-bold text-emerald-200 inline-flex items-center gap-2 cursor-pointer transition-colors">
                    {isUploadingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    ) : (
                      <Upload className="w-4 h-4 text-emerald-400" />
                    )}
                    <span>
                      {isUploadingImage ? 'Compressing...' : 'Upload Image File'}
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={isUploadingImage || isSaving}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageUpload(file);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>

                  {draftConfig.bgImageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig((prev) => ({ ...prev, bgImageUrl: '' }))
                      }
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-xs font-semibold text-stone-300 hover:text-white cursor-pointer"
                    >
                      Clear Image
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">
                  Uploaded photos are automatically canvas-compressed (JPEG/WebP, max ~400 KB) to fit cleanly inside Firestore.
                </p>
              </div>
            </div>
          </div>

          {/* 2. Ambient Audio Track & Default Toggle */}
          <div className="rounded-2xl bg-stone-950/80 border border-white/10 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="w-4 h-4 text-teal-400 shrink-0" />
                <h5 className="text-sm font-bold text-white">
                  Ambient Highland Audio Loop
                </h5>
              </div>
              <span className="text-[11px] font-mono text-stone-400">
                Volume fades 0 → 0.25 over 1.5s
              </span>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-300">
                Direct Audio URL (.mp3 / .ogg — e.g., Cloudinary, GitHub jsDelivr)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  value={draftConfig.audioUrl}
                  onChange={(e) => {
                    setDraftConfig((prev) => ({
                      ...prev,
                      audioUrl: e.target.value,
                    }));
                    setAudioCheckResult(null);
                  }}
                  placeholder="https://cdn.jsdelivr.net/.../highland-breeze.mp3 (blank = built-in soundscape)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 placeholder-stone-500 outline-none focus:border-teal-500/60"
                />
                <button
                  type="button"
                  onClick={handleTestAudio}
                  disabled={isCheckingAudio}
                  className={`min-h-[42px] px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    isTestingAudio
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                      : 'bg-teal-500/20 border-teal-400/50 text-teal-200 hover:bg-teal-500/30'
                  }`}
                >
                  {isCheckingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isTestingAudio ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  <span>
                    {isCheckingAudio
                      ? 'Checking CORS...'
                      : isTestingAudio
                      ? 'Pause Test'
                      : 'Test Play'}
                  </span>
                </button>
              </div>

              {audioCheckResult && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] flex items-center gap-2 ${
                    audioCheckResult.ok
                      ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-200'
                      : 'bg-rose-950/50 border-rose-500/35 text-rose-200'
                  }`}
                >
                  {audioCheckResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  )}
                  <span>{audioCheckResult.message}</span>
                </div>
              )}
            </div>

            {/* Default Audio State Switch */}
            <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/10">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold text-stone-100">
                  {draftConfig.audioEnabledByDefault ? (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-stone-400" />
                  )}
                  <span>Default Audio State on Splash Screen</span>
                </div>
                <p className="text-[11px] text-stone-400">
                  Controls whether &ldquo;Enable Ambient Highland Sounds&rdquo; starts enabled for first-time visitors.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draftConfig.audioEnabledByDefault}
                onClick={() =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    audioEnabledByDefault: !prev.audioEnabledByDefault,
                  }))
                }
                className={`min-h-[40px] px-3 rounded-xl border flex items-center gap-2.5 text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  draftConfig.audioEnabledByDefault
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-stone-900 border-white/15 text-stone-300'
                }`}
              >
                <span>{draftConfig.audioEnabledByDefault ? 'ON' : 'OFF'}</span>
                <span
                  className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${
                    draftConfig.audioEnabledByDefault
                      ? 'bg-emerald-500 justify-end'
                      : 'bg-stone-700 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow block" />
                </span>
              </button>
            </div>
          </div>

          {/* Feedback Toast */}
          {toast && (
            <div
              role="status"
              className={`p-3 rounded-2xl border text-xs font-semibold flex items-center gap-2.5 ${
                toast.type === 'error'
                  ? 'bg-rose-950/70 border-rose-500/50 text-rose-200'
                  : toast.type === 'info'
                  ? 'bg-cyan-950/70 border-cyan-500/50 text-cyan-200'
                  : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200'
              }`}
            >
              {toast.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {/* Save & Reset Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={isSaving || isUploadingImage || isResetting}
              className="min-h-[44px] flex-1 sm:flex-initial px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-stone-950 font-extrabold text-xs shadow-lg shadow-emerald-950/40 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-all whitespace-nowrap"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{isSaving ? 'Saving to Firestore...' : 'Save Changes'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={isResetting || isSaving}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isResetting ? (
                <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
              ) : (
                <RotateCcw className="w-4 h-4 text-amber-300" />
              )}
              <span>Reset to Default</span>
            </button>
          </div>
        </div>

        {/* Right Column: Live Interactive Mobile Preview Frame */}
        <div className="xl:col-span-5 flex flex-col items-center">
          <div className="w-full flex items-center justify-between max-w-[300px] mb-2.5">
            <span className="text-xs font-bold text-stone-200">
              Live Interactive Mobile Preview
            </span>
            <button
              type="button"
              onClick={handleReplayPreview}
              className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Replay Splash</span>
            </button>
          </div>

          {/* Phone Mockup Frame */}
          <div className="relative w-[300px] h-[600px] rounded-[2.5rem] border-4 border-slate-800 bg-stone-950 shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col">
            {/* Simulated Phone Dynamic Notch & Status Bar */}
            <div className="relative z-30 h-7 px-5 flex items-center justify-between bg-stone-950/80 backdrop-blur-sm text-[10px] font-mono text-stone-300 shrink-0">
              <span>9:41</span>
              <div className="w-16 h-3.5 rounded-full bg-slate-900 border border-white/10" />
              <span>5G</span>
            </div>

            {/* Mockup Screen Content */}
            <div className="relative flex-1 overflow-hidden">
              {/* Underlying Mini Dashboard Preview (Revealed after clicking Click to Enter) */}
              <div
                className={`absolute inset-0 bg-stone-950 text-stone-100 p-4 flex flex-col justify-between transition-all duration-500 ${
                  previewEntered ? 'opacity-100 translate-y-0' : 'opacity-40 translate-y-2'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <CamLogo size="sm" showTagline={false} />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => ambientAudio.toggle(draftConfig.audioUrl)}
                        className="w-8 h-8 rounded-full bg-stone-900 border border-white/15 flex items-center justify-center text-emerald-400 cursor-pointer"
                        title="Toggle preview ambient sound"
                      >
                        {isAudioPlayingLive ? (
                          <Volume2 className="w-3.5 h-3.5" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-stone-400" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-heading font-bold text-white">
                      Hi, Highland Explorer
                    </p>
                    <p className="text-[11px] text-stone-400">
                      Main dashboard unlocked after Click to Enter transition.
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-stone-900/90 border border-emerald-500/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
                        <CloudSun className="w-4 h-4" />
                        <span>Tanah Rata · 17°C</span>
                      </span>
                      <span className="text-[10px] font-mono text-stone-400">LIVE</span>
                    </div>
                    <p className="text-[11px] text-stone-300">
                      Cool highland mist · Smooth traffic on FT 59
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-2xl bg-stone-900/75 border border-white/10 space-y-1">
                      <MapPin className="w-4 h-4 text-emerald-400" />
                      <div className="text-xs font-bold text-white">Interactive Map</div>
                      <div className="text-[10px] text-stone-400">9 townships</div>
                    </div>
                    <div className="p-3 rounded-2xl bg-stone-900/75 border border-white/10 space-y-1">
                      <ShieldCheck className="w-4 h-4 text-teal-400" />
                      <div className="text-xs font-bold text-white">Trail Passport</div>
                      <div className="text-[10px] text-stone-400">Offline ready</div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleReplayPreview}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Replay Splash Screen</span>
                </button>
              </div>

              {/* Active SplashScreen Overlay inside Phone Mockup */}
              {!previewEntered && (
                <SplashScreen
                  key={previewKey}
                  language={language}
                  isPreviewMode={true}
                  previewConfig={draftConfig}
                  onFinish={() => {
                    setPreviewEntered(true);
                  }}
                />
              )}
            </div>

            {/* Home Indicator Bar */}
            <div className="relative z-30 h-5 bg-stone-950/90 flex items-center justify-center shrink-0">
              <div className="w-24 h-1 rounded-full bg-stone-700" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
