import { useEffect, useRef, useState } from "react";
import {
  BedDouble,
  Check,
  ChevronDown,
  GraduationCap,
  Shield,
  Stethoscope,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { cn } from "@/lib/utils";
import type { RoleName } from "@/types/saac";

export interface RoleOptionMeta {
  value: RoleName;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const EVENT_ROLE_META: RoleOptionMeta[] = [
  {
    value: "Admin",
    label: "Administrador del Campamento",
    description: "Control total, configuración y gestión del equipo.",
    icon: Shield,
  },
  {
    value: "Tesorero",
    label: "Tesorero / Finanzas",
    description: "Pagos, cuotas, egresos y recibos del evento.",
    icon: Wallet,
  },
  {
    value: "Profe",
    label: "Profe / Líder",
    description: "Campamentistas, grupos, asistencia y transporte.",
    icon: GraduationCap,
  },
  {
    value: "Cocina",
    label: "Cocina y Comedor",
    description: "Menús especiales, alergias y restricciones alimentarias.",
    icon: Utensils,
  },
  {
    value: "Medico",
    label: "Médico / Enfermería",
    description: "Fichas médicas, obras sociales y contactos de tutor.",
    icon: Stethoscope,
  },
  {
    value: "EncargadoPieza",
    label: "Encargado de Piezas",
    description: "Distribución y seguimiento de habitaciones.",
    icon: BedDouble,
  },
];

export interface RolePickerFieldProps {
  value: RoleName;
  onChange: (value: RoleName) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function RolePickerField({
  value,
  onChange,
  label = "Rol en el campamento",
  disabled = false,
  className,
}: RolePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : true
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [open, isMobile]);

  const selected =
    EVENT_ROLE_META.find((r) => r.value === value) ?? EVENT_ROLE_META[2];
  const SelectedIcon = selected.icon;

  const renderOptions = (isSheet: boolean) => (
    <div
      role="listbox"
      aria-label={label}
      className={cn(
        "divide-y divide-[var(--border)]",
        isSheet ? "overflow-hidden rounded-xl border border-[var(--border)]" : ""
      )}
    >
      {EVENT_ROLE_META.map((opt) => {
        const Icon = opt.icon;
        const isSelected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => {
              onChange(opt.value);
              setOpen(false);
            }}
            className={cn(
              "flex w-full min-h-[52px] items-center gap-3 px-3.5 py-2.5 text-left transition",
              isSelected
                ? "bg-[var(--primary)]/8 text-[var(--foreground)]"
                : "bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
            )}
          >
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
                isSelected
                  ? "border-[var(--primary)]/30 bg-[var(--primary)]/12 text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--muted-foreground)]"
              )}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium leading-tight">
                {opt.label}
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-[var(--muted-foreground)]">
                {opt.description}
              </span>
            </span>
            {isSelected && (
              <Check
                className="h-[18px] w-[18px] shrink-0 text-[var(--primary)]"
                strokeWidth={2}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-left text-[15px] text-[var(--foreground)] transition hover:border-[var(--primary)]/45 focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <SelectedIcon
            className="h-[18px] w-[18px] shrink-0 text-[var(--primary)]"
            strokeWidth={1.75}
          />
          <span className="truncate font-medium">{selected.label}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-[18px] w-[18px] shrink-0 text-[var(--muted-foreground)] transition-transform",
            open && "rotate-180"
          )}
          strokeWidth={1.75}
        />
      </button>

      {open && !isMobile && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          {renderOptions(false)}
        </div>
      )}

      {isMobile && (
        <BottomSheet
          open={open}
          onClose={() => setOpen(false)}
          title="Seleccionar rol"
          subtitle="Elegí los permisos que tendrá dentro de este campamento"
        >
          {renderOptions(true)}
        </BottomSheet>
      )}
    </div>
  );
}
