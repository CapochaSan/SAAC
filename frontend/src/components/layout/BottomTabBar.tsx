import { useRef } from "react";
import {
  BarChart3,
  Bus,
  HeartPulse,
  LayoutGrid,
  Menu,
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
  onOpenDrawer: () => void;
  campOfflineMode?: boolean;
}

/**
 * Adaptive Mobile-First Bottom Tab Bar.
 * Uses glassmorphism (backdrop-blur) EXCLUSIVELY on this floating navigation layer.
 * Includes a one-handed "Menú" thumb trigger and swipe-up / swipe-left gesture to open the Drawer.
 */
export function BottomTabBar({
  roles,
  activeSection,
  onSelect,
  onOpenDrawer,
  campOfflineMode = false,
}: BottomTabBarProps) {
  // Keep bottom bar compact (max 4 primary tabs + 1-hand Menu trigger = 5 comfortable thumb targets)
  const navItems = getNavItemsForRoles(roles).filter(
    (item) => item.id !== "admin_users"
  );
  const visibleMobileTabs = navItems.slice(0, 4);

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
    // Swipe left or swipe up on the bottom bar opens the Drawer easily with one hand
    if (deltaX > 48 || deltaY > 36) {
      onOpenDrawer();
    }
  };

  return (
    <nav
      aria-label="Navegación principal móvil"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-stone-200/80 bg-surface-light/85 px-2 pt-2 pb-safe backdrop-blur-md dark:border-stone-800/90 dark:bg-surface-dark/85 md:hidden"
    >
      <div
        className="mx-auto grid max-w-lg gap-1"
        style={{
          gridTemplateColumns: `repeat(${visibleMobileTabs.length + 1}, minmax(0, 1fr))`,
        }}
      >
        {visibleMobileTabs.map((item) => {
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

        {/* One-handed Drawer trigger right on the Bottom Bar */}
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Abrir menú lateral"
          className={cn(
            "relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition",
            activeSection === "event_settings" || activeSection === "admin_users"
              ? "bg-pine-50 text-pine-700 dark:bg-pine-900/50 dark:text-pine-200"
              : "text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
          )}
        >
          <Menu className="h-5 w-5" />
          <span className="truncate">Menú</span>
          {campOfflineMode && (
            <span
              aria-hidden="true"
              className="absolute right-3 top-1.5 h-2 w-2 rounded-full bg-pine-600"
            />
          )}
        </button>
      </div>
    </nav>
  );
}
