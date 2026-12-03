import {
  Bus,
  HeartPulse,
  LayoutGrid,
  ShieldCheck,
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

  // Subgroups visible to Admin, Profe, EncargadoPieza (and all camp staff)
  if (!roles.every((r) => r === "Cocina" || r === "Medico")) {
    items.push({
      id: "subgroups",
      label: "Equipos y Piezas",
      shortLabel: "Grupos",
      icon: Users,
    });
  }

  if (canAccessLogistics(roles)) {
    items.push({
      id: "logistics",
      label: "Colectivo y Reportes",
      shortLabel: "Logística",
      icon: Bus,
    });
  }

  if (canManageUsers(roles)) {
    items.push({
      id: "admin_users",
      label: "Usuarios e Import",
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
}

/**
 * Adaptive Mobile-First Bottom Tab Bar.
 * Uses glassmorphism (backdrop-blur) EXCLUSIVELY on this floating navigation layer.
 */
export function BottomTabBar({
  roles,
  activeSection,
  onSelect,
}: BottomTabBarProps) {
  const navItems = getNavItemsForRoles(roles);

  return (
    <nav
      aria-label="Navegación principal móvil"
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-stone-200/80 bg-surface-light/85 px-2 pt-2 pb-safe backdrop-blur-md dark:border-stone-800/90 dark:bg-surface-dark/85 md:hidden"
    >
      <div
        className="mx-auto grid max-w-lg gap-1"
        style={{
          gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`,
        }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition",
                isActive
                  ? "bg-pine-50 text-pine-700 dark:bg-pine-900/50 dark:text-pine-200"
                  : "text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
