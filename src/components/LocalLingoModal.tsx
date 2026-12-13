import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, MessageSquareQuote, Search, X } from 'lucide-react';
import { Language } from '../types';
import {
  LOCAL_LINGO_CATEGORIES,
  LocalLingoCategory,
  LocalLingoTerm,
  subscribeLocalLingo,
} from '../services/localLingoService';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface LocalLingoModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

export const LocalLingoModal: React.FC<LocalLingoModalProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  const isBm = language === 'bm';
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [localLingoTerms, setLocalLingoTerms] = useState<LocalLingoTerm[]>([]);
  const [lingoSearch, setLingoSearch] = useState('');
  const [lingoCategory, setLingoCategory] = useState<'All' | LocalLingoCategory>('All');

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeLocalLingo(
      (terms) => {
        setLocalLingoTerms(terms);
      },
      { fallbackToStarterWhenEmpty: true }
    );
    return () => unsub();
  }, [isOpen]);

  const filteredLingoTerms = useMemo(() => {
    const q = lingoSearch.trim().toLowerCase();
    return localLingoTerms.filter((item) => {
      if (lingoCategory !== 'All' && item.category !== lingoCategory) return false;
      if (!q) return true;
      const hay =
        `${item.term} ${item.pronunciation} ${item.category} ${item.literalMeaning} ${item.actualMeaning} ${item.example}`.toLowerCase();
      return hay.includes(q);
    });
  }, [localLingoTerms, lingoSearch, lingoCategory]);

  if (!shouldRender) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[10050] bg-slate-950 flex flex-col overflow-hidden text-stone-100 ${surfaceAnimClass}`}
    >
      <FullPageModalBackdrop modalId="global" />
      {/* Full-Width Docked Header */}
      <header className="relative z-30 w-full shrink-0 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
        <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 shadow-md shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                  {isBm
                    ? 'Kamus Loghat & Slanga Cameron'
                    : 'Local Lingo & Slang'}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold border border-emerald-500/30 shrink-0">
                  {localLingoTerms.length} {isBm ? 'Istilah' : 'Terms'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-stone-400 mt-0.5 leading-snug whitespace-normal break-words">
                {isBm
                  ? 'Istilah kedai kopi, amaran jalan bukit & Manglish harian — disimpan luar talian.'
                  : 'Essential Kopitiam phrases, mountain road lingo & everyday Manglish — cached offline.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isBm ? 'Tutup Kamus Loghat' : 'Close Local Lingo'}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div
        className="relative z-10 flex-1 min-h-0 w-full overflow-y-auto overscroll-contain touch-pan-y"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 pb-20 space-y-4">

          {/* Search + Category Filter Bar */}
          <div className="rounded-3xl p-4 sm:p-5 border border-white/10 bg-stone-900/80 backdrop-blur-xl space-y-3 shadow-xl">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={lingoSearch}
                onChange={(e) => setLingoSearch(e.target.value)}
                placeholder={
                  isBm
                    ? 'Cari slanga, sebutan, maksud atau contoh...'
                    : 'Search lingo, pronunciation, meaning, or example...'
                }
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-stone-950/85 border border-white/10 focus:border-emerald-400 text-xs sm:text-sm text-white placeholder:text-stone-500 outline-none"
              />
              {lingoSearch && (
                <button
                  type="button"
                  onClick={() => setLingoSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['All', ...LOCAL_LINGO_CATEGORIES] as const).map((cat) => {
                const active = lingoCategory === cat;
                const count =
                  cat === 'All'
                    ? localLingoTerms.length
                    : localLingoTerms.filter((t) => t.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLingoCategory(cat)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-emerald-500 text-stone-950 border-emerald-400 shadow'
                        : 'bg-stone-950/80 border-white/10 text-stone-300 hover:border-emerald-500/40'
                    }`}
                  >
                    <span>{cat === 'All' && isBm ? 'Semua' : cat}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                        active
                          ? 'bg-stone-950/20 text-stone-950'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Terms Grid */}
          {filteredLingoTerms.length === 0 ? (
            <div className="p-10 text-center rounded-3xl border border-white/10 bg-stone-900/75">
              <BookOpen className="w-9 h-9 text-stone-500 mx-auto mb-2" />
              <p className="text-sm text-stone-400">
                {isBm
                  ? 'Tiada istilah yang sepadan dengan carian anda.'
                  : 'No lingo terms match your search or selected category.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredLingoTerms.map((item) => (
                <article
                  key={item.id}
                  className="rounded-3xl p-4 sm:p-5 border border-white/10 bg-stone-900/80 backdrop-blur-xl flex flex-col justify-between gap-3 shadow-lg"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white">
                          {item.term}
                        </h4>
                        {item.pronunciation && (
                          <span className="text-xs font-mono text-emerald-300">
                            /{item.pronunciation}/
                          </span>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-bold shrink-0 ${
                          item.category === 'Food & Kopitiam'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                            : item.category === 'Road & Directions'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        }`}
                      >
                        {item.category}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div>
                        <span className="font-bold text-stone-400">
                          {isBm ? 'Maksud Literal: ' : 'Literal: '}
                        </span>
                        <span className="text-stone-200">{item.literalMeaning}</span>
                      </div>
                      <div>
                        <span className="font-bold text-emerald-300">
                          {isBm ? 'Maksud Sebenar: ' : 'What Locals Mean: '}
                        </span>
                        <span className="text-stone-100 leading-relaxed">
                          {item.actualMeaning}
                        </span>
                      </div>
                    </div>

                    {item.example && (
                      <div className="p-3 rounded-2xl border border-white/10 bg-stone-950/80 text-xs text-stone-200 flex items-start gap-2">
                        <MessageSquareQuote className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span className="italic">&ldquo;{item.example}&rdquo;</span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
