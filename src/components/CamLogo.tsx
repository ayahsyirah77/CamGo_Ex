import React, { useEffect, useState } from 'react';

interface CamLogoProps {
  className?: string;
  variant?: 'dark' | 'light' | 'auto';
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  logoSrc?: string;
  animateDropIn?: boolean;
  onClick?: () => void;
}

export const CamLogo: React.FC<CamLogoProps> = ({
  className = '',
  variant = 'auto',
  showTagline = true,
  size = 'md',
  logoSrc,
  animateDropIn = false,
  onClick,
}) => {
  const [hasImgError, setHasImgError] = useState(false);

  useEffect(() => {
    setHasImgError(false);
  }, [logoSrc]);

  // Size presets matching the original faceted CamGo logo proportions
  const sizeClasses = {
    sm: 'h-6 sm:h-8',
    md: 'h-7 sm:h-11 md:h-12',
    lg: 'h-9 sm:h-14',
    xl: 'h-14 sm:h-20',
    hero: 'h-9 sm:h-12',
  };

  const wordmarkClasses = {
    sm: 'no-mobile-clamp text-lg sm:text-2xl',
    md: 'no-mobile-clamp text-xl sm:text-3xl',
    lg: 'no-mobile-clamp text-2xl sm:text-3xl',
    xl: 'no-mobile-clamp text-3xl sm:text-5xl',
    hero: 'no-mobile-clamp text-[24px] sm:text-3xl',
  };

  const isDark = variant === 'dark';

  return (
    <div
      onClick={onClick}
      className={`inline-flex flex-col items-center select-none cursor-pointer bg-transparent border-none shadow-none p-0 transition-transform duration-200 active:scale-95 shrink-0 ${animateDropIn ? 'camgo-logo-drop-in' : ''} ${className}`}
      title="CamGo - Cameron Highlands, Pahang Darul Makmur"
    >
      <div className={`flex items-center gap-2 sm:gap-3 whitespace-nowrap ${sizeClasses[size]}`}>
        {logoSrc && !hasImgError ? (
          <img
            src={logoSrc}
            alt="CamGo Emblem"
            onError={() => setHasImgError(true)}
            className="h-full w-auto aspect-square object-contain shrink-0"
          />
        ) : (
          /* Iconic Faceted Highland Mountains SVG Emblem */
          <svg
            viewBox="0 0 160 110"
            className="h-full w-auto shrink-0"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            {/* Left Peak - Forest Green background & faceted mountain */}
            <path d="M52 10 L84 75 L18 75 Z" fill="#1F5C25" />
            <path d="M52 10 L18 75 L38 75 Z" fill="#17451C" />
            <path d="M52 10 L84 75 L56 75 Z" fill="#2D8235" />

            {/* Center-Right Peak - Charcoal/Dark Slate */}
            <path d="M96 22 L132 88 L62 88 Z" fill="#262626" />
            <path d="M96 22 L62 88 L85 88 Z" fill="#1C1C1C" />
            <path d="M96 22 L132 88 L105 88 Z" fill="#3B3B3B" />

            {/* Far Left Green Ridge Facet */}
            <path d="M26 45 L5 88 L52 88 Z" fill="#246A2B" />
            <path d="M26 45 L5 88 L22 88 Z" fill="#15421A" />

            {/* Far Right Green Peak */}
            <path d="M102 38 L142 88 L82 88 Z" fill="#1F5C25" />
            <path d="M102 38 L142 88 L116 88 Z" fill="#2D8235" />

            {/* Crisp White Highland Ridge / Snowline Cutouts */}
            <path
              d="M18 70 L34 46 L46 62 L64 26 L80 58 L98 32 L116 68 L130 52 L142 78"
              stroke="#FFFFFF"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="miter"
              fill="none"
            />
            <polygon points="64,28 72,48 58,48" fill="#FFFFFF" opacity="0.95" />
            <polygon points="98,34 104,50 92,50" fill="#FFFFFF" opacity="0.95" />
          </svg>
        )}

        {/* CamGo Bold Wordmark */}
        <div className="flex items-baseline font-black tracking-tight leading-none whitespace-nowrap">
          <span
            className={`${wordmarkClasses[size]} font-heading font-extrabold transition-colors ${
              isDark ? 'text-stone-900' : 'text-white'
            }`}
          >
            Cam
          </span>
          <span
            className={`${wordmarkClasses[size]} font-heading font-extrabold text-emerald-400`}
          >
            Go
          </span>
        </div>
      </div>

      {showTagline && (
        <div className="flex items-center justify-center gap-1.5 leading-tight mt-1">
          <span
            className={`text-[8px] sm:text-[10px] md:text-[11px] font-bold tracking-[0.14em] uppercase whitespace-nowrap ${
              isDark ? 'text-stone-700' : 'text-stone-200'
            }`}
          >
            CAMERON HIGHLANDS
          </span>
          <span className={`text-[9px] ${isDark ? 'text-stone-400' : 'text-emerald-400'}`}>·</span>
          <span
            className={`text-[8px] sm:text-[10px] md:text-[11px] font-semibold tracking-[0.12em] uppercase whitespace-nowrap ${
              isDark ? 'text-stone-500' : 'text-emerald-300/90'
            }`}
          >
            PAHANG DARUL MAKMUR
          </span>
        </div>
      )}
    </div>
  );
};
