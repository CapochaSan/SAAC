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
        "flex flex-col rounded-2xl border bg-surface-light p-5 dark:bg-surface-dark",
        colSpanClasses[colSpan],
        accentBorderClasses[accent],
        className
      )}
    >
      {(title || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-pine-600 dark:bg-surface-darkSubtle dark:text-pine-200">
                {icon}
              </div>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="truncate text-sm font-bold tracking-tight text-stone-900 dark:text-stone-100">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="truncate text-xs text-stone-500 dark:text-stone-400">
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
