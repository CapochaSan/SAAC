import { useEffect, useRef, useState } from "react";

export interface UseEdgeSwipeDrawerOptions {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  disabled?: boolean;
  edgeWidth?: number;
  drawerWidth?: number;
}

export interface UseEdgeSwipeDrawerReturn {
  isDragging: boolean;
  /** 0 = completely closed, 1 = completely open */
  dragProgress: number;
}

function hasBlockingDialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

export function useEdgeSwipeDrawer({
  isOpen,
  onOpen,
  onClose,
  disabled = false,
  edgeWidth = 28,
  drawerWidth = 320,
}: UseEdgeSwipeDrawerOptions): UseEdgeSwipeDrawerReturn {
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState(isOpen ? 1 : 0);

  const isOpenRef = useRef(isOpen);
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);
  isOpenRef.current = isOpen;
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;
  disabledRef.current = disabled;

  const gestureRef = useRef({
    tracking: false,
    mode: "none" as "none" | "open" | "close",
    lockedHorizontal: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    lastTime: 0,
  });

  useEffect(() => {
    if (!isDragging) {
      setDragProgress(isOpen ? 1 : 0);
    }
  }, [isOpen, isDragging]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const isMobileViewport = () =>
      window.matchMedia("(max-width: 767px)").matches;

    const getEffectiveWidth = () =>
      Math.min(drawerWidth, Math.round(window.innerWidth * 0.85));

    const onTouchStart = (e: TouchEvent) => {
      if (disabledRef.current || !isMobileViewport() || e.touches.length !== 1) {
        gestureRef.current.tracking = false;
        return;
      }
      const touch = e.touches[0];
      const now = performance.now();

      if (!isOpenRef.current) {
        if (hasBlockingDialogOpen()) {
          gestureRef.current.tracking = false;
          return;
        }
        if (touch.clientX >= window.innerWidth - edgeWidth) {
          gestureRef.current = {
            tracking: true,
            mode: "open",
            lockedHorizontal: false,
            startX: touch.clientX,
            startY: touch.clientY,
            lastX: touch.clientX,
            startTime: now,
            lastTime: now,
          };
        } else {
          gestureRef.current.tracking = false;
        }
      } else {
        gestureRef.current = {
          tracking: true,
          mode: "close",
          lockedHorizontal: false,
          startX: touch.clientX,
          startY: touch.clientY,
          lastX: touch.clientX,
          startTime: now,
          lastTime: now,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g.tracking || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;
      g.lastX = touch.clientX;
      g.lastTime = performance.now();

      if (!g.lockedHorizontal) {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          const isOpening = g.mode === "open" && dx < 0;
          const isClosing = g.mode === "close" && dx > 0;
          if ((isOpening || isClosing) && Math.abs(dx) > Math.abs(dy) * 1.35) {
            g.lockedHorizontal = true;
            setIsDragging(true);
          } else {
            g.tracking = false;
            return;
          }
        } else {
          return;
        }
      }

      e.stopPropagation();
      if (e.cancelable) {
        e.preventDefault();
      }
      const effW = Math.max(180, getEffectiveWidth());
      if (g.mode === "open") {
        setDragProgress(Math.max(0, Math.min(1, Math.abs(dx) / effW)));
      } else {
        setDragProgress(Math.max(0, Math.min(1, 1 - Math.max(0, dx) / effW)));
      }
    };

    const finishGesture = () => {
      const g = gestureRef.current;
      if (!g.tracking) return;
      const wasLocked = g.lockedHorizontal;
      const mode = g.mode;
      const dx = g.lastX - g.startX;
      const dt = Math.max(1, g.lastTime - g.startTime);
      const velocity = Math.abs(dx) / dt;

      g.tracking = false;
      g.mode = "none";
      g.lockedHorizontal = false;

      if (!wasLocked) return;
      setIsDragging(false);

      if (mode === "open") {
        if (dx <= -64 || (dx < -24 && velocity >= 0.35)) {
          setDragProgress(1);
          onOpenRef.current();
        } else {
          setDragProgress(0);
        }
      } else if (mode === "close") {
        if (dx >= 56 || (dx > 20 && velocity >= 0.35)) {
          setDragProgress(0);
          onCloseRef.current();
        } else {
          setDragProgress(1);
        }
      }
    };

    window.addEventListener("touchstart", onTouchStart, {
      passive: true,
      capture: true,
    });
    window.addEventListener("touchmove", onTouchMove, {
      passive: false,
      capture: true,
    });
    window.addEventListener("touchend", finishGesture, {
      passive: true,
      capture: true,
    });
    window.addEventListener("touchcancel", finishGesture, {
      passive: true,
      capture: true,
    });

    return () => {
      window.removeEventListener("touchstart", onTouchStart, { capture: true });
      window.removeEventListener("touchmove", onTouchMove, { capture: true });
      window.removeEventListener("touchend", finishGesture, { capture: true });
      window.removeEventListener("touchcancel", finishGesture, { capture: true });
    };
  }, [edgeWidth, drawerWidth]);

  return { isDragging, dragProgress };
}
