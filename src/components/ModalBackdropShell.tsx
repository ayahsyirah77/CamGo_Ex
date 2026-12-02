import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_MODAL_BG_URL,
  ModalThemeId,
} from '../services/modalThemesService';
import { useModalThemes } from '../hooks/useModalThemes';

export type ModalAnimationPhase = 'entering' | 'entered' | 'exiting';

interface ModalTransitionContextValue {
  phase: ModalAnimationPhase;
  isOpen: boolean;
}

const ModalTransitionContext = createContext<ModalTransitionContextValue | null>(null);

export const MODAL_EXIT_DURATION_MS = 200;
export const MODAL_ENTER_DURATION_MS = 300;

/**
 * Manages mount lifecycle with a 200ms exit transition BEFORE DOM unmount.
 * Also reports phase ('entering' | 'entered' | 'exiting').
 */
export function useModalPresence(
  isOpen: boolean,
  exitMs: number = MODAL_EXIT_DURATION_MS
): { mounted: boolean; phase: ModalAnimationPhase } {
  const [mounted, setMounted] = useState<boolean>(isOpen);
  const [phase, setPhase] = useState<ModalAnimationPhase>(isOpen ? 'entering' : 'exiting');

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      setPhase('entering');
      const settleTimer = window.setTimeout(() => {
        setPhase('entered');
      }, MODAL_ENTER_DURATION_MS);
      return () => window.clearTimeout(settleTimer);
    }

    if (!mounted) return;
    setPhase('exiting');
    const unmountTimer = window.setTimeout(() => {
      setMounted(false);
    }, exitMs);
    return () => window.clearTimeout(unmountTimer);
  }, [isOpen, mounted, exitMs]);

  return { mounted, phase };
}

/**
 * Resolves the active modal animation phase inside a modal component:
 * prefers parent AnimatedModalMount context when present, otherwise runs local presence.
 */
export function useResolvedModalAnimation(isOpen: boolean = true): {
  shouldRender: boolean;
  phase: ModalAnimationPhase;
  rootAnimClass: string;
  backdropAnimClass: string;
  surfaceAnimClass: string;
} {
  const ctx = useContext(ModalTransitionContext);
  const local = useModalPresence(ctx ? true : isOpen);

  const shouldRender = ctx ? true : local.mounted;
  const phase = ctx ? ctx.phase : local.phase;

  const isExiting = phase === 'exiting';
  const rootAnimClass = isExiting ? 'camgo-modal-root-exit' : 'camgo-modal-root-enter';
  const backdropAnimClass = isExiting
    ? 'camgo-modal-backdrop-exit'
    : 'camgo-modal-backdrop-enter';
  const surfaceAnimClass = isExiting
    ? 'camgo-modal-surface-exit'
    : 'camgo-modal-surface-enter';

  return {
    shouldRender,
    phase,
    rootAnimClass,
    backdropAnimClass,
    surfaceAnimClass,
  };
}

/**
 * Mounts modal children ONLY while open (or during the 200ms exit animation),
 * passing exit/enter phase via context without inserting a transformed wrapper DOM node
 * that would break `position: fixed` or React portals.
 */
export const AnimatedModalMount: React.FC<{
  isOpen: boolean;
  children: React.ReactNode;
}> = ({ isOpen, children }) => {
  const { mounted, phase } = useModalPresence(isOpen, MODAL_EXIT_DURATION_MS);
  if (!mounted) return null;
  return (
    <ModalTransitionContext.Provider value={{ phase, isOpen }}>
      {children}
    </ModalTransitionContext.Provider>
  );
};

interface FullPageModalBackdropProps {
  modalId?: ModalThemeId;
  className?: string;
}

/**
 * Standardized full-page pop-up backdrop image + dark frosted-glass gradient overlay
 * (`backdrop-blur-md bg-slate-950/75`) keeping all text and buttons high contrast.
 */
export const FullPageModalBackdrop: React.FC<FullPageModalBackdropProps> = ({
  modalId = 'global',
  className = '',
}) => {
  const { resolveBg } = useModalThemes();
  const resolvedUrl = resolveBg(modalId);
  const [imgSrc, setImgSrc] = useState<string>(resolvedUrl);

  useEffect(() => {
    setImgSrc(resolvedUrl);
  }, [resolvedUrl]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-0 z-0 overflow-hidden bg-slate-950 ${className}`}
    >
      <img
        src={imgSrc}
        alt=""
        loading="eager"
        referrerPolicy="no-referrer"
        onError={() => {
          if (imgSrc !== DEFAULT_MODAL_BG_URL) {
            setImgSrc(DEFAULT_MODAL_BG_URL);
          }
        }}
        className="w-full h-full object-cover object-center opacity-90 scale-[1.01]"
      />
      {/* Dark frosted-glass gradient overlay for crisp text readability */}
      <div className="absolute inset-0 backdrop-blur-md bg-slate-950/75" />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/65" />
    </div>
  );
};

interface AnimatedFullPageShellProps {
  isOpen?: boolean;
  modalId?: ModalThemeId;
  zIndexClass?: string;
  role?: string;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Drop-in full-page modal shell providing:
 * - Default/Firestore-synced scenic backdrop with frosted-glass `bg-slate-950/75 backdrop-blur-md`
 * - Smooth 300ms entrance (scale-95 + translateY(16px) -> crisp settle)
 * - Smooth 200ms exit (fade-out + slight downward slide before DOM unmount)
 */
export const AnimatedFullPageShell: React.FC<AnimatedFullPageShellProps> = ({
  isOpen = true,
  modalId = 'global',
  zIndexClass = 'z-[130]',
  role = 'dialog',
  ariaLabel,
  className = '',
  children,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);

  if (!shouldRender) return null;

  return (
    <div
      role={role}
      aria-modal="true"
      aria-label={ariaLabel}
      className={`fixed inset-0 ${zIndexClass} flex flex-col overflow-hidden text-stone-100 bg-slate-950 ${surfaceAnimClass} ${className}`}
    >
      <FullPageModalBackdrop modalId={modalId} />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
        {children}
      </div>
    </div>
  );
};
