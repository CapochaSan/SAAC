import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatTone =
  | "default"
  | "pine"
  | "emerald"
  | "terracotta"
  | "danger";

export interface CompactStatItem {
  id: string;
  label: string;
  value: string | number;
  subtitle?: string;
  tone?: StatTone;
  fullWidth?: boolean;
}

export interface CompactStatHero {
  label: string;
  value: string | number;
  subtitle?: string;
  badge?: ReactNode;
  progressPct?: number;
  tone?: StatTone;
}

interface CompactStatRowProps {
  hero?: CompactStatHero;
  items: CompactStatItem[];
  className?: string;
}

const toneTextClasses: Record<StatTone, string> = {
  default: "text-[var(--text)]",
  pine: "text-pine-700 dark:text-pine-200",
  emerald: "text-emerald-700 dark:text-emerald-400",
  terracotta: "text-terracotta-600 dark:text-orange-400",
  danger: "text-red-600 dark:text-red-400",
};

const toneBarClasses: Record<StatTone, string> = {
  default: "bg-pine-600",
  pine: "bg-pine-600",
  emerald: "bg-emerald-600",
  terracotta: "bg-terracotta-500",
  danger: "bg-red-600",
};

export function CompactStatRow({
  hero,
  items,
  className,
}: CompactStatRowProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-none",
        className
      )}
    >
      {hero && (
        <div className="border-b border-[var(--border)] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              {hero.label}
            </p>
            {hero.badge}
          </div>
          <p
            className={cn(
              "mt-1 text-[24px] font-semibold leading-tight tracking-tight tabular-nums whitespace-nowrap",
              toneTextClasses[hero.tone ?? "default"]
            )}
          >
            {hero.value}
          </p>
          {hero.subtitle && (
            <p className="mt-1 text-[12px] leading-snug tabular-nums text-[var(--text-muted)]">
              {hero.subtitle}
            </p>
          )}
          {hero.progressPct !== undefined && (
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, hero.progressPct))}%`,
                }}
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  toneBarClasses[hero.tone ?? "pine"]
                )}
              />
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-px bg-[var(--border)]">
          {items.map((item) => (
            <div
              key={item.id}
              className={cn(
                "min-w-0 bg-[var(--surface)] px-3 py-2.5",
                item.fullWidth && "col-span-2"
              )}
            >
              <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                {item.label}
              </p>
              <p
                className={cn(
                  "mt-1 text-[18px] font-semibold leading-none tracking-tight tabular-nums whitespace-nowrap",
                  toneTextClasses[item.tone ?? "default"]
                )}
              >
                {item.value}
              </p>
              {item.subtitle && (
                <p className="mt-1 truncate text-[11px] leading-snug tabular-nums text-[var(--text-muted)]">
                  {item.subtitle}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
