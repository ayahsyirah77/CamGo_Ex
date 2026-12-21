import React, { useRef, useState, useCallback, useEffect } from 'react';

interface UseHorizontalSwipeOptions {
  enabled?: boolean;
  thresholdPx?: number;
  maxDragPx?: number;
  onSwipeLeft: () => void; // User swiped left -> next photo
  onSwipeRight: () => void; // User swiped right -> previous photo
}

interface HorizontalSwipeBindings {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
  onPointerCancel: (e: React.PointerEvent) => void;
  onClickCapture: (e: React.MouseEvent) => void;
}

export function useHorizontalSwipe({
  enabled = true,
  thresholdPx = 36,
  maxDragPx = 160,
  onSwipeLeft,
  onSwipeRight,
}: UseHorizontalSwipeOptions) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const enabledRef = useRef(enabled);
  const thresholdRef = useRef(thresholdPx);
  const maxDragRef = useRef(maxDragPx);
  const onSwipeLeftRef = useRef(onSwipeLeft);
  const onSwipeRightRef = useRef(onSwipeRight);

  enabledRef.current = enabled;
  thresholdRef.current = thresholdPx;
  maxDragRef.current = maxDragPx;
  onSwipeLeftRef.current = onSwipeLeft;
  onSwipeRightRef.current = onSwipeRight;

  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lockedAxisRef = useRef<'x' | 'y' | null>(null);
  const lastSwipeAtRef = useRef<number>(0);

  const resetGesture = useCallback(() => {
    startXRef.current = null;
    startYRef.current = null;
    activePointerIdRef.current = null;
    lockedAxisRef.current = null;
    setDragOffsetX(0);
    setIsDragging(false);
  }, []);

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('button, a, input, select, textarea, [role="button"]'));
  };

  // Native non-passive TouchEvent pipeline on the media element so horizontal swipes
  // can preventDefault() without mobile Safari/Chrome hijacking the drag into vertical scroll or touchcancel.
  useEffect(() => {
    if (!node) return;

    const handleNativeTouchStart = (e: TouchEvent) => {
      if (!enabledRef.current || e.touches.length !== 1 || isInteractiveTarget(e.target)) {
        resetGesture();
        return;
      }
      const touch = e.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      lockedAxisRef.current = null;
      setDragOffsetX(0);
      setIsDragging(true);
    };

    const handleNativeTouchMove = (e: TouchEvent) => {
      if (
        !enabledRef.current ||
        startXRef.current === null ||
        startYRef.current === null ||
        e.touches.length !== 1
      ) {
        return;
      }
      const touch = e.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (lockedAxisRef.current === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.35) {
          lockedAxisRef.current = 'y';
          setIsDragging(false);
          setDragOffsetX(0);
          return;
        }
        if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
          lockedAxisRef.current = 'x';
        } else {
          return;
        }
      }

      if (lockedAxisRef.current === 'x') {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        const cap = maxDragRef.current;
        setDragOffsetX(Math.max(-cap, Math.min(cap, dx)));
      }
    };

    const handleNativeTouchEnd = (e: TouchEvent) => {
      const startX = startXRef.current;
      const startY = startYRef.current;
      const axis = lockedAxisRef.current;
      const touch = e.changedTouches[0];

      if (!enabledRef.current || startX === null || startY === null || !touch) {
        resetGesture();
        return;
      }

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const shouldCommit =
        axis !== 'y' &&
        Math.abs(dx) > thresholdRef.current &&
        Math.abs(dx) > Math.abs(dy) * 1.1;

      resetGesture();

      if (shouldCommit) {
        e.stopPropagation();
        lastSwipeAtRef.current = Date.now();
        if (dx < 0) {
          onSwipeLeftRef.current();
        } else {
          onSwipeRightRef.current();
        }
      }
    };

    const handleNativeTouchCancel = () => {
      resetGesture();
    };

    node.addEventListener('touchstart', handleNativeTouchStart, { passive: true });
    node.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    node.addEventListener('touchend', handleNativeTouchEnd, { passive: true });
    node.addEventListener('touchcancel', handleNativeTouchCancel, { passive: true });

    return () => {
      node.removeEventListener('touchstart', handleNativeTouchStart);
      node.removeEventListener('touchmove', handleNativeTouchMove);
      node.removeEventListener('touchend', handleNativeTouchEnd);
      node.removeEventListener('touchcancel', handleNativeTouchCancel);
    };
  }, [node, resetGesture]);

  // Pointer fallback for mouse / pen / DevTools emulation drag
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (!enabledRef.current || e.button !== 0 || isInteractiveTarget(e.target)) return;
      e.stopPropagation();
      activePointerIdRef.current = e.pointerId;
      startXRef.current = e.clientX;
      startYRef.current = e.clientY;
      lockedAxisRef.current = null;
      setDragOffsetX(0);
      setIsDragging(true);
    },
    []
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (
      !enabledRef.current ||
      activePointerIdRef.current !== e.pointerId ||
      startXRef.current === null ||
      startYRef.current === null
    ) {
      return;
    }
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (lockedAxisRef.current === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockedAxisRef.current = Math.abs(dx) >= Math.abs(dy) * 0.85 ? 'x' : 'y';
    }

    if (lockedAxisRef.current === 'x') {
      const cap = maxDragRef.current;
      setDragOffsetX(Math.max(-cap, Math.min(cap, dx)));
    }
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (activePointerIdRef.current !== e.pointerId) return;
      const startX = startXRef.current;
      const startY = startYRef.current;
      const axis = lockedAxisRef.current;
      resetGesture();

      if (!enabledRef.current || startX === null || startY === null) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (
        axis !== 'y' &&
        Math.abs(dx) > thresholdRef.current &&
        Math.abs(dx) > Math.abs(dy) * 1.1
      ) {
        e.stopPropagation();
        lastSwipeAtRef.current = Date.now();
        if (dx < 0) onSwipeLeftRef.current();
        else onSwipeRightRef.current();
      }
    },
    [resetGesture]
  );

  const onPointerCancel = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (activePointerIdRef.current === e.pointerId) {
        resetGesture();
      }
    },
    [resetGesture]
  );

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (Date.now() - lastSwipeAtRef.current < 350) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, []);

  const setContainerRef = useCallback((el: HTMLElement | null) => {
    setNode(el);
  }, []);

  const swipeHandlers: HorizontalSwipeBindings = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onClickCapture,
  };

  const swipeTrackStyle: React.CSSProperties = {
    transform: `translate3d(${dragOffsetX}px, 0, 0)`,
    transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
    willChange: isDragging ? 'transform' : 'auto',
  };

  return {
    setContainerRef,
    swipeHandlers,
    swipeTrackStyle,
    dragOffsetX,
    isDragging,
  };
}
