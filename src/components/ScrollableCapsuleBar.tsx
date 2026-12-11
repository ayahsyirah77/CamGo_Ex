import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MoveHorizontal } from 'lucide-react';
import { Language } from '../types';

interface ScrollableCapsuleBarProps {
  children: React.ReactNode;
  language?: Language;
  className?: string;
  scrollerClassName?: string;
  fadeFromClass?: string;
  fadeViaClass?: string;
  hintLabelEn?: string;
  hintLabelBm?: string;
  showHintOnMount?: boolean;
  ariaLabel?: string;
}

export const ScrollableCapsuleBar: React.FC<ScrollableCapsuleBarProps> = ({
  children,
  language = 'en',
  className = '',
  scrollerClassName = '',
  fadeFromClass = 'from-stone-950',
  fadeViaClass = 'via-stone-950/75',
  hintLabelEn = 'Swipe left & right for more categories',
  hintLabelBm = 'Leret kiri & kanan untuk kategori lain',
  showHintOnMount = true,
  ariaLabel,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const hasInteractedRef = useRef(false);

  const updateScrollEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(maxScroll > 8 && el.scrollLeft < maxScroll - 6);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollEdges();
    const rafId = window.requestAnimationFrame(updateScrollEdges);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollEdges());
      ro.observe(el);
    }
    window.addEventListener('resize', updateScrollEdges);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateScrollEdges);
    };
  }, [children, updateScrollEdges]);

  useEffect(() => {
    if (!showHintOnMount || hasInteractedRef.current) return;
    const el = scrollRef.current;
    if (!el) return;

    const hasOverflow = el.scrollWidth - el.clientWidth > 12;
    if (!hasOverflow) return;

    setShowSwipeHint(true);
    const hideTimer = window.setTimeout(() => {
      setShowSwipeHint(false);
    }, 3600);

    return () => {
      window.clearTimeout(hideTimer);
    };
  }, [showHintOnMount, canScrollRight]);

  const dismissSwipeHint = useCallback(() => {
    hasInteractedRef.current = true;
    setShowSwipeHint(false);
  }, []);

  const handleScroll = useCallback(() => {
    updateScrollEdges();
    if ((scrollRef.current?.scrollLeft ?? 0) > 8) {
      dismissSwipeHint();
    }
  }, [dismissSwipeHint, updateScrollEdges]);

  const scrollByStep = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    dismissSwipeHint();
    const delta = Math.max(180, Math.round(el.clientWidth * 0.55));
    el.scrollBy({
      left: direction === 'right' ? delta : -delta,
      behavior: 'smooth',
    });
  };

  const isBm = language === 'bm';

  return (
    <div className={`relative ${className}`}>
      {showSwipeHint && (canScrollRight || canScrollLeft) && (
        <div
          className="sm:hidden flex items-center justify-end gap-1.5 mb-1.5 px-1 text-[11px] font-semibold text-cyan-300 transition-opacity duration-300 motion-reduce:transition-none"
          aria-live="polite"
        >
          <MoveHorizontal className="w-3.5 h-3.5 shrink-0 motion-safe:animate-pulse" />
          <span>{isBm ? hintLabelBm : hintLabelEn}</span>
        </div>
      )}

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onTouchStart={dismissSwipeHint}
          onPointerDown={dismissSwipeHint}
          aria-label={ariaLabel}
          className={`flex gap-2 overflow-x-auto snap-x snap-proximity touch-pan-x pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            canScrollRight ? 'pr-9' : ''
          } ${canScrollLeft ? 'pl-8' : ''} ${scrollerClassName}`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {children}
        </div>

        {/* Left edge fade gradient & chevron affordance */}
        {canScrollLeft && (
          <>
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r ${fadeFromClass} ${fadeViaClass} to-transparent z-10`}
            />
            <button
              type="button"
              onClick={() => scrollByStep('left')}
              aria-label={isBm ? 'Tatal kategori ke kiri' : 'Scroll categories left'}
              className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-stone-900/95 hover:bg-stone-800 border border-white/20 text-stone-100 shadow-lg flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Right edge fade gradient & chevron affordance */}
        {canScrollRight && (
          <>
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l ${fadeFromClass} ${fadeViaClass} to-transparent z-10`}
            />
            <button
              type="button"
              onClick={() => scrollByStep('right')}
              aria-label={isBm ? 'Tatal kategori ke kanan' : 'Scroll categories right'}
              className="absolute right-0.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-stone-900/95 hover:bg-stone-800 border border-cyan-400/45 text-cyan-300 shadow-lg flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
