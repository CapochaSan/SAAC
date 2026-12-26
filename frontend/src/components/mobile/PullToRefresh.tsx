import { type ReactNode, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

export interface PullToRefreshProps {
  onRefresh: () => Promise<unknown> | void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

const MAX_PULL = 84;
const THRESHOLD = 60;
const DAMPING = 0.45;
const EDGE_GUARD_PX = 28;

function isAnyModalOpen(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
}

function isScrollableParentScrolled(target: EventTarget | null): boolean {
  if (typeof window === "undefined") return false;
  if (window.scrollY > 0) return true;
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable =
      (overflowY === "auto" || overflowY === "scroll") &&
      el.scrollHeight > el.clientHeight;
    if (isScrollable && el.scrollTop > 0) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function PullToRefresh({
  onRefresh,
  disabled = false,
  children,
  className = "",
}: PullToRefreshProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const stateRef = useRef({
    active: false,
    lockedVertical: false,
    startX: 0,
    startY: 0,
    pullDistance: 0,
    refreshing: false,
  });
  stateRef.current.refreshing = refreshing;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;

    const isMobileViewport = () =>
      window.matchMedia("(max-width: 767px)").matches;

    const onTouchStart = (e: TouchEvent) => {
      if (
        disabled ||
        stateRef.current.refreshing ||
        !isMobileViewport() ||
        isAnyModalOpen() ||
        e.touches.length !== 1
      ) {
        stateRef.current.active = false;
        return;
      }
      const touch = e.touches[0];
      if (touch.clientX >= window.innerWidth - EDGE_GUARD_PX) {
        stateRef.current.active = false;
        return;
      }
      if (isScrollableParentScrolled(e.target)) {
        stateRef.current.active = false;
        return;
      }
      stateRef.current.active = true;
      stateRef.current.lockedVertical = false;
      stateRef.current.startX = touch.clientX;
      stateRef.current.startY = touch.clientY;
      stateRef.current.pullDistance = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      const s = stateRef.current;
      if (!s.active || s.refreshing || disabled || e.touches.length !== 1) {
        return;
      }
      const touch = e.touches[0];
      const dx = touch.clientX - s.startX;
      const dy = touch.clientY - s.startY;

      if (!s.lockedVertical) {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          if (
            dy > 0 &&
            dy > Math.abs(dx) * 1.4 &&
            !isScrollableParentScrolled(e.target)
          ) {
            s.lockedVertical = true;
          } else {
            s.active = false;
            return;
          }
        } else {
          return;
        }
      }

      if (dy <= 0) {
        s.pullDistance = 0;
        setPullDistance(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      const nextDist = Math.min(MAX_PULL, dy * DAMPING);
      s.pullDistance = nextDist;
      setPullDistance(nextDist);
    };

    const finishTouch = () => {
      const s = stateRef.current;
      if (!s.active) return;
      s.active = false;
      const dist = s.pullDistance;
      s.lockedVertical = false;
      s.pullDistance = 0;

      if (dist >= THRESHOLD && !s.refreshing && !disabled) {
        setRefreshing(true);
        setPullDistance(THRESHOLD * 0.85);
        Promise.resolve(onRefresh())
          .catch(() => {})
          .finally(() => {
            window.setTimeout(() => {
              setRefreshing(false);
              setPullDistance(0);
            }, 220);
          });
      } else {
        setPullDistance(0);
      }
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", finishTouch, { passive: true });
    el.addEventListener("touchcancel", finishTouch, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", finishTouch);
      el.removeEventListener("touchcancel", finishTouch);
    };
  }, [disabled, onRefresh]);

  const showIndicator = pullDistance > 4 || refreshing;
  const rotationDeg = Math.round(pullDistance * 4);
  const ratio = Math.min(1, pullDistance / THRESHOLD);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        aria-hidden={!refreshing}
        style={{
          transform: `translate3d(-50%, ${showIndicator ? Math.max(0, pullDistance - 16) : -48}px, 0)`,
          opacity: showIndicator ? (refreshing ? 1 : ratio) : 0,
          transition:
            pullDistance > 0 && !refreshing
              ? "none"
              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease",
        }}
        className="pointer-events-none fixed left-1/2 top-[calc(52px+env(safe-area-inset-top,0px)+8px)] z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-pine-700 dark:text-pine-200 md:hidden"
      >
        <RefreshCw
          className={`h-4 w-4 ${refreshing && !prefersReducedMotion ? "animate-spin" : ""}`}
          strokeWidth={1.75}
          style={
            refreshing || prefersReducedMotion
              ? undefined
              : { transform: `rotate(${rotationDeg}deg)` }
          }
        />
      </div>
      {children}
    </div>
  );
}
