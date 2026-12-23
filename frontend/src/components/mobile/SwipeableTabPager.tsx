import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export interface SwipeTabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon?: ReactNode;
  count?: number;
  tone?: "pine" | "terracotta";
  render: () => ReactNode;
}

export interface SwipeableTabPagerProps<T extends string = string> {
  tabs: ReadonlyArray<SwipeTabItem<T>>;
  activeTabId: T;
  onTabChange: (tabId: T) => void;
  /** Optional sticky header above the tab bar */
  headerSlot?: ReactNode;
  ariaLabel?: string;
  /** Disable shell viewport-lock when embedded inside another scroll container */
  disableViewportLock?: boolean;
  /** Hide the default tabBar on desktop (>= 768px) when desktop renders its own custom tab controls */
  hideTabBarOnDesktop?: boolean;
  className?: string;
}

export function SwipeableTabPager<T extends string = string>({
  tabs,
  activeTabId,
  onTabChange,
  headerSlot,
  ariaLabel = "Secciones",
  disableViewportLock = false,
  hideTabBarOnDesktop = false,
  className,
}: SwipeableTabPagerProps<T>) {
  const pushMobilePagerMode = useAppStore((s) => s.pushMobilePagerMode);
  const popMobilePagerMode = useAppStore((s) => s.popMobilePagerMode);

  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 768px)").matches
      : false
  );
  const [hasMounted, setHasMounted] = useState(false);

  const tabListRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const programmaticTimerRef = useRef<number | null>(null);
  const programmaticRef = useRef(false);

  const activeTabIdRef = useRef(activeTabId);
  const onTabChangeRef = useRef(onTabChange);
  const tabsRef = useRef(tabs);

  activeTabIdRef.current = activeTabId;
  onTabChangeRef.current = onTabChange;
  tabsRef.current = tabs;

  const activeIdx = useMemo(() => {
    const idx = tabs.findIndex((t) => t.id === activeTabId);
    return idx >= 0 ? idx : 0;
  }, [tabs, activeTabId]);

  const [visitedIds, setVisitedIds] = useState<Set<string>>(
    () => new Set(activeTabId ? [activeTabId] : [])
  );

  useEffect(() => {
    const current = tabs[activeIdx];
    if (!current) return;
    setVisitedIds((prev) => {
      if (prev.has(current.id)) return prev;
      const next = new Set(prev);
      next.add(current.id);
      return next;
    });
  }, [activeIdx, tabs]);

  useEffect(() => {
    setHasMounted(true);
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Register viewport-lock in AppShell when active on mobile
  useEffect(() => {
    if (disableViewportLock || !hasMounted || isDesktop) {
      return;
    }
    pushMobilePagerMode();
    return () => {
      popMobilePagerMode();
    };
  }, [
    disableViewportLock,
    hasMounted,
    isDesktop,
    pushMobilePagerMode,
    popMobilePagerMode,
  ]);

  const updateIndicatorByProgress = useCallback((progress: number) => {
    const indicator = indicatorRef.current;
    const list = tabsRef.current;
    if (!indicator || list.length === 0) return;

    const clamped = Math.max(0, Math.min(list.length - 1, progress));
    const fromIdx = Math.floor(clamped);
    const toIdx = Math.min(list.length - 1, Math.ceil(clamped));
    const t = clamped - fromIdx;

    const fromBtn = tabButtonRefs.current[fromIdx];
    const toBtn = tabButtonRefs.current[toIdx];
    if (!fromBtn || !toBtn) return;

    const x = fromBtn.offsetLeft + (toBtn.offsetLeft - fromBtn.offsetLeft) * t;
    const w =
      fromBtn.offsetWidth + (toBtn.offsetWidth - fromBtn.offsetWidth) * t;

    const nearestTab = list[Math.round(clamped)];
    indicator.style.backgroundColor =
      nearestTab?.tone === "terracotta" ? "var(--accent)" : "var(--primary)";
    indicator.style.transform = `translate3d(${x}px, 0, 0)`;
    indicator.style.width = `${w}px`;
    indicator.style.opacity = "1";
  }, []);

  const centerActiveTabButton = useCallback((idx: number, smooth = true) => {
    const btn = tabButtonRefs.current[idx];
    if (!btn || typeof btn.scrollIntoView !== "function") return;
    btn.scrollIntoView({
      behavior: smooth ? "smooth" : "auto",
      inline: "center",
      block: "nearest",
    });
  }, []);

  useLayoutEffect(() => {
    if (!hasMounted) return;
    updateIndicatorByProgress(activeIdx);

    if (isDesktop) return;
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const targetLeft = activeIdx * track.clientWidth;
    if (Math.abs(track.scrollLeft - targetLeft) > 4 && !programmaticRef.current) {
      programmaticRef.current = true;
      track.scrollTo({ left: targetLeft, behavior: "auto" });
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticRef.current = false;
      }, 60);
    }
  }, [hasMounted, isDesktop, activeIdx, tabs.length, updateIndicatorByProgress]);

  useEffect(() => {
    if (!hasMounted) return;
    const handleResize = () => {
      updateIndicatorByProgress(activeIdx);
      const track = trackRef.current;
      if (!isDesktop && track && track.clientWidth > 0) {
        track.scrollTo({
          left: activeIdx * track.clientWidth,
          behavior: "auto",
        });
      }
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, [hasMounted, isDesktop, activeIdx, updateIndicatorByProgress]);

  useEffect(() => {
    if (isDesktop || !hasMounted) return;
    const track = trackRef.current;
    if (!track) return;

    const finalizeScroll = () => {
      const width = track.clientWidth;
      if (width <= 0) return;
      const list = tabsRef.current;
      const settledIdx = Math.max(
        0,
        Math.min(list.length - 1, Math.round(track.scrollLeft / width))
      );
      updateIndicatorByProgress(settledIdx);
      if (programmaticRef.current) {
        programmaticRef.current = false;
        if (programmaticTimerRef.current) {
          window.clearTimeout(programmaticTimerRef.current);
        }
        return;
      }
      const nextTab = list[settledIdx];
      if (nextTab && nextTab.id !== activeTabIdRef.current) {
        onTabChangeRef.current(nextTab.id);
        centerActiveTabButton(settledIdx, true);
      }
    };

    track.addEventListener("scrollend", finalizeScroll);
    return () => {
      track.removeEventListener("scrollend", finalizeScroll);
    };
  }, [isDesktop, hasMounted, updateIndicatorByProgress, centerActiveTabButton]);

  useEffect(() => {
    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
    };
  }, []);

  const handleTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;

    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (!trackRef.current || trackRef.current.clientWidth <= 0) return;
        const progress =
          trackRef.current.scrollLeft / trackRef.current.clientWidth;
        updateIndicatorByProgress(progress);
      });
    }

    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      const el = trackRef.current;
      if (!el || el.clientWidth <= 0) return;
      const list = tabsRef.current;
      const settledIdx = Math.max(
        0,
        Math.min(list.length - 1, Math.round(el.scrollLeft / el.clientWidth))
      );
      if (programmaticRef.current) {
        programmaticRef.current = false;
        return;
      }
      const nextTab = list[settledIdx];
      if (nextTab && nextTab.id !== activeTabIdRef.current) {
        onTabChangeRef.current(nextTab.id);
        centerActiveTabButton(settledIdx, true);
      }
    }, 100);
  }, [updateIndicatorByProgress, centerActiveTabButton]);

  const handleTabClick = useCallback(
    (idx: number) => {
      const tab = tabs[idx];
      if (!tab) return;
      centerActiveTabButton(idx, true);

      if (isDesktop) {
        onTabChange(tab.id);
        return;
      }

      const track = trackRef.current;
      if (!track || track.clientWidth <= 0) {
        onTabChange(tab.id);
        return;
      }

      programmaticRef.current = true;
      onTabChange(tab.id);
      track.scrollTo({ left: idx * track.clientWidth, behavior: "smooth" });
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticRef.current = false;
        updateIndicatorByProgress(idx);
      }, 450);
    },
    [
      tabs,
      isDesktop,
      onTabChange,
      centerActiveTabButton,
      updateIndicatorByProgress,
    ]
  );

  const tabBar = (
    <div
      ref={tabListRef}
      role="tablist"
      aria-label={ariaLabel}
      data-no-swipe="true"
      className="no-scrollbar relative flex shrink-0 touch-pan-x items-center gap-0.5 overflow-x-auto overscroll-x-contain border-b border-[var(--border)] bg-[var(--bg)] px-2.5 md:gap-1 md:bg-transparent md:px-0"
    >
      {tabs.map((tab, idx) => {
        const active = idx === activeIdx;
        const isTerracotta = tab.tone === "terracotta";
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabButtonRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => handleTabClick(idx)}
            className={cn(
              "relative inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap px-2.5 text-[12.5px] font-medium transition-colors md:gap-1.5 md:px-3 md:text-[13px]",
              active
                ? isTerracotta
                  ? "font-semibold text-terracotta-600 dark:text-orange-400"
                  : "font-semibold text-[var(--text)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.icon ? (
              <span
                className={cn(
                  "shrink-0",
                  active ? "opacity-100" : "opacity-70",
                  !tab.shortLabel ? "hidden sm:inline-flex" : "inline-flex"
                )}
              >
                {tab.icon}
              </span>
            ) : null}
            {tab.shortLabel ? (
              <>
                <span className="md:hidden">{tab.shortLabel}</span>
                <span className="hidden md:inline">{tab.label}</span>
              </>
            ) : (
              <span>{tab.label}</span>
            )}
            {tab.count !== undefined ? (
              <span className="text-[11px] tabular-nums opacity-75 md:text-[12px]">
                ({tab.count})
              </span>
            ) : null}
          </button>
        );
      })}
      <div
        ref={indicatorRef}
        aria-hidden="true"
        style={{
          backgroundColor: "var(--primary)",
          opacity: 0,
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-[2px] will-change-[transform,width]"
      />
    </div>
  );

  // Desktop (>= 768px): normal flow without horizontal track
  if (!hasMounted || isDesktop) {
    const activeTab = tabs[activeIdx];
    return (
      <div className={cn("space-y-4 md:space-y-5", className)}>
        {headerSlot ? <div>{headerSlot}</div> : null}
        {!hideTabBarOnDesktop ? tabBar : null}
        <div role="tabpanel">{activeTab ? activeTab.render() : null}</div>
      </div>
    );
  }

  // Mobile (< 768px): 1:1 native horizontal pager with independent vertical scroll per tab
  return (
    <div
      className={cn(
        "flex flex-col",
        disableViewportLock
          ? "min-h-0"
          : "h-[calc(100dvh-var(--header-h)-var(--sat))] overflow-hidden",
        className
      )}
    >
      {headerSlot ? (
        <div className="shrink-0 bg-[var(--bg)] px-4 pt-3">{headerSlot}</div>
      ) : null}

      {tabBar}

      <div
        ref={trackRef}
        onScroll={handleTrackScroll}
        style={{
          WebkitOverflowScrolling: "touch",
          scrollSnapStop: "always",
        }}
        className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden"
      >
        {tabs.map((tab, idx) => {
          const shouldRender =
            Math.abs(idx - activeIdx) <= 1 || visitedIds.has(tab.id);
          return (
            <div
              key={tab.id}
              role="tabpanel"
              aria-hidden={idx !== activeIdx}
              className={cn(
                "h-full w-full shrink-0 snap-start snap-always",
                disableViewportLock
                  ? "overflow-visible"
                  : "overflow-y-auto overscroll-y-contain px-4 pt-3 pb-[calc(88px+env(safe-area-inset-bottom))]"
              )}
            >
              {shouldRender ? tab.render() : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
