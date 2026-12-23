import { useState } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import {
  ActionBottomSheet,
  type ActionSheetItem,
} from "@/components/mobile/ActionBottomSheet";
import { cn } from "@/lib/utils";

interface MobilePageHeaderProps {
  title: string;
  count?: number;
  primaryAction?: {
    label: string;
    icon: LucideIcon;
    onClick: () => void;
    disabled?: boolean;
  };
  overflowActions?: ActionSheetItem[];
  overflowTitle?: string;
  className?: string;
}

export function MobilePageHeader({
  title,
  count,
  primaryAction,
  overflowActions = [],
  overflowTitle = "Acciones",
  className,
}: MobilePageHeaderProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const PrimaryIcon = primaryAction?.icon;

  return (
    <>
      <div
        className={cn(
          "flex min-h-[44px] items-center justify-between gap-2 md:hidden",
          className
        )}
      >
        <div className="flex min-w-0 items-baseline gap-1.5">
          <h1 className="truncate text-[18px] font-semibold leading-tight tracking-[-0.02em] text-[var(--text)] sm:text-[20px]">
            {title}
          </h1>
          {count !== undefined && (
            <span className="shrink-0 text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
              {count}
            </span>
          )}
        </div>

        {(primaryAction || overflowActions.length > 0) && (
          <div className="flex shrink-0 items-center gap-1.5">
            {primaryAction && PrimaryIcon && (
              <button
                type="button"
                disabled={primaryAction.disabled}
                onClick={primaryAction.onClick}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-lg bg-pine-600 px-2.5 text-[13px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
              >
                <PrimaryIcon className="h-4 w-4" strokeWidth={1.75} />
                <span>{primaryAction.label}</span>
              </button>
            )}
            {overflowActions.length > 0 && (
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                aria-label="Más acciones"
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition active:bg-black/[0.03]"
              >
                <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
              </button>
            )}
          </div>
        )}
      </div>

      {overflowActions.length > 0 && (
        <ActionBottomSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          title={overflowTitle}
          actions={overflowActions}
        />
      )}
    </>
  );
}
