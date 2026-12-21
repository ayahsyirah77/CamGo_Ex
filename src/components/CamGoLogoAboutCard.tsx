import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Language } from '../types';
import { CamLogo } from './CamLogo';

interface CamGoLogoAboutCardProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

export const CamGoLogoAboutCard: React.FC<CamGoLogoAboutCardProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isBm = language === 'bm';

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Tentang CamGo' : 'About CamGo'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-stone-950/60 backdrop-blur-xl border border-white/20 shadow-[0_24px_64px_rgba(0,0,0,0.65)] p-6 sm:p-7 text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isBm ? 'Tutup' : 'Close'}
          className="absolute top-3.5 right-3.5 min-h-[38px] min-w-[38px] rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-stone-100 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex justify-center pt-2">
          <CamLogo size="lg" variant="light" showTagline={true} />
        </div>

        <p className="text-sm text-stone-100/95 leading-relaxed">
          {isBm
            ? 'Portal panduan langsung dan direktori pintar Cameron Highlands. Ramalan cuaca mikro, amaran trafik masa nyata, peta satelit interaktif, dan sembang komuniti.'
            : 'The official-grade live travel companion for Cameron Highlands. Live weather microclimates, real-time traffic choke point alerts, satellite navigator, and verified directories.'}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 text-[11px] font-mono">
            1,440m – 2,032m ASL
          </span>
          <span className="px-3 py-1 rounded-full bg-white/10 text-stone-200 border border-white/15 text-[11px] font-mono">
            camgo.my
          </span>
        </div>
      </div>
    </div>
  );
};
