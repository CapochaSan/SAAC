import type { ReactNode } from "react";
import {
  Bus,
  CloudDownload,
  HeartPulse,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Tent,
  Wallet,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  BottomTabBar,
  getNavItemsForRoles,
} from "@/components/layout/BottomTabBar";
import { GlobalSearchModal } from "@/components/layout/GlobalSearchModal";
import { FAB, type FABAction } from "@/components/ui/FAB";
import { SnackbarHost } from "@/components/ui/SnackbarHost";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import {
  canAccessFinance,
  canAccessLogistics,
  canEditHealth,
  cn,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { user, logout, roles } = useAuthStore();
  const navItems = getNavItemsForRoles(roles);

  const {
    theme,
    toggleTheme,
    activeSection,
    setActiveSection,
    activeEventId,
    setActiveEventId,
    campOfflineMode,
    isOnline,
    pendingMutationsCount,
    setGlobalSearchOpen,
    openQuickPayment,
  } = useAppStore();

  const { data: events = [] } = useEventsQuery(Boolean(user));
  const { isSyncing, toggleCampOfflineMode, flushPendingMutations } =
    useOfflineSync();

  const fabActions: FABAction[] = [];
  if (canAccessFinance(roles)) {
    fabActions.push({
      id: "quick-payment",
      label: "Cargar Pago / Venta",
      icon: <Wallet className="h-4 w-4" />,
      tone: "pine",
      onClick: () => {
        setActiveSection("finance");
        openQuickPayment(-1); // Opens sheet with participant selector
      },
    });
  }
  if (canEditHealth(roles)) {
    fabActions.push({
      id: "quick-health",
      label: "Ver Fichas Médicas",
      icon: <HeartPulse className="h-4 w-4" />,
      tone: "terracotta",
      onClick: () => setActiveSection("health"),
    });
  }
  if (canAccessLogistics(roles)) {
    fabActions.push({
      id: "quick-bus",
      label: "Pase de Lista Colectivo",
      icon: <Bus className="h-4 w-4" />,
      tone: "neutral",
      onClick: () => setActiveSection("logistics"),
    });
  }

  return (
    <div className="flex min-h-screen bg-canvas-light text-stone-900 dark:bg-canvas-dark dark:text-stone-100">
      {/* Desktop Left Sidebar (100% Solid) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200/90 bg-surface-light px-4 py-5 dark:border-stone-800 dark:bg-surface-dark md:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pine-600 text-white">
            <Tent className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
              SAAC
            </h1>
            <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Gestión de Campamentos
            </p>
          </div>
        </div>

        {/* Desktop Nav */}
        <nav className="flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                  active
                    ? "bg-pine-600 text-white"
                    : "text-stone-600 hover:bg-surface-subtle hover:text-stone-900 dark:text-stone-400 dark:hover:bg-surface-darkSubtle dark:hover:text-stone-100"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Camp Offline Mode Card inside Sidebar */}
        <div className="mt-4 rounded-2xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
              Modo Campamento
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                campOfflineMode
                  ? "bg-pine-600 text-white"
                  : "bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400"
              )}
            >
              {campOfflineMode ? "ACTIVO" : "OFF"}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-stone-500 dark:text-stone-400">
            Sincronizá fichas médicas, colectivo y seguro antes de salir a zona
            sin señal.
          </p>
          <button
            type="button"
            disabled={isSyncing}
            onClick={toggleCampOfflineMode}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-pine-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            {isSyncing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CloudDownload className="h-3.5 w-3.5" />
            )}
            {campOfflineMode
              ? "Desactivar Modo Offline"
              : "Activar Modo Offline"}
          </button>
        </div>

        {/* User footer */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-stone-900 dark:text-stone-100">
              {user?.nombre_completo}
            </p>
            <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
              {roles.join(" · ")}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Cerrar sesión"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-stone-500 transition hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header (respects iOS Notch / Dynamic Island safe area) */}
        <header className="pt-safe sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/90 bg-surface-light px-4 pb-3 dark:border-stone-800 dark:bg-surface-dark sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile Brand */}
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-600 text-white md:hidden">
              <Tent className="h-4 w-4" />
            </div>

            {/* Active Event Selector */}
            <select
              aria-label="Seleccionar evento activo"
              value={activeEventId ?? ""}
              onChange={(e) =>
                setActiveEventId(e.target.value ? Number(e.target.value) : null)
              }
              className="h-9 max-w-[200px] truncate rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-bold text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100 sm:max-w-xs sm:text-sm"
            >
              {events.length === 0 ? (
                <option value="">Sin eventos activos</option>
              ) : (
                events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.nombre} ({ev.año})
                  </option>
                ))
              )}
            </select>

            {/* Discreet Online / Offline Indicator */}
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200"
              )}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isOnline ? "Online" : "Offline"}
              </span>
            </span>

            {pendingMutationsCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => flushPendingMutations()}
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-200"
              >
                <RefreshCw className="h-3 w-3" />
                Sincronizar ({pendingMutationsCount})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Global Search Cmd+K trigger */}
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              className="flex h-9 items-center gap-2 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-medium text-stone-500 transition hover:border-pine-500/60 hover:text-stone-900 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-400 dark:hover:text-stone-100"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Buscar...</span>
              <kbd className="hidden rounded border border-stone-300 bg-surface-light px-1.5 py-0.5 text-[10px] font-bold text-stone-500 dark:border-stone-700 dark:bg-surface-dark lg:inline-block">
                Ctrl K
              </kbd>
            </button>

            {/* Mobile Offline Camp Mode toggle */}
            <button
              type="button"
              disabled={isSyncing}
              onClick={toggleCampOfflineMode}
              title="Activar / Desactivar Modo Campamento Offline"
              className={cn(
                "flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition md:hidden",
                campOfflineMode
                  ? "border-pine-600 bg-pine-600 text-white"
                  : "border-stone-200 bg-surface-subtle text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
              )}
            >
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5" />
              )}
              <span className="hidden xs:inline">Offline</span>
            </button>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Cambiar modo claro/oscuro"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-surface-subtle text-stone-600 transition hover:text-stone-900 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300 dark:hover:text-white"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            {/* Mobile Logout */}
            <button
              type="button"
              onClick={logout}
              aria-label="Cerrar sesión"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-surface-subtle text-stone-600 md:hidden dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page Container (pb-safe-main ensures scrolled items never hide behind fixed BottomTabBar) */}
        <main className="pb-safe-main mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">
          {children}
        </main>
      </div>

      {/* Floating Layers */}
      <BottomTabBar
        roles={roles}
        activeSection={activeSection}
        onSelect={setActiveSection}
      />
      <FAB actions={fabActions} />
      <GlobalSearchModal />
      <SnackbarHost />
    </div>
  );
}
