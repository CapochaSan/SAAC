import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MobileListRowSpec {
  title: string;
  titleStrike?: boolean;
  badge?: string;
  subtitle: string;
  alertLine?: string;
  topRight?: ReactNode;
  right?: ReactNode;
  trailingAction?: ReactNode;
  showChevron?: boolean;
  onClick?: () => void;
  muted?: boolean;
}

interface ResponsiveDataListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string | number;
  renderMobileRow: (item: T) => MobileListRowSpec;
  renderDesktop: () => ReactNode;
  emptyState: ReactNode;
  className?: string;
}

export function ResponsiveDataList<T>({
  items,
  keyExtractor,
  renderMobileRow,
  renderDesktop,
  emptyState,
  className,
}: ResponsiveDataListProps<T>) {
  if (items.length === 0) {
    return <>{emptyState}</>;
  }

  return (
    <div className={className}>
      {/* Mobile compact structured list */}
      <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-none md:hidden">
        {items.map((item) => {
          const row = renderMobileRow(item);
          const bodyContent = (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <p
                      className={cn(
                        "truncate text-[15px] font-medium leading-snug text-[var(--text)]",
                        row.titleStrike && "text-[var(--text-muted)] line-through"
                      )}
                    >
                      {row.title}
                    </p>
                    {row.badge && (
                      <span className="shrink-0 rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                        {row.badge}
                      </span>
                    )}
                  </div>
                  {row.topRight && <div className="shrink-0">{row.topRight}</div>}
                </div>
                <p className="mt-0.5 truncate text-[13px] leading-snug tabular-nums text-[var(--text-muted)]">
                  {row.subtitle}
                </p>
                {row.alertLine && (
                  <p className="mt-0.5 truncate text-[12px] font-medium text-terracotta-600 dark:text-orange-400">
                    {row.alertLine}
                  </p>
                )}
              </div>

              {(row.right || (row.showChevron !== false && !row.trailingAction)) && (
                <div className="flex shrink-0 items-center gap-1.5">
                  {row.right}
                  {row.showChevron !== false && !row.trailingAction && (
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[var(--text-muted)] opacity-60"
                      strokeWidth={1.75}
                    />
                  )}
                </div>
              )}
            </div>
          );

          return (
            <div
              key={keyExtractor(item)}
              className={cn(
                "flex min-h-[64px] w-full items-center gap-2 px-3.5 py-2.5",
                row.muted && "opacity-70"
              )}
            >
              {row.onClick ? (
                <button
                  type="button"
                  onClick={row.onClick}
                  className="flex min-h-[44px] min-w-0 flex-1 items-center text-left transition active:opacity-75"
                >
                  {bodyContent}
                </button>
              ) : (
                bodyContent
              )}

              {row.trailingAction && (
                <div className="shrink-0">{row.trailingAction}</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop untouched layout */}
      <div className="hidden md:block">{renderDesktop()}</div>
    </div>
  );
}
