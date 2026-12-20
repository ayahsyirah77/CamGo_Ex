// MobileStickyFooter.tsx
import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Award, Compass, FolderKanban, ScanLine, Sparkles } from 'lucide-react';
import { Language } from '../types';

export type MobileFooterTab = 'explore' | 'directory' | 'ar-scanner' | 'ai' | 'passport';

interface MobileStickyFooterProps {
  onGoHome: () => void;
  onOpenDirectories: () => void;
  onOpenArScanner: () => void;
  onOpenAi: () => void;
  onOpenPassport: () => void;
  activeModal?: string | null;
  language?: Language;
  isHidden?: boolean;
}

export const MobileStickyFooter: React.FC<MobileStickyFooterProps> = ({
  onGoHome,
  onOpenDirectories,
  onOpenArScanner,
  onOpenAi,
  onOpenPassport,
  activeModal,
  language = 'en',
  isHidden = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (isHidden || activeModal === 'ar-scanner') {
    return null;
  }

  const isBm = language === 'bm';
  const activeKey: MobileFooterTab =
    activeModal === 'directories' || activeModal === 'directory'
      ? 'directory'
      : activeModal === 'ai'
        ? 'ai'
        : activeModal === 'passport'
          ? 'passport'
          : activeModal === 'ar-scanner'
            ? 'ar-scanner'
            : 'explore';

  return (
    <motion.nav
      aria-label={isBm ? 'Navigasi Bawah Mudah Alih' : 'Mobile Bottom Navigation'}
      initial={prefersReducedMotion ? false : { y: 64, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="fixed bottom-0 left-0 right-0 z-40 block md:hidden bg-zinc-950/95 backdrop-blur-xl border-t border-white/10 shadow-[0_-8px_30px_rgba(0,0,0,0.65)] px-1 pt-1 pb-[env(safe-area-inset-bottom)] overflow-visible"
    >
      <div className="flex items-end justify-between h-16 max-w-lg mx-auto overflow-visible">
        {/* 1. Explore (/) */}
        <button
          type="button"
          onClick={onGoHome}
          aria-label={isBm ? 'Teroka' : 'Explore'}
          className={`relative min-w-0 flex-1 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'explore' ? 'text-emerald-300' : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          {activeKey === 'explore' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Compass className="w-[18px] h-[18px] shrink-0" strokeWidth={activeKey === 'explore' ? 2.3 : 1.8} />
          <span className="text-[10px] font-semibold leading-none tracking-tight truncate max-w-full">
            {isBm ? 'Teroka' : 'Explore'}
          </span>
        </button>

        {/* 2. Directory (/directory) */}
        <button
          type="button"
          onClick={onOpenDirectories}
          aria-label={isBm ? 'Direktori' : 'Directory'}
          className={`relative min-w-0 flex-1 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'directory' ? 'text-emerald-300' : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          {activeKey === 'directory' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <FolderKanban
            className="w-[18px] h-[18px] shrink-0"
            strokeWidth={activeKey === 'directory' ? 2.3 : 1.8}
          />
          <span className="text-[10px] font-semibold leading-none tracking-tight truncate max-w-full">
            {isBm ? 'Direktori' : 'Directory'}
          </span>
        </button>

        {/* 3. Centered Raised Floating AR Scan Button (/ar-scanner) */}
        <button
          type="button"
          onClick={onOpenArScanner}
          aria-label={isBm ? 'Imbas AR' : 'AR Scan'}
          className={`min-w-0 flex-1 flex flex-col items-center justify-end gap-1 pb-1.5 cursor-pointer select-none active:scale-95 transition-all overflow-visible ${
            activeKey === 'ar-scanner' ? 'text-emerald-300' : 'text-stone-200'
          }`}
        >
          <span
            className={`-mt-6 h-14 w-14 rounded-full border-4 border-zinc-950 flex items-center justify-center transition-all shrink-0 ${
              activeKey === 'ar-scanner'
                ? 'bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-400/40'
                : 'bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/30 hover:bg-emerald-400'
            }`}
          >
            <ScanLine className="w-6 h-6" strokeWidth={2.4} />
          </span>
          <span className="text-[10px] font-semibold leading-none tracking-tight truncate max-w-full">
            {isBm ? 'Imbas AR' : 'AR Scan'}
          </span>
        </button>

        {/* 4. CamGo AI (/ai) */}
        <button
          type="button"
          onClick={onOpenAi}
          aria-label="CamGo AI"
          className={`relative min-w-0 flex-1 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'ai' ? 'text-emerald-300' : 'text-stone-400 hover:text-emerald-200'
          }`}
        >
          {activeKey === 'ai' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Sparkles className="w-[18px] h-[18px] shrink-0" strokeWidth={activeKey === 'ai' ? 2.3 : 1.8} />
          <span className="text-[10px] font-semibold leading-none tracking-tight truncate max-w-full">
            CamGo AI
          </span>
        </button>

        {/* 5. Passport (/passport) */}
        <button
          type="button"
          onClick={onOpenPassport}
          aria-label={isBm ? 'Pasport' : 'Passport'}
          className={`relative min-w-0 flex-1 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'passport' ? 'text-emerald-300' : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          {activeKey === 'passport' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Award className="w-[18px] h-[18px] shrink-0" strokeWidth={activeKey === 'passport' ? 2.3 : 1.8} />
          <span className="text-[10px] font-semibold leading-none tracking-tight truncate max-w-full">
            {isBm ? 'Pasport' : 'Passport'}
          </span>
        </button>
      </div>
    </motion.nav>
  );
};
