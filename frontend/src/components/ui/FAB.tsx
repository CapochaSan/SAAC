import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface FABAction {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  tone?: "pine" | "terracotta" | "neutral";
}

export interface FABProps {
  actions: FABAction[];
}

/**
 * Fixed bottom-right Floating Action Button with expandable quick action items.
 */
export function FAB({ actions }: FABProps) {
  const [expanded, setExpanded] = useState(false);

  if (actions.length === 0) return null;

  const handlePrimaryClick = () => {
    if (actions.length === 1) {
      actions[0].onClick();
      return;
    }
    setExpanded((prev) => !prev);
  };

  return (
    <div className="bottom-fab-safe fixed right-7 z-40 hidden flex-col items-end gap-2.5 md:flex">
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="flex flex-col items-end gap-2"
          >
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  setExpanded(false);
                  action.onClick();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-xs font-semibold text-stone-800 shadow-sm transition hover:border-pine-500/60 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
              >
                <span>{action.label}</span>
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-xl text-white",
                    action.tone === "terracotta"
                      ? "bg-terracotta-500"
                      : action.tone === "neutral"
                      ? "bg-stone-700"
                      : "bg-pine-600"
                  )}
                >
                  {action.icon}
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        whileTap={{ scale: 0.94 }}
        onClick={handlePrimaryClick}
        aria-label={expanded ? "Cerrar acciones rápidas" : "Acciones rápidas"}
        className="flex h-14 w-14 items-center justify-center rounded-2xl border border-pine-700/30 bg-pine-600 text-white shadow-none transition hover:bg-pine-700 focus:outline-none focus:ring-2 focus:ring-pine-500 focus:ring-offset-2 dark:focus:ring-offset-canvas-dark"
      >
        {expanded ? <X className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
      </motion.button>
    </div>
  );
}
