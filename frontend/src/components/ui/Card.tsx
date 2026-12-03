import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
  subtle?: boolean;
  interactive?: boolean;
}

/**
 * 100% solid surface card (no glassmorphism) for maximum legibility on light/dark modes.
 */
export function Card({
  children,
  className,
  padded = true,
  subtle = false,
  interactive = false,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border transition-colors",
        subtle
          ? "border-stone-200/80 bg-surface-subtle dark:border-stone-800 dark:bg-surface-darkSubtle"
          : "border-stone-200/90 bg-surface-light dark:border-stone-800 dark:bg-surface-dark",
        padded && "p-4 sm:p-5",
        interactive &&
          "cursor-pointer hover:border-pine-500/50 dark:hover:border-pine-500/60",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
