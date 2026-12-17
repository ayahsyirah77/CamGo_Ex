// MobileStickyFooter.tsx
import React, { useState, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Home,
  MessageSquare,
  ScanText,
  Flower2,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import { Language } from '../types';

interface MobileStickyFooterProps {
  onGoHome: () => void;
  onOpenDirectories?: () => void;
  onOpenChat: () => void;
  onOpenTranslator: () => void;
  onOpenFloraScanner?: () => void;
  onOpenClassifieds?: () => void;
  onOpenAi: () => void;
  onOpenSos: () => void;
  activeModal?: string | null;
  hasNewChat?: boolean;
  language?: Language;
}

export const MobileStickyFooter: React.FC<MobileStickyFooterProps> = ({
  onGoHome,
  onOpenChat,
  onOpenTranslator,
  onOpenFloraScanner,
  onOpenClassifieds: _onOpenClassifieds,
  onOpenAi,
  onOpenSos,
  activeModal,
  hasNewChat = true,
  language = 'en',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [sosActive, setSosActive] = useState(false);

  useEffect(() => {
    if (activeModal) {
      setSosActive(false);
    }
  }, [activeModal]);

  const activeKey = sosActive ? 'sos' : activeModal || 'home';
  const isBm = language === 'bm';

  return (
    <motion.nav
      aria-label="Mobile Bottom Navigation"
      initial={prefersReducedMotion ? false : { y: 64, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="fixed bottom-0 left-0 right-0 z-40 block sm:hidden h-16 bg-[#07120e]/95 backdrop-blur-xl border-t border-white/10 shadow-[0_-8px_30px_rgba(0,0,0,0.65)] px-1 pb-safe overflow-hidden"
    >
      <div className="grid grid-cols-6 items-center h-full max-w-lg mx-auto">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => {
            setSosActive(false);
            onGoHome();
          }}
          aria-label={isBm ? 'Utama' : 'Home'}
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'home' ? 'text-emerald-400' : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          {activeKey === 'home' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Home className="w-[17px] h-[17px] shrink-0" strokeWidth={activeKey === 'home' ? 2.3 : 1.8} />
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-bold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {isBm ? 'Utama' : 'Home'}
          </span>
        </button>

        {/* 2. Community Chat */}
        <button
          type="button"
          onClick={() => {
            setSosActive(false);
            onOpenChat();
          }}
          aria-label={isBm ? 'Sembang Komuniti' : 'Community Chat'}
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'chat' ? 'text-emerald-400' : 'text-stone-300 hover:text-white'
          }`}
        >
          {activeKey === 'chat' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <div className="relative shrink-0">
            <MessageSquare className="w-[17px] h-[17px]" strokeWidth={activeKey === 'chat' ? 2.3 : 1.8} />
            {hasNewChat && (
              <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-400 border border-stone-950 animate-pulse" />
            )}
          </div>
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-bold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            {isBm ? 'Sembang' : 'Chat'}
          </span>
        </button>

        {/* 3. Translator (Menu & Signboard Translator) */}
        <button
          type="button"
          onClick={() => {
            setSosActive(false);
            onOpenTranslator();
          }}
          aria-label="Menu and Signboard Translator"
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'translator' ? 'text-teal-400' : 'text-stone-300 hover:text-teal-300'
          }`}
        >
          {activeKey === 'translator' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-teal-400" />
          )}
          <ScanText className="w-[17px] h-[17px] shrink-0" strokeWidth={activeKey === 'translator' ? 2.3 : 1.8} />
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-bold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            Translator
          </span>
        </button>

        {/* 4. Flora Scanner (CamGo AI Flora Scanner) */}
        <button
          type="button"
          onClick={() => {
            setSosActive(false);
            if (onOpenFloraScanner) onOpenFloraScanner();
            else window.dispatchEvent(new CustomEvent('open-flora-scanner'));
          }}
          aria-label={isBm ? 'Pengimbas Flora AI' : 'CamGo AI Flora Scanner'}
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'flora' ? 'text-emerald-400' : 'text-stone-300 hover:text-emerald-300'
          }`}
        >
          {activeKey === 'flora' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-emerald-400" />
          )}
          <Flower2 className="w-[17px] h-[17px] shrink-0" strokeWidth={activeKey === 'flora' ? 2.3 : 1.8} />
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-bold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            Flora
          </span>
        </button>

        {/* 5. CamGo AI */}
        <button
          type="button"
          onClick={() => {
            setSosActive(false);
            onOpenAi();
          }}
          aria-label="CamGo AI"
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'ai' ? 'text-sky-400' : 'text-stone-400 hover:text-sky-300'
          }`}
        >
          {activeKey === 'ai' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-sky-400" />
          )}
          <Sparkles className="w-[17px] h-[17px] shrink-0" strokeWidth={activeKey === 'ai' ? 2.3 : 1.8} />
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-bold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            CamGo AI
          </span>
        </button>

        {/* 6. SOS */}
        <button
          type="button"
          onClick={() => {
            setSosActive(true);
            onOpenSos();
            setTimeout(() => setSosActive(false), 1800);
          }}
          aria-label="Emergency SOS"
          className={`relative min-w-0 flex flex-col items-center justify-center gap-0.5 h-full py-1 px-0.5 cursor-pointer select-none active:scale-95 transition-all ${
            activeKey === 'sos'
              ? 'text-rose-300 bg-rose-500/15'
              : 'text-rose-400 hover:text-rose-300'
          }`}
        >
          {activeKey === 'sos' && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full bg-rose-500" />
          )}
          <div className="relative shrink-0">
            <ShieldAlert className="w-[17px] h-[17px]" strokeWidth={2.2} />
            {activeKey !== 'sos' && (
              <span className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
            )}
          </div>
          <span className="no-mobile-clamp text-[9px] min-[375px]:text-[9.5px] font-extrabold leading-none tracking-tight whitespace-nowrap truncate max-w-full">
            SOS
          </span>
        </button>
      </div>
    </motion.nav>
  );
};
