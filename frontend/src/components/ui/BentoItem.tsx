import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface BentoItemProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
  colSpan?: 1 | 2 | 3 | 4;
  accent?: "none" | "pine" | "terracotta" | "alert";
  className?: string;
  children: ReactNode;
}

const colSpanClasses: Record<NonNullable<BentoItemProps["colSpan"]>, string> = {
  1: "col-span-1",
  2: "col-span-1 md:col-span-2",
  3: "col-span-1 md:col-span-2 lg:col-span-3",
  4: "col-span-1 md:col-span-2 lg:col-span-4",
};

const accentBorderClasses: Record<
  NonNullable<BentoItemProps["accent"]>,
  string
> = {
  none: "border-stone-200/90 dark:border-stone-800",
  pine: "border-pine-200 dark:border-pine-900",
  terracotta: "border-terracotta-100 dark:border-amber-900/60",
  alert: "border-red-200 dark:border-red-900/70",
};

/**
 * Bento Grid container tile: 100% solid card surface with clean typography hierarchy.
 */
export function BentoItem({
  title,
  subtitle,
  action,
  icon,
  colSpan = 1,
  accent = "none",
  className,
  children,
}: BentoItemProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
      className={cn(
        "flex flex-col rounded-xl border bg-[var(--surface)] p-3.5 shadow-none sm:p-5 md:rounded-2xl",
        colSpanClasses[colSpan],
        accentBorderClasses[accent],
        className
      )}
    >
      {(title || action) && (
        <header className="mb-3.5 flex items-start justify-between gap-3 sm:mb-4">
          <div className="flex min-w-0 items-start gap-2.5">
            {icon && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-pine-600 dark:text-pine-200 sm:h-9 sm:w-9 sm:rounded-xl">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="break-words text-sm font-semibold leading-snug tracking-tight text-[var(--text)]">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="mt-0.5 break-words text-[13px] leading-snug tabular-nums text-[var(--text-muted)] sm:text-xs">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className="flex-1">{children}</div>
    </motion.section>
  );
}
