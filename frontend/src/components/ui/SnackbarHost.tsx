import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { useSnackbarStore, type SnackbarTone } from "@/store/useSnackbarStore";
import { cn } from "@/lib/utils";

const toneStyles: Record<SnackbarTone, string> = {
  info: "border-stone-700 bg-stone-900 text-stone-100",
  success: "border-pine-700 bg-pine-900 text-pine-50",
  warning: "border-amber-700 bg-amber-950 text-amber-100",
  error: "border-red-800 bg-red-950 text-red-100",
};

/**
 * System Snacking host: 5-second timed notification bar with optional "Deshacer" (Undo).
 */
export function SnackbarHost() {
  const { current, dismiss } = useSnackbarStore();

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(dismiss, current.durationMs);
    return () => window.clearTimeout(timer);
  }, [current, dismiss]);

  const renderIcon = (tone: SnackbarTone) => {
    switch (tone) {
      case "success":
        return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
      case "warning":
        return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />;
      case "error":
        return <XCircle className="h-4 w-4 shrink-0 text-red-400" />;
      default:
        return <Info className="h-4 w-4 shrink-0 text-sky-400" />;
    }
  };

  return (
    <div className="pointer-events-none fixed bottom-24 left-4 right-4 z-50 flex justify-center md:bottom-6">
      <AnimatePresence>
        {current && (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className={cn(
              "pointer-events-auto relative w-full max-w-md overflow-hidden rounded-2xl border shadow-lg",
              toneStyles[current.tone]
            )}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs font-medium">
              <div className="flex items-center gap-2.5 min-w-0">
                {renderIcon(current.tone)}
                <span className="leading-snug">{current.message}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {current.onUndo && (
                  <button
                    type="button"
                    onClick={async () => {
                      const fn = current.onUndo;
                      dismiss();
                      if (fn) await fn();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-white/25"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {current.undoLabel || "Deshacer"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Cerrar notificación"
                  className="rounded-lg p-1 opacity-75 transition hover:bg-white/10 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 5-second visual countdown bar */}
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{
                duration: current.durationMs / 1000,
                ease: "linear",
              }}
              style={{ transformOrigin: "left" }}
              className="h-0.5 w-full bg-white/40"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
