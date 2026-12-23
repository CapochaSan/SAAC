import { useCallback, useRef, useState, type TouchEvent } from "react";

export interface UseSwipeTabsOptions<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onChange: (nextTab: T) => void;
  enabled?: boolean;
  thresholdPx?: number;
}

interface SwipeState {
  startX: number;
  startY: number;
  startTime: number;
  axis: "pending" | "horizontal" | "vertical";
}

function shouldIgnoreSwipeTarget(
  target: EventTarget | null,
  boundary: EventTarget | null
): boolean {
  let node = target as HTMLElement | null;
  const stopAt = boundary as HTMLElement | null;

  while (node && node !== stopAt) {
    if (node.dataset?.noSwipe === "true") {
      return true;
    }
    const tag = node.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }
    if (node.getAttribute?.("role") === "slider") {
      return true;
    }
    if (node.scrollWidth > node.clientWidth + 4) {
      const overflowX = window.getComputedStyle(node).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") {
        return true;
      }
    }
    node = node.parentElement;
  }

  return false;
}

export function useSwipeTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  enabled = true,
  thresholdPx = 56,
}: UseSwipeTabsOptions<T>) {
  const gestureRef = useRef<SwipeState | null>(null);
  const [lastDirection, setLastDirection] = useState<"left" | "right" | null>(
    null
  );

  const onTouchStart = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      if (!enabled || tabs.length < 2) return;
      if (typeof window === "undefined" || window.innerWidth >= 768) return;
      if (e.touches.length !== 1) {
        gestureRef.current = null;
        return;
      }
      if (shouldIgnoreSwipeTarget(e.target, e.currentTarget)) {
        gestureRef.current = null;
        return;
      }
      const touch = e.touches[0];
      gestureRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        axis: "pending",
      };
    },
    [enabled, tabs.length]
  );

  const onTouchMove = useCallback((e: TouchEvent<HTMLElement>) => {
    const state = gestureRef.current;
    if (!state || state.axis === "vertical") return;
    if (e.touches.length !== 1) {
      gestureRef.current = null;
      return;
    }

    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - state.startX);
    const dy = Math.abs(touch.clientY - state.startY);

    if (state.axis === "pending" && (dx >= 10 || dy >= 10)) {
      if (dy > dx * 1.15) {
        state.axis = "vertical";
      } else if (dx > dy * 1.35) {
        state.axis = "horizontal";
      } else {
        state.axis = "vertical";
      }
    }
  }, []);

  const onTouchEnd = useCallback(
    (e: TouchEvent<HTMLElement>) => {
      const state = gestureRef.current;
      gestureRef.current = null;
      if (!state || state.axis !== "horizontal") return;

      const touch = e.changedTouches[0];
      if (!touch) return;

      const deltaX = touch.clientX - state.startX;
      const absDx = Math.abs(deltaX);
      const elapsed = Date.now() - state.startTime;
      const isValidSwipe =
        absDx >= thresholdPx || (absDx >= 32 && elapsed < 220);

      if (!isValidSwipe) return;

      const currentIndex = tabs.indexOf(activeTab);
      if (currentIndex === -1) return;

      if (deltaX < 0 && currentIndex < tabs.length - 1) {
        setLastDirection("left");
        onChange(tabs[currentIndex + 1]);
      } else if (deltaX > 0 && currentIndex > 0) {
        setLastDirection("right");
        onChange(tabs[currentIndex - 1]);
      }
    },
    [activeTab, onChange, tabs, thresholdPx]
  );

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    lastDirection,
  };
}
