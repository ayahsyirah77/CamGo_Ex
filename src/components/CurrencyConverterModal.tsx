/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { X, ArrowRightLeft } from 'lucide-react';
import { Language } from '../types';
import { CurrencyConverterWidget } from './CurrencyConverterWidget';
import { AnimatedFullPageShell } from './ModalBackdropShell';

interface CurrencyConverterModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

export const CurrencyConverterModal: React.FC<CurrencyConverterModalProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isOpen]);

  return (
    <AnimatedFullPageShell
      isOpen={isOpen}
      modalId="currency"
      zIndexClass="z-[120]"
      ariaLabel="Currency Converter"
    >
      {/* Sticky Full-Page Header Bar */}
      <header className="shrink-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[9.5px] sm:text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 block leading-tight">
              {language === 'bm' ? 'Utiliti Pelawat & Pertukaran' : 'Traveler Utility & Conversion'}
            </span>
            <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
              SGD → MYR Real-Time Currency Converter
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Scrollable Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 pb-20"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="max-w-3xl mx-auto space-y-4">
          <CurrencyConverterWidget language={language} />
        </div>
      </div>
    </AnimatedFullPageShell>
  );
};
