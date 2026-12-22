import { getBrandTheme } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

export interface BrandLogoProps {
  variant?: "sidebar" | "login" | "compact" | "empty";
  className?: string;
}

export function BrandLogo({ variant = "sidebar", className }: BrandLogoProps) {
  const brandTheme = useAppStore((s) => s.brandTheme);
  const active = getBrandTheme(brandTheme);

  if (variant === "compact") {
    return (
      <img
        src={active.logoSrc}
        alt="Río de Vida · Río II"
        className={cn(
          "h-9 w-9 shrink-0 rounded-full border border-stone-200/80 object-cover dark:border-stone-700/80",
          className
        )}
      />
    );
  }

  if (variant === "login") {
    return (
      <div className={cn("flex flex-col items-center text-center", className)}>
        <img
          src={active.logoSrc}
          alt="Iglesia Río de Vida · Río II"
          className="mb-3 h-16 w-16 rounded-full border border-stone-200/80 object-cover dark:border-stone-700/80"
        />
        <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
          SAAC · Río de Vida
        </h1>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          Río II · Administración de Campamentos
        </p>
      </div>
    );
  }

  if (variant === "empty") {
    return (
      <img
        src={active.logoSrc}
        alt="Iglesia Río de Vida · Río II"
        className={cn(
          "mx-auto mb-3 h-14 w-14 rounded-full border border-stone-200/80 object-cover opacity-90 dark:border-stone-700/80",
          className
        )}
      />
    );
  }

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <img
        src={active.logoSrc}
        alt="Río de Vida · Río II"
        className="h-10 w-10 shrink-0 rounded-full border border-stone-200/80 object-cover dark:border-stone-700/80"
      />
      <div className="min-w-0">
        <h1 className="truncate text-base font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
          SAAC · RDV
        </h1>
        <p className="truncate text-[11px] font-medium text-stone-500 dark:text-stone-400">
          Río de Vida · Río II
        </p>
      </div>
    </div>
  );
}
