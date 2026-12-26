import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

/**
 * Slide-up Bottom Sheet on mobile, centered solid dialog on desktop.
 * Uses glassmorphism (backdrop-blur) EXCLUSIVELY on the modal overlay backdrop.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "md:max-w-xl",
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Exclusive glassmorphism floating backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
          />

          {/* 100% solid sheet/dialog container */}
          <motion.div
            initial={{ y: "100%", opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0.9 }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            className={cn(
              "relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] shadow-none md:max-h-[90dvh] md:rounded-2xl",
              maxWidthClass
            )}
          >
            {/* Mobile drag handle indicator */}
            <div className="flex justify-center pt-2.5 md:hidden">
              <span className="h-1 w-9 rounded-full bg-stone-300 dark:bg-stone-700" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3 md:px-5 md:py-4">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-[var(--text)]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar panel"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] transition hover:bg-stone-100 hover:text-[var(--text)] dark:hover:bg-stone-800 md:h-9 md:w-9"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="overflow-y-auto overflow-x-hidden px-4 py-3.5 pb-[max(env(safe-area-inset-bottom),16px)] md:px-5 md:py-4">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
