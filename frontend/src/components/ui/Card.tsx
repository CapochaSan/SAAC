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
        "rounded-xl border shadow-none transition-colors md:rounded-2xl",
        subtle
          ? "border-[var(--border)] bg-[var(--surface-subtle)]"
          : "border-[var(--border)] bg-[var(--surface)]",
        padded && "p-3 sm:p-4 md:p-5",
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
