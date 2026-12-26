import { useRef } from "react";
import {
  BarChart3,
  Bus,
  CalendarClock,
  HeartPulse,
  Home,
  LayoutGrid,
  Menu,
  Plus,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import {
  canAccessFinance,
  canAccessHealth,
  canAccessLogistics,
  canManageUsers,
  canViewStatements,
  cn,
} from "@/lib/utils";
import type { AppSection, RoleName } from "@/types/saac";

export interface NavItem {
  id: AppSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutGrid;
}

export function getNavItemsForRoles(roles: RoleName[]): NavItem[] {
  const items: NavItem[] = [
    {
      id: "dashboard",
      label: "Inicio",
      shortLabel: "Inicio",
      icon: LayoutGrid,
    },
    {
      id: "campers",
      label: "Campamentistas",
      shortLabel: "Lista",
      icon: UserCheck,
    },
  ];

  if (canAccessFinance(roles) || canViewStatements(roles)) {
    items.push({
      id: "finance",
      label: "Finanzas",
      shortLabel: "Finanzas",
      icon: Wallet,
    });
  }

  if (canAccessHealth(roles)) {
    items.push({
      id: "health",
      label: "Salud y Cocina",
      shortLabel: "Salud",
      icon: HeartPulse,
    });
  }

  if (!roles.every((r) => r === "Cocina" || r === "Medico")) {
    items.push({
      id: "subgroups",
      label: "Grupos",
      shortLabel: "Grupos",
      icon: Users,
    });
  }

  items.push({
    id: "schedule",
    label: "Cronograma",
    shortLabel: "Agenda",
    icon: CalendarClock,
  });

  if (canAccessLogistics(roles)) {
    items.push({
      id: "transport",
      label: "Transporte",
      shortLabel: "Transporte",
      icon: Bus,
    });
    items.push({
      id: "reports",
      label: "Reportes",
      shortLabel: "Reportes",
      icon: BarChart3,
    });
  }

  if (canManageUsers(roles)) {
    items.push({
      id: "admin_users",
      label: "Usuarios",
      shortLabel: "Admin",
      icon: ShieldCheck,
    });
  }

  return items;
}

interface BottomTabBarProps {
  roles: RoleName[];
  activeSection: AppSection;
  onSelect: (section: AppSection) => void;
  onOpenQuickActions: () => void;
  onOpenDrawer: () => void;
  campOfflineMode?: boolean;
}

/**
 * Adaptive Mobile-First Bottom Tab Bar (5 exact columns: Inicio, Acampantes, +, Finanzas/Salud, Menú).
 */
export function BottomTabBar({
  roles,
  activeSection,
  onSelect,
  onOpenQuickActions,
  onOpenDrawer,
  campOfflineMode = false,
}: BottomTabBarProps) {
  const showFinanceTab = canAccessFinance(roles) || canViewStatements(roles);
  const slot4Id: AppSection = showFinanceTab ? "finance" : "health";
  const slot4Label = showFinanceTab ? "Finanzas" : "Salud";
  const Slot4Icon = showFinanceTab ? Wallet : HeartPulse;

  const isDrawerSectionActive =
    activeSection === "subgroups" ||
    activeSection === "transport" ||
    activeSection === "reports" ||
    activeSection === "event_settings" ||
    activeSection === "admin_users" ||
    activeSection === "settings" ||
    (showFinanceTab && activeSection === "health");

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const end = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !end) return;

    const deltaX = start.x - end.clientX;
    const deltaY = start.y - end.clientY;
    if (deltaX > 48 || deltaY > 36) {
      onOpenDrawer();
    }
  };

  return (
    <nav
      aria-label="Navegación principal móvil"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="ios-bottom-safe fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] md:hidden"
    >
      <div className="mx-auto grid h-[60px] max-w-lg grid-cols-5 items-center px-1">
        {/* 1. Inicio */}
        <button
          type="button"
          onClick={() => onSelect("dashboard")}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition",
            activeSection === "dashboard"
              ? "text-pine-700 dark:text-pine-200"
              : "text-[var(--text-muted)]"
          )}
        >
          <Home className="h-5 w-5" strokeWidth={1.75} />
          <span className="truncate">Inicio</span>
        </button>

        {/* 2. Acampantes */}
        <button
          type="button"
          onClick={() => onSelect("campers")}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition",
            activeSection === "campers"
              ? "text-pine-700 dark:text-pine-200"
              : "text-[var(--text-muted)]"
          )}
        >
          <Users className="h-5 w-5" strokeWidth={1.75} />
          <span className="truncate">Acampantes</span>
        </button>

        {/* 3. Integrated Central Quick Action (+) */}
        <button
          type="button"
          onClick={onOpenQuickActions}
          aria-label="Acciones rápidas"
          className="flex min-h-[44px] items-center justify-center"
        >
          <span className="flex h-10 w-12 items-center justify-center rounded-xl bg-pine-600 text-white transition active:scale-95">
            <Plus className="h-5 w-5" strokeWidth={2} />
          </span>
        </button>

        {/* 4. Finanzas (or Salud fallback) */}
        <button
          type="button"
          onClick={() => onSelect(slot4Id)}
          className={cn(
            "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition",
            activeSection === slot4Id
              ? "text-pine-700 dark:text-pine-200"
              : "text-[var(--text-muted)]"
          )}
        >
          <Slot4Icon className="h-5 w-5" strokeWidth={1.75} />
          <span className="truncate">{slot4Label}</span>
        </button>

        {/* 5. Menú (single drawer entry point on mobile) */}
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Abrir menú"
          className={cn(
            "relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition",
            isDrawerSectionActive
              ? "text-pine-700 dark:text-pine-200"
              : "text-[var(--text-muted)]"
          )}
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
          <span className="truncate">Menú</span>
          {campOfflineMode && (
            <span
              aria-hidden="true"
              className="absolute right-4 top-2 h-1.5 w-1.5 rounded-full bg-pine-600"
            />
          )}
        </button>
      </div>
    </nav>
  );
}
