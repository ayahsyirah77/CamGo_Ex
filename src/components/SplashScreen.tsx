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

let hasPlayedSplashDropIn = false;

interface SplashScreenProps {
  language: Language;
  onStartExit?: () => void;
  onFinish?: () => void;
  /** Optional props used when rendered inside the Admin Live Mobile Preview Frame */
  previewConfig?: SplashConfig;
  isPreviewMode?: boolean;
}

const BotanicalWhiteFlower: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 72 72" className={className} fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="camgoPetalShade" cx="50%" cy="62%" r="55%">
        <stop offset="0%" stopColor="#E2E8F0" />
        <stop offset="55%" stopColor="#F8FAFC" />
        <stop offset="100%" stopColor="#FFFFFF" />
      </radialGradient>
      <radialGradient id="camgoPollenGrad" cx="40%" cy="35%" r="65%">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="65%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#B45309" />
      </radialGradient>
    </defs>
    <g transform="translate(36 36)">
      {[0, 72, 144, 216, 288].map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <path
            d="M0 -4 C-8 -10, -13 -21, -7 -28 C-2 -31, 0 -29, 0 -26 C0 -29, 2 -31, 7 -28 C13 -21, 8 -10, 0 -4 Z"
            fill="url(#camgoPetalShade)"
            stroke="#CBD5E1"
            strokeWidth="0.9"
          />
          <path d="M0 -6 L0 -20" stroke="#CBD5E1" strokeOpacity="0.65" strokeWidth="0.7" strokeLinecap="round" />
        </g>
      ))}
      <circle cx="0" cy="0" r="8.2" fill="url(#camgoPollenGrad)" stroke="#92400E" strokeOpacity="0.4" strokeWidth="1" />
      {[
        [-3.5, -2.5], [0, -4.5], [3.5, -2.5], [4.2, 1.5], [1.5, 4.2], [-2.5, 3.8], [-4.4, 0.8], [0.5, -0.5],
      ].map(([dx, dy], i) => (
        <circle key={i} cx={dx} cy={dy} r="1.15" fill="#FEF9C3" fillOpacity="0.9" />
      ))}
    </g>
  </svg>
);

const BotanicalSerratedLeaf: React.FC<{ className?: string; flip?: boolean }> = ({
  className = 'w-20 h-20',
  flip = false,
}) => (
  <svg
    viewBox="0 0 100 100"
    className={className}
    style={flip ? { transform: 'scaleX(-1)' } : undefined}
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="camgoLeafDark" x1="15" y1="90" x2="85" y2="12" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#14532D" />
        <stop offset="55%" stopColor="#15803D" />
        <stop offset="100%" stopColor="#22C55E" />
      </linearGradient>
      <linearGradient id="camgoLeafLight" x1="18" y1="82" x2="78" y2="18" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#166534" />
        <stop offset="60%" stopColor="#22C55E" />
        <stop offset="100%" stopColor="#4ADE80" />
      </linearGradient>
    </defs>
    {/* Stem */}
    <path d="M22 96 Q30 75 44 56" stroke="#166534" strokeWidth="3.2" strokeLinecap="round" />
    {/* Left leaflet (serrated) */}
    <path
      d="M42 60 L26 62 L21 53 L15 51 L15 41 L11 36 L17 29 L19 22 L28 24 L35 28 L41 37 L44 50 Z"
      fill="url(#camgoLeafDark)"
      stroke="#052E16"
      strokeOpacity="0.45"
      strokeWidth="0.9"
    />
    {/* Right leaflet (serrated) */}
    <path
      d="M45 62 L61 69 L69 65 L77 65 L82 57 L88 53 L83 43 L84 36 L75 35 L68 35 L58 41 L49 52 Z"
      fill="url(#camgoLeafDark)"
      stroke="#052E16"
      strokeOpacity="0.45"
      strokeWidth="0.9"
    />
    {/* Center primary leaflet (serrated) */}
    <path
      d="M44 57 L34 45 L31 36 L34 27 L39 18 L47 9 L56 17 L61 25 L63 35 L59 45 L51 55 Z"
      fill="url(#camgoLeafLight)"
      stroke="#14532D"
      strokeOpacity="0.55"
      strokeWidth="1"
    />
    {/* Leaf veins */}
    <path d="M47 54 L47 13 M47 42 L37 33 M47 32 L38 24 M47 42 L57 34 M47 30 L57 23" stroke="#86EFAC" strokeOpacity="0.55" strokeWidth="1" strokeLinecap="round" />
    <path d="M41 55 L20 33 M33 46 L21 44 M29 38 L19 34" stroke="#86EFAC" strokeOpacity="0.45" strokeWidth="0.9" strokeLinecap="round" />
    <path d="M48 56 L77 45 M58 51 L67 57 M66 47 L75 40" stroke="#86EFAC" strokeOpacity="0.45" strokeWidth="0.9" strokeLinecap="round" />
  </svg>
);

const BotanicalStrawberry: React.FC<{ className?: string }> = ({ className = 'w-14 h-16' }) => (
  <svg viewBox="0 0 80 96" className={className} fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="camgoStrawberryBody" cx="35%" cy="32%" r="68%">
        <stop offset="0%" stopColor="#F87171" />
        <stop offset="32%" stopColor="#EF4444" />
        <stop offset="72%" stopColor="#DC2626" />
        <stop offset="100%" stopColor="#7F1D1D" />
      </radialGradient>
      <linearGradient id="camgoCalyxGrad" x1="20" y1="10" x2="60" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4ADE80" />
        <stop offset="55%" stopColor="#16A34A" />
        <stop offset="100%" stopColor="#14532D" />
      </linearGradient>
    </defs>
    {/* Short stem */}
    <path d="M40 4 C39 10, 40 15, 40 19" stroke="#15803D" strokeWidth="3.5" strokeLinecap="round" />
    {/* Plump berry body */}
    <path
      d="M14 31 C11 49, 25 83, 40 89 C55 83, 69 49, 66 31 C64 20, 52 17, 40 17 C28 17, 16 20, 14 31 Z"
      fill="url(#camgoStrawberryBody)"
      stroke="#7F1D1D"
      strokeOpacity="0.45"
      strokeWidth="1"
    />
    {/* Specular sheen */}
    <ellipse cx="28" cy="39" rx="5.5" ry="12" transform="rotate(-16 28 39)" fill="#FECACA" fillOpacity="0.32" />
    <ellipse cx="24" cy="31" rx="2.2" ry="4.5" transform="rotate(-18 24 31)" fill="#FFFFFF" fillOpacity="0.42" />
    {/* Seed pits + golden achenes */}
    {[
      [25, 31], [35, 29], [45, 29], [55, 32],
      [21, 41], [31, 40], [41, 39], [51, 41], [59, 41],
      [24, 52], [35, 51], [46, 51], [55, 52],
      [29, 63], [39, 62], [49, 63],
      [34, 73], [44, 73], [39, 81],
    ].map(([sx, sy], i) => (
      <g key={i}>
        <ellipse cx={sx} cy={sy + 0.6} rx="1.8" ry="2.5" fill="#991B1B" fillOpacity="0.6" />
        <ellipse cx={sx} cy={sy} rx="1.2" ry="1.8" fill="#FDE047" />
      </g>
    ))}
    {/* Layered leafy calyx crown */}
    <path
      d="M40 14 C31 14, 19 10, 11 19 C19 22, 27 22, 33 21 C25 25, 21 29, 21 33 C28 29, 34 26, 39 24 C39 29, 40 34, 41 35 C42 30, 44 26, 46 24 C50 27, 56 30, 62 32 C61 26, 56 23, 50 21 C57 22, 64 20, 69 17 C61 11, 50 13, 40 14 Z"
      fill="url(#camgoCalyxGrad)"
      stroke="#14532D"
      strokeWidth="0.8"
    />
  </svg>
);

const BotanicalCorn: React.FC<{ className?: string; flip?: boolean }> = ({
  className = 'w-24 h-36',
  flip = false,
}) => (
  <svg
    viewBox="0 0 120 170"
    className={className}
    style={flip ? { transform: 'scaleX(-1)' } : undefined}
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="camgoCobGold" x1="36" y1="22" x2="84" y2="128" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="45%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#CA8A04" />
      </linearGradient>
      <linearGradient id="camgoHuskDark" x1="18" y1="160" x2="60" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#14532D" />
        <stop offset="65%" stopColor="#16A34A" />
        <stop offset="100%" stopColor="#4ADE80" />
      </linearGradient>
      <linearGradient id="camgoHuskMid" x1="95" y1="160" x2="58" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#15803D" />
        <stop offset="70%" stopColor="#22C55E" />
        <stop offset="100%" stopColor="#86EFAC" />
      </linearGradient>
    </defs>
    {/* Delicate corn silk */}
    <path
      d="M55 18 C50 6, 57 2, 59 14 M59 19 C60 4, 67 6, 63 18 M62 20 C68 8, 74 12, 66 22 M52 21 C44 10, 41 15, 49 23"
      stroke="#FDE68A"
      strokeOpacity="0.85"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    {/* Golden Corn Cob */}
    <path
      d="M41 44 C41 25, 49 17, 60 17 C71 17, 79 25, 79 44 L76 126 C75 142, 45 142, 44 126 Z"
      fill="url(#camgoCobGold)"
      stroke="#A16207"
      strokeOpacity="0.45"
      strokeWidth="1"
    />
    {/* 3D Kernel Rows */}
    {[27, 36, 45, 54, 63, 72, 81, 90, 99, 108].map((y, rIdx) => (
      <g key={y}>
        {[46, 53, 60, 67, 74].map((x, cIdx) => {
          const offset = rIdx % 2 === 0 ? 0 : 0.6;
          return (
            <g key={`${x}-${y}`}>
              <rect
                x={x - 3 + offset}
                y={y}
                width="6"
                height="7.8"
                rx="2.6"
                fill={cIdx === 1 || cIdx === 2 ? '#FDE047' : '#EAB308'}
                stroke="#92400E"
                strokeOpacity="0.4"
                strokeWidth="0.7"
              />
              <circle cx={x - 0.8 + offset} cy={y + 2.3} r="1.1" fill="#FEF9C3" fillOpacity="0.7" />
            </g>
          );
        })}
      </g>
    ))}
    {/* Back Sweeping Leafy Husks */}
    <path d="M44 134 C24 114, 14 78, 12 36 C25 60, 35 88, 46 116 Z" fill="url(#camgoHuskDark)" />
    <path d="M76 134 C96 112, 107 74, 109 32 C95 56, 85 86, 74 116 Z" fill="url(#camgoHuskMid)" />
    {/* Foreground Wrapping Husks with Ribs */}
    <path d="M40 52 C24 78, 22 126, 48 160 L60 160 C46 126, 46 86, 43 48 Z" fill="#15803D" stroke="#052E16" strokeOpacity="0.45" strokeWidth="0.9" />
    <path d="M80 48 C97 78, 96 126, 72 160 L60 160 C74 126, 74 86, 77 48 Z" fill="#16A34A" stroke="#052E16" strokeOpacity="0.45" strokeWidth="0.9" />
    <path d="M35 86 C38 122, 49 148, 60 164 C71 148, 82 122, 85 86 C71 108, 49 108, 35 86 Z" fill="#22C55E" fillOpacity="0.92" />
    <path d="M47 148 Q38 112 36 74 M73 148 Q82 112 84 74" stroke="#86EFAC" strokeOpacity="0.4" strokeWidth="1" fill="none" />
  </svg>
);

const BotanicalFernCluster: React.FC<{ className?: string; flip?: boolean }> = ({
  className = 'w-40 h-44',
  flip = false,
}) => (
  <svg
    viewBox="0 0 160 180"
    className={className}
    style={flip ? { transform: 'scaleX(-1)' } : undefined}
    fill="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="camgoFernMain" x1="20" y1="170" x2="120" y2="20" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#14532D" />
        <stop offset="55%" stopColor="#16A34A" />
        <stop offset="100%" stopColor="#4ADE80" />
      </linearGradient>
    </defs>
    {/* Tall arching upper frond */}
    <path d="M24 174 Q42 92 104 14" stroke="#15803D" strokeWidth="2.6" strokeLinecap="round" />
    {[
      { x: 30, y: 148, len: 30, ang: -28 },
      { x: 36, y: 130, len: 31, ang: -26 },
      { x: 43, y: 112, len: 29, ang: -24 },
      { x: 51, y: 94, len: 26, ang: -22 },
      { x: 60, y: 77, len: 23, ang: -19 },
      { x: 70, y: 61, len: 19, ang: -16 },
      { x: 80, y: 46, len: 15, ang: -14 },
      { x: 90, y: 33, len: 11, ang: -12 },
    ].map((f, idx) => (
      <g key={`f1-${idx}`} transform={`translate(${f.x} ${f.y}) rotate(${f.ang})`}>
        <path
          d={`M0 0 Q-${f.len * 0.55} -6, -${f.len} 2 Q-${f.len * 0.5} 7, 0 2 Z`}
          fill="url(#camgoFernMain)"
          fillOpacity="0.92"
        />
        <path
          d={`M0 0 Q${f.len * 0.52} -7, ${f.len * 0.95} 1 Q${f.len * 0.48} 6, 0 2 Z`}
          fill="#22C55E"
          fillOpacity="0.88"
        />
      </g>
    ))}

    {/* Secondary wider outer frond */}
    <path d="M12 176 Q14 114 48 48" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" />
    {[
      { x: 14, y: 154, len: 24, ang: -14 },
      { x: 17, y: 134, len: 24, ang: -12 },
      { x: 22, y: 114, len: 22, ang: -10 },
      { x: 28, y: 95, len: 19, ang: -8 },
      { x: 35, y: 78, len: 15, ang: -6 },
      { x: 41, y: 63, len: 11, ang: -4 },
    ].map((f, idx) => (
      <g key={`f2-${idx}`} transform={`translate(${f.x} ${f.y}) rotate(${f.ang})`}>
        <path d={`M0 0 Q-${f.len * 0.5} -5, -${f.len} 2 Q-${f.len * 0.45} 6, 0 2 Z`} fill="#15803D" fillOpacity="0.9" />
        <path d={`M0 0 Q${f.len * 0.5} -6, ${f.len * 0.9} 1 Q${f.len * 0.45} 5, 0 2 Z`} fill="#22C55E" fillOpacity="0.78" />
      </g>
    ))}

    {/* Low inward fern sprig */}
    <path d="M36 176 Q72 132 132 104" stroke="#166534" strokeWidth="2" strokeLinecap="round" />
    {[
      { x: 54, y: 156, len: 20, ang: 24 },
      { x: 72, y: 140, len: 18, ang: 28 },
      { x: 90, y: 127, len: 15, ang: 32 },
      { x: 108, y: 117, len: 12, ang: 34 },
    ].map((f, idx) => (
      <g key={`f3-${idx}`} transform={`translate(${f.x} ${f.y}) rotate(${f.ang})`}>
        <path d={`M0 0 Q-${f.len * 0.5} -4, -${f.len} 2 Q-${f.len * 0.45} 5, 0 1 Z`} fill="#16A34A" fillOpacity="0.86" />
        <path d={`M0 0 Q${f.len * 0.5} -4, ${f.len * 0.9} 2 Q${f.len * 0.45} 5, 0 1 Z`} fill="#4ADE80" fillOpacity="0.78" />
      </g>
    ))}
  </svg>
);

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
      } flex flex-col items-center justify-between bg-[#07140f] text-stone-100 overflow-hidden transition-all duration-500 ease-out ${
        isExiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      data-testid={isPreviewMode ? 'splash-preview' : 'loading-screen'}
    >
      {/* Dynamic Scenic Background + Topographic Contour Accents */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b1f17] via-[#081611] to-[#050d0a]" />
        <img
          src={activeBgUrl}
          alt="Cameron Highlands scenic tea hills"
          referrerPolicy="no-referrer"
          onError={(e) => {
            if (e.currentTarget.src !== window.location.origin + DEFAULT_SPLASH_BG_URL) {
              e.currentTarget.src = DEFAULT_SPLASH_BG_URL;
            }
          }}
          className="w-full h-full object-cover object-center opacity-55 transition-opacity duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#071510]/85 via-[#091812]/55 to-[#050d0a]/95" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.16)_0%,transparent_66%)]" />

        {/* Subtle Topographic Contour Lines (Top Right) */}
        <svg
          viewBox="0 0 320 260"
          className="absolute -top-6 -right-8 w-64 sm:w-80 h-auto opacity-25"
          fill="none"
          aria-hidden="true"
        >
          {[32, 56, 80, 106, 134, 164].map((r, i) => (
            <path
              key={i}
              d={`M ${280 - r * 1.4} 0 Q ${250 - r * 0.8} ${r * 0.75}, 320 ${r * 1.2}`}
              stroke="#6ee7b7"
              strokeWidth="0.9"
              strokeOpacity={0.35 - i * 0.03}
            />
          ))}
        </svg>
      </div>

      {/* Animated Botanical Illustrations Along Bottom Edge Matching Image 1 (Rise Up + Continuous Gentle Sway) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 z-[5] overflow-hidden ${
          isPreviewMode ? 'h-56' : 'h-[40vh] min-h-[300px] sm:h-[42vh]'
        }`}
      >
        {/* LEFT CLUSTER: Tall ferns, golden corn tilted up-right, serrated strawberry foliage, 3 red strawberries & white blossoms */}
        <div
          className={`${
            isPreviewMode ? '-left-6 bottom-8 scale-[0.58]' : '-left-6 sm:left-2 bottom-10 sm:bottom-8'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '50ms' }}>
            <div className="botanical-sway-fern origin-bottom" style={{ animationDelay: '-0.8s' }}>
              <BotanicalFernCluster className="w-44 h-52 sm:w-52 sm:h-60 opacity-95 drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]" />
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? '-left-2 bottom-24 scale-[0.55]' : '-left-1 sm:left-6 bottom-40 sm:bottom-36'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '110ms' }}>
            <div className="botanical-sway-slow origin-bottom" style={{ animationDelay: '-2.2s' }}>
              <div className="rotate-[26deg] origin-bottom">
                <BotanicalCorn className="w-24 h-36 sm:w-28 sm:h-42 drop-shadow-[0_14px_22px_rgba(0,0,0,0.7)]" />
              </div>
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'left-3 bottom-10 scale-[0.58]' : 'left-2 sm:left-10 bottom-16 sm:bottom-14'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '160ms' }}>
            <div className="botanical-sway-left origin-bottom flex items-end" style={{ animationDelay: '-1.5s' }}>
              <BotanicalSerratedLeaf className="w-28 h-28 sm:w-32 sm:h-32 -rotate-12 -mr-10 drop-shadow-[0_8px_14px_rgba(0,0,0,0.55)]" />
              <BotanicalSerratedLeaf flip className="w-28 h-28 sm:w-32 sm:h-32 rotate-6 drop-shadow-[0_8px_14px_rgba(0,0,0,0.55)]" />
            </div>
          </div>
        </div>

        {/* Far-left small berry + upper small berry */}
        <div
          className={`${
            isPreviewMode ? 'left-1 bottom-14 scale-[0.55]' : '-left-1 sm:left-4 bottom-24 sm:bottom-22'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '210ms' }}>
            <div className="botanical-bob-gentle origin-bottom" style={{ animationDelay: '-0.6s' }}>
              <BotanicalStrawberry className="w-11 h-14 sm:w-13 sm:h-16 rotate-12 drop-shadow-[0_8px_14px_rgba(0,0,0,0.65)]" />
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'left-6 bottom-22 scale-[0.52]' : 'left-8 sm:left-16 bottom-36 sm:bottom-34'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '240ms' }}>
            <div className="botanical-bob-gentle origin-bottom" style={{ animationDelay: '-2.4s' }}>
              <BotanicalStrawberry className="w-10 h-12 sm:w-12 sm:h-14 rotate-[24deg] drop-shadow-[0_8px_14px_rgba(0,0,0,0.65)]" />
            </div>
          </div>
        </div>

        {/* Main plump foreground left strawberry + two white blossoms */}
        <div
          className={`${
            isPreviewMode ? 'left-8 bottom-10 scale-[0.58]' : 'left-9 sm:left-20 bottom-16 sm:bottom-14'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '270ms' }}>
            <div className="botanical-bob-gentle relative flex items-end origin-bottom" style={{ animationDelay: '-1.3s' }}>
              <BotanicalStrawberry className="w-14 h-17 sm:w-16 sm:h-20 -rotate-[10deg] drop-shadow-[0_12px_18px_rgba(0,0,0,0.7)]" />
              <div className="botanical-sway-right -ml-3 mb-2 origin-bottom" style={{ animationDelay: '-2.9s' }}>
                <BotanicalWhiteFlower className="w-8 h-8 sm:w-10 sm:h-10 drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]" />
              </div>
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'left-10 bottom-20 scale-[0.52]' : 'left-14 sm:left-28 bottom-32 sm:bottom-28'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '300ms' }}>
            <div className="botanical-sway-left origin-bottom" style={{ animationDelay: '-3.1s' }}>
              <BotanicalWhiteFlower className="w-7 h-7 sm:w-9 sm:h-9 drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]" />
            </div>
          </div>
        </div>

        {/* CENTER-BOTTOM CLUSTER: Lush dark fern foliage + peeking blossom & strawberry above sound toggle */}
        <div
          className={`${
            isPreviewMode ? 'left-1/2 -translate-x-1/2 bottom-8 scale-[0.58]' : 'left-1/2 -translate-x-1/2 bottom-14 sm:bottom-14'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom flex items-end justify-center gap-3" style={{ animationDelay: '220ms' }}>
            <div className="botanical-sway-left -mr-4 origin-bottom" style={{ animationDelay: '-1.9s' }}>
              <BotanicalSerratedLeaf className="w-20 h-20 sm:w-24 sm:h-24 -rotate-6 opacity-90" />
            </div>
            <div className="botanical-bob-gentle flex items-end gap-1.5 mb-1 origin-bottom" style={{ animationDelay: '-0.4s' }}>
              <BotanicalWhiteFlower className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow" />
              <BotanicalStrawberry className="w-9 h-11 sm:w-11 sm:h-13 -rotate-6 drop-shadow-[0_8px_14px_rgba(0,0,0,0.65)]" />
            </div>
            <div className="botanical-sway-fern -ml-4 origin-bottom" style={{ animationDelay: '-3.4s' }}>
              <BotanicalFernCluster flip className="w-28 h-28 sm:w-32 sm:h-32 opacity-90" />
            </div>
          </div>
        </div>

        {/* RIGHT CLUSTER: Mirrored tall ferns, prominent tilted corn cob with long husks, red strawberry, white blossom & serrated leaves */}
        <div
          className={`${
            isPreviewMode ? '-right-6 bottom-8 scale-[0.58]' : '-right-6 sm:right-2 bottom-10 sm:bottom-8'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '80ms' }}>
            <div className="botanical-sway-fern origin-bottom" style={{ animationDelay: '-2.6s' }}>
              <BotanicalFernCluster flip className="w-44 h-52 sm:w-52 sm:h-60 opacity-95 drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]" />
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'right-1 bottom-18 scale-[0.58]' : 'right-1 sm:right-10 bottom-24 sm:bottom-22'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '150ms' }}>
            <div className="botanical-sway-slow origin-bottom" style={{ animationDelay: '-4.0s' }}>
              <div className="-rotate-[22deg] origin-bottom">
                <BotanicalCorn flip className="w-24 h-36 sm:w-28 sm:h-44 drop-shadow-[0_14px_24px_rgba(0,0,0,0.72)]" />
              </div>
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'right-5 bottom-9 scale-[0.55]' : 'right-6 sm:right-16 bottom-12 sm:bottom-10'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '220ms' }}>
            <div className="botanical-sway-right origin-bottom flex items-end" style={{ animationDelay: '-1.1s' }}>
              <BotanicalSerratedLeaf className="w-24 h-24 sm:w-28 sm:h-28 -rotate-12 -mr-6" />
              <BotanicalSerratedLeaf flip className="w-24 h-24 sm:w-28 sm:h-28 rotate-12" />
            </div>
          </div>
        </div>

        <div
          className={`${
            isPreviewMode ? 'right-12 bottom-14 scale-[0.55]' : 'right-16 sm:right-28 bottom-20 sm:bottom-18'
          } absolute origin-bottom`}
        >
          <div className="botanical-rise-in origin-bottom" style={{ animationDelay: '270ms' }}>
            <div className="botanical-bob-gentle flex items-end gap-1 origin-bottom" style={{ animationDelay: '-3.3s' }}>
              <BotanicalWhiteFlower className="w-7 h-7 sm:w-8 sm:h-8 -mr-2 mb-3 drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]" />
              <BotanicalStrawberry className="w-11 h-14 sm:w-13 sm:h-16 rotate-12 drop-shadow-[0_10px_16px_rgba(0,0,0,0.7)]" />
            </div>
          </div>
        </div>

        {/* Soft bottom depth gradient fade behind footer controls */}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#040a08] via-[#040a08]/75 to-transparent" />
      </div>

      {/* Main Center Stage (Anchored further down between the botanical corn cobs) */}
      <div
        className={`relative z-10 flex flex-col items-center text-center w-full ${
          isPreviewMode ? 'mt-6 px-3.5 max-w-[260px]' : 'mt-12 sm:mt-20 px-5 max-w-md'
        }`}
      >
        {/* CamGo Brand Logo + Cameron Highlands · Pahang Darul Makmur */}
        <div className={`relative bg-transparent border-none shadow-none p-0 ${isPreviewMode ? 'mb-2' : 'mb-3 sm:mb-4'}`}>
          <CamLogo
            size={isPreviewMode ? 'md' : 'xl'}
            variant="light"
            showTagline={true}
            animateDropIn={shouldAnimateLogo}
          />
        </div>

        {/* Frosted 3-Column Elevation / Location Metadata Card */}
        <div
          className={`w-full rounded-2xl bg-[#0e2019]/70 backdrop-blur-xl border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.45)] grid grid-cols-3 items-center ${
            isPreviewMode ? 'px-2 py-1.5 mb-2 text-[9px]' : 'px-3 py-2 mb-3.5 sm:mb-4 text-[11px]'
          }`}
        >
          <div className="flex flex-col items-center justify-center text-center px-1 border-r border-white/10">
            <MapPin className={`${isPreviewMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-stone-300 mb-0.5`} />
            <span className="font-semibold text-stone-200 leading-tight">Cameron</span>
            <span className="font-semibold text-stone-200 leading-tight">Highlands</span>
          </div>

          <div className="flex flex-col items-center justify-center text-center px-1 border-r border-white/10">
            <Mountain className={`${isPreviewMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-emerald-300 mb-0.5`} />
            <span className="font-bold text-white tabular-nums leading-tight">1,440m –</span>
            <span className="font-bold text-white tabular-nums leading-tight">2,032m ASL</span>
            <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-400 mt-0.5">
              <Radio className="w-2.5 h-2.5 animate-pulse shrink-0" />
              <span>{isBm ? 'Sedia' : 'Live Sync Ready'}</span>
            </span>
          </div>

          <div className="flex flex-col items-center justify-center text-center px-1">
            <Map className={`${isPreviewMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-stone-300 mb-0.5`} />
            <span className="font-semibold text-stone-200 leading-tight">Pahang Darul</span>
            <span className="font-semibold text-stone-200 leading-tight">Makmur</span>
          </div>
        </div>

        {/* Welcome Headline */}
        <h1
          className={`no-mobile-clamp font-heading font-extrabold text-white tracking-tight [text-wrap:balance] ${
            isPreviewMode ? 'text-base leading-tight mb-1' : 'text-[24px] sm:text-[32px] leading-[1.1] mb-2'
          }`}
        >
          <span className="block text-[0.82em] font-bold text-stone-100">
            {isBm ? 'Selamat Datang ke' : 'Welcome to'}
          </span>
          <span className="block">
            {isBm ? 'Tanah Tinggi Cameron' : 'Cameron Highlands'}
          </span>
        </h1>

        <p
          className={`text-stone-300/95 max-w-sm leading-relaxed ${
            isPreviewMode ? 'text-[9.5px] mb-2' : 'text-xs sm:text-sm mb-4 sm:mb-5'
          }`}
        >
          {isBm
            ? 'Cuaca mikro masa nyata, amaran laluan, navigasi denai luar talian dan panduan tempatan.'
            : 'Real-time microclimates, road & hazard intelligence, offline trails, and verified highland guides.'}
        </p>

        {/* Live Update Status Pill + Tactile Click to Enter CTA */}
        {!showEnterReady ? (
          <div className="flex flex-col items-center gap-2 py-1">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0e2019]/85 border border-white/15 text-[11px] font-semibold text-emerald-300 backdrop-blur-md">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>
                {isBm ? 'Memuatkan maklumat tanah tinggi...' : 'Preparing highland telemetry...'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/8 backdrop-blur-md border border-white/12 text-[9.5px] font-medium text-stone-200">
              <Zap className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
              <span>
                {isBm ? 'Kemaskini langsung disegerak · Sedia dilancarkan' : 'Live update synchronized · Ready to launch'}
              </span>
            </div>

            <div className={`relative group w-full ${isPreviewMode ? 'max-w-[145px]' : 'max-w-[175px]'}`}>
              <div
                aria-hidden="true"
                className="absolute -inset-0.5 rounded-xl bg-gradient-to-r from-emerald-400/45 via-teal-400/40 to-emerald-500/45 blur-md opacity-75 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
              />
              <button
                type="button"
                onClick={handleEnterClick}
                data-testid={isPreviewMode ? 'preview-click-to-enter' : 'splash-click-to-enter'}
                className={`relative w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#18d190] via-[#12bd83] to-[#0f9d73] hover:from-[#2ae09f] hover:to-[#12b886] text-[#041f14] font-heading font-extrabold tracking-tight shadow-[0_6px_18px_rgba(16,185,129,0.35)] active:scale-[0.98] transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07140f] whitespace-nowrap ${
                  isPreviewMode ? 'min-h-[30px] px-3 py-1 text-[11px]' : 'min-h-[35px] px-4 py-1.5 text-xs'
                }`}
              >
                <span>{isBm ? 'Klik untuk Masuk' : 'Click to Enter'}</span>
                <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sound Toggle & Version Footer */}
      <div
        className={`relative z-10 mt-auto w-full flex flex-col items-center gap-1.5 ${
          isPreviewMode ? 'px-3.5 pb-2' : 'px-4 pb-3 sm:pb-4 max-w-md'
        }`}
      >
        <button
          type="button"
          role="switch"
          aria-checked={soundEnabled}
          onClick={handleToggleSound}
          data-testid={isPreviewMode ? 'preview-audio-toggle' : 'splash-audio-toggle'}
          className={`mx-auto flex items-center justify-between gap-1.5 rounded-full border backdrop-blur-md transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
            soundEnabled
              ? 'bg-black/45 border-emerald-400/50 text-white shadow-[0_3px_12px_rgba(0,0,0,0.35)]'
              : 'bg-black/35 border-white/20 text-white/95 hover:text-white hover:border-white/35'
          } ${isPreviewMode ? 'max-w-[145px] px-2.5 py-0.5 text-[7.5px]' : 'max-w-[172px] sm:max-w-[182px] min-h-[28px] px-2.5 py-1 text-[8.5px] font-semibold'}`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            {soundEnabled ? (
              <Volume2 className="w-3 h-3 text-emerald-300 shrink-0" />
            ) : (
              <VolumeX className="w-3 h-3 text-stone-300 shrink-0" />
            )}
            <span className="truncate font-semibold tracking-tight text-white">
              {isBm ? 'Aktifkan Bunyi Alam' : 'Enable Ambient Highland Sounds'}
            </span>
          </span>

          <span
            className={`${
              isPreviewMode ? 'w-4.5 h-2.5' : 'w-5.5 h-3.5'
            } rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
              soundEnabled ? 'bg-emerald-500 justify-end' : 'bg-white/25 justify-start'
            }`}
          >
            <span
              className={`${
                isPreviewMode ? 'w-1.5 h-1.5' : 'w-2.5 h-2.5'
              } rounded-full bg-white shadow-sm flex items-center justify-center`}
            >
              {soundEnabled && <Trees className="w-1.5 h-1.5 text-emerald-600" />}
            </span>
          </span>
        </button>

        <p className={`${isPreviewMode ? 'text-[7px]' : 'text-[8.5px]'} text-stone-300/80 font-medium tracking-wide drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]`}>
          v2.8 · Live Telemetry Sync · camgo.my
        </p>
      </div>
    </div>
  );
};
