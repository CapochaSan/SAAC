import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function FilterTriggerButton({
  activeCount,
  onClick,
  className,
}: {
  activeCount: number;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[13px] font-medium tabular-nums transition active:scale-[0.98]",
        activeCount > 0
          ? "border-pine-600/50 bg-[var(--primary-soft)] text-pine-700 dark:border-pine-500/60 dark:text-pine-200"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]",
        className
      )}
    >
      <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
      <span>{activeCount > 0 ? `Filtros · ${activeCount}` : "Filtros"}</span>
    </button>
  );
}

export interface ActiveFilterChip {
  id: string;
  label: string;
  onRemove: () => void;
}

export function ActiveFilterChips({
  chips,
  onClearAll,
  className,
}: {
  chips: ActiveFilterChip[];
  onClearAll?: () => void;
  className?: string;
}) {
  if (chips.length === 0) return null;

  return (
    <div
      data-no-swipe="true"
      className={cn(
        "no-scrollbar flex touch-pan-x items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-0.5",
        className
      )}
    >
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          onClick={chip.onRemove}
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 text-[12px] font-medium text-[var(--text)] transition active:opacity-75"
        >
          <span>{chip.label}</span>
          <X className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.75} />
        </button>
      ))}
      {onClearAll && chips.length > 1 && (
        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex h-8 shrink-0 items-center whitespace-nowrap px-2 text-[12px] font-semibold text-pine-700 dark:text-pine-300"
        >
          Limpiar
        </button>
      )}
    </div>
  );
}

interface FilterBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  resultCount: number;
  onClear: () => void;
  children: ReactNode;
}

export function FilterBottomSheet({
  open,
  onClose,
  title = "Filtros",
  resultCount,
  onClear,
  children,
}: FilterBottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 340 }}
            className="relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="flex justify-center pt-2.5">
              <span className="h-1 w-9 rounded-full bg-stone-300 dark:bg-stone-700" />
            </div>

            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
              <h2 className="text-[15px] font-semibold text-[var(--text)]">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar filtros"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-muted)] active:bg-black/[0.04]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
              {children}
            </div>

            <div className="flex items-center gap-2.5 border-t border-[var(--border)] bg-[var(--surface)] px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
              <button
                type="button"
                onClick={onClear}
                className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[13px] font-semibold text-[var(--text)] transition active:bg-black/[0.03]"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-11 flex-[2] items-center justify-center rounded-lg bg-pine-600 text-[13px] font-semibold tabular-nums text-white transition hover:bg-pine-700"
              >
                Ver resultados ({resultCount})
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
