import type { ReactNode } from "react";
import { useSwipeTabs } from "@/hooks/useSwipeTabs";
import { cn } from "@/lib/utils";

interface SwipeableTabPanelProps<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onChange: (nextTab: T) => void;
  enabled?: boolean;
  thresholdPx?: number;
  className?: string;
  children: ReactNode;
}

export function SwipeableTabPanel<T extends string>({
  tabs,
  activeTab,
  onChange,
  enabled = true,
  thresholdPx = 56,
  className,
  children,
}: SwipeableTabPanelProps<T>) {
  const { onTouchStart, onTouchMove, onTouchEnd, lastDirection } = useSwipeTabs(
    {
      tabs,
      activeTab,
      onChange,
      enabled,
      thresholdPx,
    }
  );

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      className={cn("min-w-0", className)}
    >
      <div
        key={activeTab}
        className={cn(
          lastDirection === "left" && "animate-fade-slide-left",
          lastDirection === "right" && "animate-fade-slide-right"
        )}
      >
        {children}
      </div>
    </div>
  );
}
