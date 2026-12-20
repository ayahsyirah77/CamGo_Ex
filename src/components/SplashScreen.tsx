import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, ArrowRight, Loader2, Trees, MapPin, Mountain, Map, Zap, Radio } from 'lucide-react';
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
import splashGardenImg from '../assets/splash-garden.jpg';

/** Exact photorealistic highland garden & misty valley artwork attached by the user */
const EXACT_SPLASH_IMAGE_URL = splashGardenImg;

let hasPlayedSplashDropIn = false;

interface SplashScreenProps {
  language: Language;
  onStartExit?: () => void;
  onFinish?: () => void;
  /** Optional props used when rendered inside the Admin Live Mobile Preview Frame */
  previewConfig?: SplashConfig;
  isPreviewMode?: boolean;
}

/* Lightweight animated monarch butterfly overlay to bring the scene alive */
const MonarchButterfly: React.FC<{ className?: string; flapDurationMs?: number }> = ({
  className = 'w-10 h-8',
  flapDurationMs = 240,
}) => (
  <svg viewBox="0 0 96 76" className={className} fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="camgoMonarchWing" cx="50%" cy="40%" r="70%">
        <stop offset="0%" stopColor="#FDE047" />
        <stop offset="32%" stopColor="#FB923C" />
        <stop offset="78%" stopColor="#EA580C" />
        <stop offset="100%" stopColor="#9A3412" />
      </radialGradient>
    </defs>
    <g
      className="splash-butterfly-flutter"
      style={{
        transformBox: 'fill-box',
        transformOrigin: 'right center',
        animation: `butterflyFlutter ${(flapDurationMs / 1000).toFixed(2)}s ease-in-out infinite alternate`,
        WebkitAnimation: `butterflyFlutter ${(flapDurationMs / 1000).toFixed(2)}s ease-in-out infinite alternate`,
      }}
    >
      <path
        d="M46 37 C38 14, 15 4, 5 16 C1 23, 8 36, 20 40 C12 45, 11 59, 22 63 C31 66, 42 54, 46 41 Z"
        fill="url(#camgoMonarchWing)"
        stroke="#1C1917"
        strokeWidth="2.8"
      />
      <path d="M44 36 L14 19 M44 37 L10 30 M44 40 L21 49 M44 41 L25 58" stroke="#1C1917" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="18" r="1.4" fill="#FFFBEB" />
      <circle cx="14" cy="13" r="1.2" fill="#FFFBEB" />
      <circle cx="8" cy="25" r="1.2" fill="#FFFBEB" />
      <circle cx="17" cy="56" r="1.2" fill="#FFFBEB" />
      <circle cx="24" cy="60" r="1.2" fill="#FFFBEB" />
    </g>
    <g
      className="splash-butterfly-flutter"
      style={{
        transformBox: 'fill-box',
        transformOrigin: 'left center',
        animation: `butterflyFlutter ${(flapDurationMs / 1000).toFixed(2)}s ease-in-out infinite alternate`,
        WebkitAnimation: `butterflyFlutter ${(flapDurationMs / 1000).toFixed(2)}s ease-in-out infinite alternate`,
      }}
    >
      <path
        d="M50 37 C58 14, 81 4, 91 16 C95 23, 88 36, 76 40 C84 45, 85 59, 74 63 C65 66, 54 54, 50 41 Z"
        fill="url(#camgoMonarchWing)"
        stroke="#1C1917"
        strokeWidth="2.8"
      />
      <path d="M52 36 L82 19 M52 37 L86 30 M52 40 L75 49 M52 41 L71 58" stroke="#1C1917" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="87" cy="18" r="1.4" fill="#FFFBEB" />
      <circle cx="82" cy="13" r="1.2" fill="#FFFBEB" />
      <circle cx="88" cy="25" r="1.2" fill="#FFFBEB" />
      <circle cx="79" cy="56" r="1.2" fill="#FFFBEB" />
      <circle cx="72" cy="60" r="1.2" fill="#FFFBEB" />
    </g>
    <ellipse cx="48" cy="39" rx="2.6" ry="12" fill="#1C1917" />
    <circle cx="48" cy="25" r="2.2" fill="#1C1917" />
    <path d="M46.5 23 C43 17, 39 14, 37 13 M49.5 23 C53 17, 57 14, 59 13" stroke="#1C1917" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);

const GARDEN_SPARKLES = [
  { left: '24%', top: '69%', size: 3.5, delay: '0s', dur: '3.2s' },
  { left: '34%', top: '72%', size: 2.5, delay: '-1.1s', dur: '2.9s' },
  { left: '41%', top: '68%', size: 4, delay: '-2.2s', dur: '3.8s' },
  { left: '48%', top: '71%', size: 3, delay: '-0.7s', dur: '3.1s' },
  { left: '53%', top: '67%', size: 3, delay: '-1.8s', dur: '3.5s' },
  { left: '44%', top: '76%', size: 2.5, delay: '-2.7s', dur: '2.8s' },
  { left: '61%', top: '73%', size: 3, delay: '-1.4s', dur: '3.6s' },
  { left: '29%', top: '77%', size: 2.5, delay: '-0.4s', dur: '3.3s' },
] as const;

const AMBIENT_MOTES = [
  { left: '16%', bottom: '26%', size: 3.5, delay: '0s', dur: '8.2s', color: '#FEF08A' },
  { left: '31%', bottom: '22%', size: 3, delay: '-2.4s', dur: '9.0s', color: '#A7F3D0' },
  { left: '45%', bottom: '28%', size: 3.5, delay: '-4.2s', dur: '7.5s', color: '#FEF9C3' },
  { left: '58%', bottom: '24%', size: 3, delay: '-1.3s', dur: '8.8s', color: '#6EE7B7' },
  { left: '72%', bottom: '30%', size: 3.5, delay: '-3.6s', dur: '7.9s', color: '#FDE68A' },
  { left: '84%', bottom: '22%', size: 3, delay: '-5.1s', dur: '8.4s', color: '#A7F3D0' },
] as const;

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
  const activeHillsBgUrl = resolveSplashBgUrl(activeConfig);

  // Detect PC/desktop view (>= 640px); keep mobile preview frame in mobile mode
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (isPreviewMode || typeof window === 'undefined') return false;
    return window.matchMedia('(min-width: 640px)').matches;
  });

  useEffect(() => {
    if (isPreviewMode || typeof window === 'undefined') {
      setIsDesktop(false);
      return;
    }
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, [isPreviewMode]);

  const showMobileGarden = isPreviewMode || !isDesktop;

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

  // Keep preview sound default synced when admin toggles audioEnabledByDefault
  useEffect(() => {
    if (isPreviewMode && previewConfig && !hasUserToggledAudio) {
      setSoundEnabled(previewConfig.audioEnabledByDefault);
    }
  }, [isPreviewMode, previewConfig, hasUserToggledAudio]);

  // Preload exact botanical artwork quickly with safety fallback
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
    }, 700);
    img.onload = () => {
      window.clearTimeout(timer);
      if (active) setIsImageReady(true);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      if (active) setIsImageReady(true);
    };
    img.src = EXACT_SPLASH_IMAGE_URL;
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isPreviewMode]);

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
        isPreviewMode ? 'absolute inset-0' : 'fixed inset-0 z-[180] w-screen h-[100dvh]'
      } flex flex-col items-center justify-between bg-[#081510] text-stone-100 overflow-hidden transition-all duration-500 ease-out ${
        isExiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      data-testid={isPreviewMode ? 'splash-preview' : 'loading-screen'}
    >
      {/* 1. Living Misty Emerald Hills Backdrop (Full-Bleed on Mobile & Desktop) */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#172821] via-[#10241c] to-[#040907]" />
        <img
          src={activeHillsBgUrl}
          alt="Cameron Highlands misty tea hills"
          referrerPolicy="no-referrer"
          onError={(e) => {
            const fallbackHref = new URL(DEFAULT_SPLASH_BG_URL, window.location.href).href;
            if (e.currentTarget.src !== fallbackHref) {
              e.currentTarget.src = DEFAULT_SPLASH_BG_URL;
            }
          }}
          className={`w-full h-full object-cover object-center opacity-38 ${
            showMobileGarden ? 'photo-hills-drift' : 'splash-hills-pc-static'
          }`}
          style={
            showMobileGarden
              ? {
                  animation: 'photoHillsDrift 20s ease-in-out infinite',
                  WebkitAnimation: 'photoHillsDrift 20s ease-in-out infinite',
                  willChange: 'transform',
                }
              : undefined
          }
        />

        {/* Deep emerald atmospheric gradient matching the exact reference image */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#182721]/92 via-[#0f221a]/72 to-[#030806]/96" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_54%,rgba(22,163,74,0.16)_0%,transparent_60%)]" />

        {/* Soft Drifting Valley Mist Wisps (Mobile Only — Removed on PC View) */}
        {showMobileGarden && (
          <>
            <div
              aria-hidden="true"
              className="splash-mist-drift sm:hidden absolute top-[32%] -left-[16%] w-[132%] h-[24%] rounded-full bg-gradient-to-r from-transparent via-emerald-100/14 to-transparent blur-3xl"
              style={{
                animation: 'mistDrift 24s ease-in-out infinite',
                WebkitAnimation: 'mistDrift 24s ease-in-out infinite',
                willChange: 'transform, opacity',
              }}
            />
            <div
              aria-hidden="true"
              className="splash-mist-drift sm:hidden absolute top-[46%] -left-[16%] w-[132%] h-[22%] rounded-full bg-gradient-to-r from-transparent via-teal-100/12 to-transparent blur-3xl"
              style={{
                animation: 'mistDrift 29s ease-in-out -10s infinite reverse',
                WebkitAnimation: 'mistDrift 29s ease-in-out -10s infinite reverse',
                willChange: 'transform, opacity',
              }}
            />
          </>
        )}

        {/* Subtle Topographic Contour Lines (Top Right — Matching Reference Image) */}
        <svg
          viewBox="0 0 360 280"
          className="absolute -top-4 -right-6 w-72 sm:w-96 h-auto opacity-22"
          fill="none"
          aria-hidden="true"
        >
          {[36, 66, 96, 126, 156, 186, 216].map((r, i) => (
            <path
              key={i}
              d={`M ${320 - r * 1.45} 0 Q ${278 - r * 0.85} ${r * 0.72}, 360 ${r * 1.15}`}
              stroke="#6ee7b7"
              strokeWidth="0.95"
              strokeOpacity={0.34 - i * 0.03}
            />
          ))}
        </svg>
      </div>

      {/* 2. EXACT ATTACHED BOTANICAL IMAGE — Mobile Only (Removed on PC View) */}
      {showMobileGarden && (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[5] overflow-hidden flex items-end justify-center ${
          isPreviewMode ? '' : 'sm:hidden'
        }`}
      >
        {/* Side ambient extension blur on wide desktop viewports so the portrait art blends seamlessly edge-to-edge */}
        {!isPreviewMode && (
          <img
            src={EXACT_SPLASH_IMAGE_URL}
            alt=""
            className="hidden sm:block absolute inset-x-0 bottom-0 w-full h-[54%] object-cover object-bottom opacity-35 blur-2xl scale-110"
            style={{
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 28%, rgba(0,0,0,0.9) 82%, transparent 100%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 28%, rgba(0,0,0,0.9) 82%, transparent 100%)',
            }}
          />
        )}

        {/* Artboard locked to the exact 1536x2656 aspect ratio of the user's attached image */}
        <div
          className={`relative shrink-0 overflow-hidden ${
            isPreviewMode
              ? 'w-full h-full'
              : 'w-full sm:w-auto sm:h-[100dvh] sm:min-w-[min(100vw,560px)] aspect-[1536/2656] max-h-[100dvh]'
          }`}
          style={{
            WebkitMaskImage: isPreviewMode
              ? undefined
              : 'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)',
            maskImage: isPreviewMode
              ? undefined
              : 'linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)',
          }}
        >
          {/* LAYER 2A: Full Clean Photorealistic Garden (y = 60.5% to 89.8% — zero baked UI text!) */}
          <img
            src={EXACT_SPLASH_IMAGE_URL}
            alt="Cameron Highlands ferns, hydrangeas, corn, daisies and strawberries"
            className="absolute inset-0 w-full h-full object-cover object-bottom photo-garden-breath"
            style={{
              clipPath:
                'polygon(0% 60.4%, 100% 60.4%, 100% 94.3%, 76.2% 94.3%, 76.2% 89.9%, 23.8% 89.9%, 23.8% 94.3%, 0% 94.3%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, transparent 60.4%, black 64.5%, black 91.8%, transparent 94.8%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, transparent 60.4%, black 64.5%, black 91.8%, transparent 94.8%)',
              transformOrigin: 'bottom center',
              animation: 'photoGardenBreath 9.5s ease-in-out infinite',
              WebkitAnimation: 'photoGardenBreath 9.5s ease-in-out infinite',
              willChange: 'transform',
            }}
          />

          {/* LAYER 2B: Independent Swaying Left Ferns & Hydrangeas Cluster */}
          <img
            src={EXACT_SPLASH_IMAGE_URL}
            alt=""
            className="absolute inset-0 w-full h-full object-cover object-bottom splash-sway-left opacity-95"
            style={{
              clipPath: 'polygon(0% 62.5%, 48% 64.5%, 49% 89.8%, 0% 89.8%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 52% 29% at 22% 79%, black 52%, transparent 92%)',
              maskImage:
                'radial-gradient(ellipse 52% 29% at 22% 79%, black 52%, transparent 92%)',
              transformOrigin: '18% 92%',
              animation: 'swayLeft 6.2s cubic-bezier(0.37, 0, 0.63, 1) infinite',
              WebkitAnimation: 'swayLeft 6.2s cubic-bezier(0.37, 0, 0.63, 1) infinite',
              willChange: 'transform',
            }}
          />

          {/* LAYER 2C: Independent Swaying Right Tall Sweet-Corn Stalks & Tassels */}
          <img
            src={EXACT_SPLASH_IMAGE_URL}
            alt=""
            className="absolute inset-0 w-full h-full object-cover object-bottom splash-sway-right"
            style={{
              clipPath:
                'polygon(73.8% 54.4%, 100% 54.4%, 100% 94.2%, 76.5% 94.2%, 76.5% 89.8%, 55% 89.8%, 55% 60.8%, 73.8% 60.8%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, transparent 54.2%, black 57.5%, black 91.5%, transparent 94.5%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, transparent 54.2%, black 57.5%, black 91.5%, transparent 94.5%)',
              transformOrigin: '82% 92%',
              animation: 'swayRight 7.1s cubic-bezier(0.37, 0, 0.63, 1) infinite',
              WebkitAnimation: 'swayRight 7.1s cubic-bezier(0.37, 0, 0.63, 1) infinite',
              willChange: 'transform',
            }}
          />

          {/* LAYER 2D: Twinkling Garden Sparkles Over the Hydrangeas & Ferns */}
          {GARDEN_SPARKLES.map((sp, i) => (
            <span
              key={i}
              className="splash-sparkle-twinkle absolute rounded-full bg-amber-100"
              style={{
                left: sp.left,
                top: sp.top,
                width: `${sp.size}px`,
                height: `${sp.size}px`,
                animation: `sparkleTwinkle ${sp.dur} ease-in-out ${sp.delay} infinite`,
                WebkitAnimation: `sparkleTwinkle ${sp.dur} ease-in-out ${sp.delay} infinite`,
                willChange: 'transform, opacity',
                boxShadow: '0 0 8px 1px rgba(254, 240, 138, 0.85)',
              }}
            />
          ))}

          {/* Subtle dark vignette at very bottom so footer text is ultra-crisp */}
          <div className="absolute inset-x-0 bottom-0 h-[11.5%] bg-gradient-to-t from-[#030706] via-[#040a08]/92 to-transparent" />
        </div>
      </div>
      )}

      {/* 3. Soft Floating Morning Dew / Pollen Motes (Mobile Only — Removed on PC View) */}
      {showMobileGarden && (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[8] overflow-hidden ${
          isPreviewMode ? '' : 'sm:hidden'
        }`}
      >
        {AMBIENT_MOTES.map((mote, i) => (
          <span
            key={i}
            className="splash-mote absolute rounded-full blur-[0.5px]"
            style={{
              left: mote.left,
              bottom: mote.bottom,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              backgroundColor: mote.color,
              animation: `splashMoteFloat ${mote.dur} ease-in-out ${mote.delay} infinite`,
              WebkitAnimation: `splashMoteFloat ${mote.dur} ease-in-out ${mote.delay} infinite`,
              willChange: 'transform, opacity',
              boxShadow: `0 0 10px ${mote.color}`,
            }}
          />
        ))}
      </div>
      )}

      {/* 4. Subtle Live Fluttering Monarch Butterflies (Mobile Only — Removed on PC View) */}
      {showMobileGarden && (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[14] overflow-hidden ${
          isPreviewMode ? 'scale-[0.55]' : 'sm:hidden'
        }`}
      >
        <div
          className="absolute left-[44%] top-[62%] splash-butterfly-drift"
          style={{
            animation: 'butterflyDrift 11.5s cubic-bezier(0.37, 0, 0.63, 1) infinite',
            WebkitAnimation: 'butterflyDrift 11.5s cubic-bezier(0.37, 0, 0.63, 1) infinite',
            willChange: 'transform, opacity',
          }}
        >
          <MonarchButterfly
            className="w-10 h-8 sm:w-12 sm:h-9 drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]"
            flapDurationMs={350}
          />
        </div>
        <div
          className="absolute left-[36%] bottom-[26%] butterfly-flight-garden"
          style={{
            animation: 'butterflyFlightGarden 9.2s ease-in-out -2.8s infinite',
            WebkitAnimation: 'butterflyFlightGarden 9.2s ease-in-out -2.8s infinite',
            willChange: 'transform, opacity',
          }}
        >
          <MonarchButterfly
            className="w-8 h-6.5 sm:w-9 sm:h-7.5 drop-shadow-[0_5px_10px_rgba(0,0,0,0.6)]"
            flapDurationMs={290}
          />
        </div>
      </div>
      )}

      {/* 5. Crisp Real Interactive Center UI (Matched 1:1 to Attached Image Proportions) */}
      <div
        className={`relative z-20 flex flex-col items-center text-center w-full ${
          isPreviewMode ? 'mt-5 px-3 max-w-[265px]' : 'mt-[5.5vh] sm:mt-[7vh] px-5 max-w-[440px]'
        }`}
      >
        {/* CamGo Brand Logo + Cameron Highlands · Pahang Darul Makmur */}
        <div className={`relative bg-transparent border-none shadow-none p-0 ${isPreviewMode ? 'mb-2' : 'mb-3.5 sm:mb-4'}`}>
          <CamLogo
            size={isPreviewMode ? 'md' : 'xl'}
            variant="light"
            showTagline={true}
            animateDropIn={shouldAnimateLogo}
          />
        </div>

        {/* Frosted 3-Column Elevation / Location Metadata Card */}
        <div
          className={`w-full rounded-2xl bg-[#0d1f18]/68 backdrop-blur-xl border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.45)] grid grid-cols-3 items-center ${
            isPreviewMode ? 'px-2 py-1.5 mb-2 text-[9px]' : 'px-3 py-3 mb-4 sm:mb-5 text-[12px]'
          }`}
        >
          <div className="flex flex-col items-center justify-center text-center px-1 border-r border-white/12">
            <MapPin className={`${isPreviewMode ? 'w-3 h-3' : 'w-4 h-4'} text-stone-200 mb-1`} />
            <span className="font-semibold text-stone-100 leading-tight">Cameron</span>
            <span className="font-semibold text-stone-100 leading-tight">Highlands</span>
          </div>

          <div className="flex flex-col items-center justify-center text-center px-1 border-r border-white/12">
            <Mountain className={`${isPreviewMode ? 'w-3 h-3' : 'w-4 h-4'} text-emerald-300 mb-1`} />
            <span className="font-bold text-white tabular-nums leading-tight">1,440m –</span>
            <span className="font-bold text-white tabular-nums leading-tight">2,032m ASL</span>
            <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-400 mt-0.5">
              <Radio className="w-2.5 h-2.5 animate-pulse shrink-0" />
              <span>{isBm ? 'Sedia' : 'Live Sync Ready'}</span>
            </span>
          </div>

          <div className="flex flex-col items-center justify-center text-center px-1">
            <Map className={`${isPreviewMode ? 'w-3 h-3' : 'w-4 h-4'} text-stone-200 mb-1`} />
            <span className="font-semibold text-stone-100 leading-tight">Pahang Darul</span>
            <span className="font-semibold text-stone-100 leading-tight">Makmur</span>
          </div>
        </div>

        {/* Welcome Headline */}
        <h1
          className={`no-mobile-clamp font-heading font-extrabold text-white tracking-tight [text-wrap:balance] drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)] ${
            isPreviewMode ? 'text-base leading-tight mb-1' : 'text-[28px] sm:text-[34px] leading-[1.1] mb-2.5'
          }`}
        >
          <span className="block text-[0.76em] font-bold text-stone-100/95 mb-0.5">
            {isBm ? 'Selamat Datang ke' : 'Welcome to'}
          </span>
          <span className="block">
            {isBm ? 'Tanah Tinggi Cameron' : 'Cameron Highlands'}
          </span>
        </h1>

        <p
          className={`text-stone-200/92 max-w-[340px] leading-relaxed drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)] ${
            isPreviewMode ? 'text-[9.5px] mb-2' : 'text-[13.5px] sm:text-sm mb-4'
          }`}
        >
          {isBm
            ? 'Cuaca mikro masa nyata, amaran laluan, navigasi denai luar talian dan panduan tempatan.'
            : 'Real-time microclimates, road & hazard intelligence, offline trails, and verified highland guides.'}
        </p>

        {/* Live Update Status Pill + Tactile Click to Enter CTA */}
        {!showEnterReady ? (
          <div className="flex flex-col items-center gap-2 py-1">
            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0e2019]/85 border border-white/15 text-[11px] font-semibold text-emerald-300 backdrop-blur-md">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>
                {isBm ? 'Memuatkan maklumat tanah tinggi...' : 'Preparing highland telemetry...'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-3">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-[11px] font-medium text-stone-100 shadow-sm">
              <Zap className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>
                {isBm ? 'Kemaskini langsung disegerak · Sedia dilancarkan' : 'Live update synchronized · Ready to launch'}
              </span>
            </div>

            <div className={`relative group w-full ${isPreviewMode ? 'max-w-[165px]' : 'max-w-[230px] sm:max-w-[244px]'}`}>
              <div
                aria-hidden="true"
                className="splash-cta-glow absolute -inset-1 rounded-2xl bg-gradient-to-r from-emerald-400/55 via-teal-300/45 to-emerald-500/55 blur-lg pointer-events-none"
                style={{
                  animation: 'splashCtaGlow 3.2s ease-in-out infinite',
                  WebkitAnimation: 'splashCtaGlow 3.2s ease-in-out infinite',
                }}
              />
              <button
                type="button"
                onClick={handleEnterClick}
                data-testid={isPreviewMode ? 'preview-click-to-enter' : 'splash-click-to-enter'}
                className={`relative w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#22e59f] via-[#12cb89] to-[#0ca678] hover:from-[#36eea9] hover:to-[#13bd87] text-[#031d13] font-heading font-extrabold tracking-tight shadow-[0_10px_28px_rgba(16,185,129,0.45)] active:scale-[0.98] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07140f] whitespace-nowrap ${
                  isPreviewMode ? 'min-h-[34px] px-4 py-1.5 text-xs' : 'min-h-[50px] px-7 py-3 text-[16px]'
                }`}
              >
                <span>{isBm ? 'Klik untuk Masuk' : 'Click to Enter'}</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 6. Bottom Sound Toggle & Version Footer */}
      <div
        className={`relative z-20 mt-auto w-full flex flex-col items-center gap-2.5 ${
          isPreviewMode ? 'px-3.5 pb-2.5' : 'px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] max-w-md'
        }`}
      >
        <button
          type="button"
          role="switch"
          aria-checked={soundEnabled}
          onClick={handleToggleSound}
          data-testid={isPreviewMode ? 'preview-audio-toggle' : 'splash-audio-toggle'}
          className={`mx-auto inline-flex items-center justify-between gap-2.5 rounded-full border backdrop-blur-md transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            soundEnabled
              ? 'bg-black/62 border-emerald-400/60 text-white shadow-[0_6px_18px_rgba(0,0,0,0.48)]'
              : 'bg-black/52 border-white/22 text-white/95 hover:text-white hover:border-white/40 shadow-[0_4px_14px_rgba(0,0,0,0.4)]'
          } ${isPreviewMode ? 'px-2.5 py-1 text-[8px]' : 'min-h-[38px] px-4 py-1.5 text-[11.5px] font-semibold'}`}
        >
          <span className="inline-flex items-center gap-2 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-stone-300 shrink-0" />
            )}
            <span className="font-semibold tracking-tight text-white">
              {isBm ? 'Aktifkan Bunyi Alam' : 'Enable Ambient Highland Sounds'}
            </span>
          </span>

          <span
            className={`${
              isPreviewMode ? 'w-5 h-3' : 'w-8 h-4.5'
            } rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
              soundEnabled ? 'bg-emerald-500 justify-end' : 'bg-white/28 justify-start'
            }`}
          >
            <span
              className={`${
                isPreviewMode ? 'w-2 h-2' : 'w-3.5 h-3.5'
              } rounded-full bg-white shadow-sm flex items-center justify-center`}
            >
              {soundEnabled && <Trees className="w-2 h-2 text-emerald-600" />}
            </span>
          </span>
        </button>

        <p
          className={`${
            isPreviewMode ? 'text-[7.5px]' : 'text-[11px]'
          } text-stone-300/90 font-medium tracking-wide drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]`}
        >
          v2.8 · Live Telemetry Sync · camgo.my
        </p>
      </div>
    </div>
  );
};
