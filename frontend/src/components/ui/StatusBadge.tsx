import type { ReactNode } from "react";
import { formatARS, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { EstadoPago } from "@/types/saac";

export type BadgeVariant =
  | "success"
  | "warning"
  | "danger"
  | "neutral"
  | "pine"
  | "terracotta";

export interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  icon?: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  success:
    "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900",
  warning:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900",
  danger:
    "bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-900",
  neutral:
    "bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700",
  pine: "bg-pine-50 text-pine-700 border-pine-200 dark:bg-pine-900/50 dark:text-pine-200 dark:border-pine-800",
  terracotta:
    "bg-terracotta-50 text-terracotta-600 border-terracotta-100 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-900",
};

export function StatusBadge({
  label,
  variant = "neutral",
  icon,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 tabular-nums whitespace-nowrap",
        variantClasses[variant],
        className
      )}
    >
      {icon}
      {label}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: EstadoPago }) {
  if (status === "COMPLETAMENTE_PAGO" || status === "Pagado" || status === "Becado") {
    return <StatusBadge label="Completamente Pago" variant="success" />;
  }
  if (status === "PARCIALMENTE_PAGO" || status === "Parcial") {
    return <StatusBadge label="Parcialmente Pago" variant="warning" />;
  }
  if (status === "Cancelado") {
    return <StatusBadge label="Cancelado" variant="neutral" />;
  }
  return <StatusBadge label="Sin Saldo a Favor" variant="danger" />;
}

export type StatusDotTone =
  | "emerald"
  | "amber"
  | "terracotta"
  | "danger"
  | "neutral"
  | "pine";

const dotColorClasses: Record<StatusDotTone, string> = {
  emerald: "bg-emerald-600 dark:bg-emerald-400",
  amber: "bg-amber-500 dark:bg-amber-400",
  terracotta: "bg-terracotta-500 dark:bg-orange-400",
  danger: "bg-red-600 dark:bg-red-400",
  neutral: "bg-stone-400 dark:bg-stone-500",
  pine: "bg-pine-600 dark:bg-pine-500",
};

export function StatusDot({
  label,
  tone,
  className,
}: {
  label: string;
  tone: StatusDotTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] font-medium tabular-nums whitespace-nowrap text-[var(--text)]",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dotColorClasses[tone])}
      />
      <span>{label}</span>
    </span>
  );
}

export function PaymentStatusDot({
  status,
  debtAmount,
}: {
  status: EstadoPago;
  debtAmount?: string | number | null;
}) {
  if (
    status === "COMPLETAMENTE_PAGO" ||
    status === "Pagado" ||
    status === "Becado"
  ) {
    return <StatusDot label="Pagado" tone="emerald" />;
  }
  if (status === "Cancelado") {
    return <StatusDot label="Cancelado" tone="neutral" />;
  }

  const hasDebt = debtAmount !== null && debtAmount !== undefined && toNumber(debtAmount) > 0;
  if (status === "PARCIALMENTE_PAGO" || status === "Parcial") {
    return (
      <StatusDot
        label={hasDebt ? `Debe ${formatARS(debtAmount)}` : "Parcial"}
        tone="amber"
      />
    );
  }
  return (
    <StatusDot
      label={hasDebt ? `Debe ${formatARS(debtAmount)}` : "Pendiente"}
      tone="danger"
    />
  );
}
