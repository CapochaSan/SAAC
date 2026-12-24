import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ActionSheetItem {
  id: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  tone?: "default" | "pine" | "terracotta" | "danger";
  disabled?: boolean;
  onClick: () => void;
}

interface ActionBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  allowDesktop?: boolean;
  actions: ActionSheetItem[];
}

const iconToneClasses: Record<NonNullable<ActionSheetItem["tone"]>, string> = {
  default: "text-[var(--text-muted)]",
  pine: "text-pine-600 dark:text-pine-200",
  terracotta: "text-terracotta-500 dark:text-orange-400",
  danger: "text-red-600 dark:text-red-400",
};

export function ActionBottomSheet({
  open,
  onClose,
  title = "Acciones",
  subtitle,
  allowDesktop = false,
  actions,
}: ActionBottomSheetProps) {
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
          className={cn(
            "fixed inset-0 z-50 flex items-end",
            allowDesktop
              ? "md:items-center md:justify-center md:p-4"
              : "md:hidden"
          )}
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
            className={cn(
              "relative z-10 flex max-h-[85dvh] w-full flex-col rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)] pb-[max(env(safe-area-inset-bottom),16px)]",
              allowDesktop && "md:max-w-md md:rounded-2xl md:border md:pb-2"
            )}
          >
            <div className={cn("flex justify-center pt-2.5", allowDesktop && "md:hidden")}>
              <span className="h-1 w-9 rounded-full bg-stone-300 dark:bg-stone-700" />
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold text-[var(--text)]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="truncate text-[12px] tabular-nums text-[var(--text-muted)]">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar acciones"
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-muted)] active:bg-black/[0.04]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="divide-y divide-[var(--border)] overflow-y-auto">
              {actions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    disabled={action.disabled}
                    onClick={() => {
                      onClose();
                      action.onClick();
                    }}
                    className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition active:bg-black/[0.03] disabled:opacity-40 dark:active:bg-white/[0.04]"
                  >
                    <Icon
                      className={cn(
                        "h-[18px] w-[18px] shrink-0",
                        iconToneClasses[action.tone ?? "default"]
                      )}
                      strokeWidth={1.75}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium text-[var(--text)]">
                        {action.label}
                      </p>
                      {action.description && (
                        <p className="truncate text-[12px] text-[var(--text-muted)]">
                          {action.description}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
