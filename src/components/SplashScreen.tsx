import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, ArrowRight, Loader2, Trees } from 'lucide-react';
import { CamLogo } from './CamLogo';
import { Language } from '../types';
import {
  DEFAULT_SPLASH_BG_URL,
  SplashConfig,
  ambientAudio,
  getCachedSplashConfig,
  getUserAudioPreference,
  resolveSplashBgUrl,
  setUserAudioPreference,
  subscribeSplashConfig,
} from '../services/splashService';
import { audioService } from '../services/audioService';

let hasPlayedSplashDropIn = false;

interface SplashScreenProps {
  language: Language;
  onStartExit?: () => void;
  onFinish?: () => void;
  /** Optional props used when rendered inside the Admin Live Mobile Preview Frame */
  previewConfig?: SplashConfig;
  isPreviewMode?: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  language,
  onStartExit,
  onFinish,
  previewConfig,
  isPreviewMode = false,
}) => {
  const [liveConfig, setLiveConfig] = useState<SplashConfig>(() =>
    previewConfig ?? getCachedSplashConfig()
  );
  const [isInitialLoading, setIsInitialLoading] = useState(!isPreviewMode);
  const [isImageReady, setIsImageReady] = useState(isPreviewMode);
  const [isExiting, setIsExiting] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [hasUserToggledAudio, setHasUserToggledAudio] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const initialCfg = previewConfig ?? getCachedSplashConfig();
    return isPreviewMode
      ? initialCfg.audioEnabledByDefault
      : getUserAudioPreference(initialCfg.audioEnabledByDefault);
  });

  const [shouldAnimateLogo] = useState<boolean>(() => {
    if (isPreviewMode || hasPlayedSplashDropIn) return false;
    hasPlayedSplashDropIn = true;
    return true;
  });

  const activeConfig = previewConfig ?? liveConfig;
  const activeBgUrl = resolveSplashBgUrl(activeConfig);

  // Sync Firestore app_settings/splash_config when not in preview override mode
  useEffect(() => {
    if (isPreviewMode) {
      setIsInitialLoading(false);
      return;
    }

    let isMounted = true;
    const safetyTimer = window.setTimeout(() => {
      if (isMounted) setIsInitialLoading(false);
    }, 450);

    const unsub = subscribeSplashConfig(
      (cfg) => {
        if (!isMounted) return;
        setLiveConfig(cfg);
        if (!hasUserToggledAudio) {
          setSoundEnabled(getUserAudioPreference(cfg.audioEnabledByDefault));
        }
      },
      () => {
        if (isMounted) setIsInitialLoading(false);
      }
    );

    return () => {
      isMounted = false;
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, [isPreviewMode, hasUserToggledAudio]);

  // Keep preview sound default synced when admin toggles audioEnabledByDefault in the form
  useEffect(() => {
    if (isPreviewMode && previewConfig && !hasUserToggledAudio) {
      setSoundEnabled(previewConfig.audioEnabledByDefault);
    }
  }, [isPreviewMode, previewConfig, hasUserToggledAudio]);

  // Preload active background image quickly with fallback timeout
  useEffect(() => {
    if (isPreviewMode) {
      setIsImageReady(true);
      return;
    }
    let active = true;
    setIsImageReady(false);
    const img = new Image();
    const timer = window.setTimeout(() => {
      if (active) setIsImageReady(true);
    }, 600);
    img.onload = () => {
      window.clearTimeout(timer);
      if (active) setIsImageReady(true);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      if (active) setIsImageReady(true);
    };
    img.src = activeBgUrl;
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeBgUrl, isPreviewMode]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setHasUserToggledAudio(true);
    setSoundEnabled(next);
    if (!isPreviewMode) {
      setUserAudioPreference(next);
    }
  };

  const handleEnterClick = async () => {
    if (isExiting) return;

    // Unlock Web Audio API on explicit user click gesture
    await audioService.unlockAudio();

    if (soundEnabled) {
      await ambientAudio.start(activeConfig.audioUrl);
      if (!isPreviewMode) {
        setUserAudioPreference(true);
      }
    } else {
      ambientAudio.stop();
      if (!isPreviewMode) {
        setUserAudioPreference(false);
      }
    }

    setIsExiting(true);
    onStartExit?.();

    window.setTimeout(() => {
      setIsDismissed(true);
      onFinish?.();
    }, 500);
  };

  if (isDismissed) return null;

  const isBm = language === 'bm';
  const showEnterReady = isPreviewMode || (!isInitialLoading && isImageReady);

  return (
    <div
      className={`${
        isPreviewMode ? 'absolute inset-0' : 'fixed inset-0 z-[180]'
      } flex flex-col items-center justify-center bg-stone-950 text-stone-100 overflow-hidden transition-all duration-500 ease-out ${
        isExiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      data-testid={isPreviewMode ? 'splash-preview' : 'loading-screen'}
    >
      {/* Dynamic Scenic Background with Measured Contrast Scrim */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-b from-emerald-950 via-stone-950 to-stone-950" />
        <img
          src={activeBgUrl}
          alt="Cameron Highlands scenic misty hills"
          referrerPolicy="no-referrer"
          onError={(e) => {
            if (e.currentTarget.src !== window.location.origin + DEFAULT_SPLASH_BG_URL) {
              e.currentTarget.src = DEFAULT_SPLASH_BG_URL;
            }
          }}
          className="w-full h-full object-cover object-center transition-opacity duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-stone-950/75 via-stone-950/55 to-stone-950/90" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.14)_0%,transparent_68%)]" />
      </div>

      {/* Centered Entry Content */}
      <div
        className={`relative z-10 flex flex-col items-center text-center w-full ${
          isPreviewMode ? 'px-5 max-w-[260px]' : 'px-6 max-w-md'
        }`}
      >
        {/* CamGo Brand Logo (Frameless) */}
        <div
          className={`relative bg-transparent border-none shadow-none p-0 ${
            isPreviewMode ? 'mb-5' : 'mb-6'
          }`}
        >
          <CamLogo
            size={isPreviewMode ? 'md' : 'xl'}
            variant="light"
            showTagline={true}
            animateDropIn={shouldAnimateLogo}
          />
        </div>

        {/* Clean Unboxed Highland Metadata */}
        <div
          className={`flex items-center justify-center gap-2 text-stone-300/95 font-medium ${
            isPreviewMode ? 'text-[10px] mb-3' : 'text-xs mb-4'
          }`}
        >
          <span>Cameron Highlands</span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span className="tabular-nums">1,440m – 2,032m ASL</span>
          <span aria-hidden="true" className="text-emerald-400">
            ·
          </span>
          <span>Pahang Darul Makmur</span>
        </div>

        <h1
          className={`font-heading font-bold text-stone-50 tracking-tight [text-wrap:balance] ${
            isPreviewMode ? 'text-lg leading-snug mb-1.5' : 'text-2xl sm:text-3xl mb-2.5'
          }`}
        >
          {isBm
            ? 'Selamat Datang ke Tanah Tinggi Cameron'
            : 'Welcome to Cameron Highlands'}
        </h1>
        <p
          className={`text-stone-300 max-w-sm leading-relaxed ${
            isPreviewMode ? 'text-[11px] mb-5' : 'text-xs sm:text-sm mb-7'
          }`}
        >
          {isBm
            ? 'Cuaca mikro masa nyata, amaran laluan, navigasi denai dan panduan tempatan.'
            : 'Real-time microclimates, road & hazard intelligence, offline trails, and verified highland guides.'}
        </p>

        {/* Loading State or Tactile "Click to Enter" CTA */}
        {!showEnterReady ? (
          <div className="flex flex-col items-center gap-2.5 py-2">
            <div className="inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-stone-900/80 border border-white/15 text-xs font-semibold text-emerald-300 backdrop-blur-md">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              <span>
                {isBm ? 'Memuatkan maklumat tanah tinggi...' : 'Preparing highland telemetry...'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-4">
            {/* Tactile Emerald Highland Gradient Button */}
            <div className="relative group">
              <div
                aria-hidden="true"
                className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-emerald-500/45 via-teal-400/40 to-emerald-500/45 blur-md opacity-75 group-hover:opacity-100 animate-pulse transition-opacity duration-300 pointer-events-none"
              />
              <button
                type="button"
                onClick={handleEnterClick}
                data-testid={isPreviewMode ? 'preview-click-to-enter' : 'splash-click-to-enter'}
                className={`relative min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 hover:from-emerald-400 hover:via-teal-300 hover:to-emerald-400 text-stone-950 font-heading font-extrabold tracking-tight shadow-[0_10px_30px_rgba(16,185,129,0.4)] hover:shadow-[0_14px_38px_rgba(16,185,129,0.6)] active:scale-[0.98] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-stone-950 whitespace-nowrap ${
                  isPreviewMode ? 'px-6 py-2.5 text-sm' : 'px-8 py-3.5 text-base sm:text-lg'
                }`}
              >
                <span>{isBm ? 'Klik untuk Masuk' : 'Click to Enter'}</span>
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>

            {/* Ambient Highland Audio Toggle Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              onClick={handleToggleSound}
              data-testid={isPreviewMode ? 'preview-audio-toggle' : 'splash-audio-toggle'}
              className={`inline-flex items-center gap-2.5 rounded-xl border backdrop-blur-md transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                soundEnabled
                  ? 'bg-emerald-950/75 border-emerald-400/50 text-emerald-100'
                  : 'bg-stone-900/75 border-white/15 text-stone-300 hover:text-white hover:border-white/30'
              } ${isPreviewMode ? 'px-3 py-2 text-[11px]' : 'min-h-[44px] px-4 py-2 text-xs font-semibold'}`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <VolumeX className="w-4 h-4 text-stone-400 shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {isBm ? 'Bunyi Alam Tanah Tinggi' : 'Enable Ambient Highland Sounds'}
              </span>
              <span
                className={`ml-1 w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  soundEnabled ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm block" />
              </span>
            </button>

            {soundEnabled && (
              <p className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300/90 font-medium">
                <Trees className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {activeConfig.audioUrl?.trim()
                    ? isBm
                      ? 'Audio suasana hutan tanah tinggi sedia dimainkan'
                      : 'Custom highland ambience ready on entry'
                    : isBm
                    ? 'Bayu hutan & kicauan burung tanah tinggi sedia'
                    : 'Gentle highland forest breeze & birdsong loop'}
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
