import { useEffect, useRef, useState } from "react";
import { Check, Palette } from "lucide-react";
import { BRAND_THEMES, getBrandTheme } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export function ThemeSelectorMenu() {
  const brandTheme = useAppStore((s) => s.brandTheme);
  const setBrandTheme = useAppStore((s) => s.setBrandTheme);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const current = getBrandTheme(brandTheme);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Cambiar tema visual"
        title={`Tema: ${current.name}`}
        className="flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-2.5 text-xs font-semibold text-stone-700 transition hover:border-pine-500/60 hover:text-stone-900 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200 dark:hover:text-white"
      >
        <Palette className="h-4 w-4 text-pine-600 dark:text-pine-400" />
        <span className="hidden xl:inline">{current.name}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-40 w-72 rounded-2xl border border-stone-200 bg-surface-light p-2 shadow-lg dark:border-stone-800 dark:bg-surface-dark">
          <div className="px-2.5 py-1.5">
            <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
              Identidad y Tema Visual
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Iglesia Río de Vida · Río II
            </p>
          </div>

          <div className="mt-1 space-y-1">
            {BRAND_THEMES.map((option) => {
              const active = option.id === current.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    setBrandTheme(option.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition",
                    active
                      ? "bg-pine-50 text-pine-900 dark:bg-pine-950/60 dark:text-stone-100"
                      : "hover:bg-surface-subtle dark:hover:bg-surface-darkSubtle"
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={option.logoSrc}
                      alt={option.name}
                      className="h-7 w-7 shrink-0 rounded-full border border-stone-200/80 object-cover dark:border-stone-700"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-stone-900 dark:text-stone-100">
                        {option.name}
                      </p>
                      <p className="truncate text-[10px] text-stone-500 dark:text-stone-400">
                        {option.isDark ? "Oscuro" : "Claro"} ·{" "}
                        {option.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className="h-3 w-3 rounded-full border border-stone-300/70"
                      style={{ backgroundColor: option.swatches[1] }}
                    />
                    {active && (
                      <Check className="ml-0.5 h-3.5 w-3.5 text-pine-600 dark:text-pine-400" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
