import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
  tone?: "pine" | "terracotta";
}

interface SegmentedTabsProps<T extends string> {
  tabs: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel = "Secciones",
  className,
}: SegmentedTabsProps<T>) {
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const activeBtn = buttonRefs.current[value];
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      activeBtn.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [value]);

  return (
    <div className={cn("border-b border-[var(--border)]", className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        data-no-swipe="true"
        className="no-scrollbar -mb-px flex items-center gap-1 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const active = tab.id === value;
          const isTerracotta = tab.tone === "terracotta";
          return (
            <button
              key={tab.id}
              ref={(el) => {
                buttonRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={cn(
                "inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-2.5 text-[12px] font-medium transition sm:gap-1.5 sm:px-3 sm:text-[13px]",
                active
                  ? isTerracotta
                    ? "border-terracotta-500 text-terracotta-600 dark:text-orange-400"
                    : "border-pine-600 text-pine-700 dark:border-pine-500 dark:text-pine-200"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              {tab.icon && (
                <span className="hidden sm:inline-flex">{tab.icon}</span>
              )}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="text-[11px] tabular-nums opacity-75 sm:text-[12px]">
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
