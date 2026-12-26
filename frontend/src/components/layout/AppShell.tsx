import { useCallback, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Bus,
  Check,
  ChevronDown,
  ClipboardCheck,
  CloudDownload,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tent,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  BottomTabBar,
  getNavItemsForRoles,
} from "@/components/layout/BottomTabBar";
import { GlobalSearchModal } from "@/components/layout/GlobalSearchModal";
import { UnifiedSideMenu } from "@/components/layout/UnifiedSideMenu";
import {
  ActionBottomSheet,
  type ActionSheetItem,
} from "@/components/mobile/ActionBottomSheet";
import { PullToRefresh } from "@/components/mobile/PullToRefresh";
import { useEdgeSwipeDrawer } from "@/hooks/useEdgeSwipeDrawer";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { FAB, type FABAction } from "@/components/ui/FAB";
import { SnackbarHost } from "@/components/ui/SnackbarHost";
import { ThemeSelectorMenu } from "@/components/ui/ThemeSelectorMenu";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import {
  canAccessFinance,
  canAccessLogistics,
  canManageSubgroups,
  canManageUsers,
  cn,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import type { EventDTO } from "@/types/saac";

interface AppShellProps {
  children: ReactNode;
}

function isArchived(ev: EventDTO): boolean {
  return ev.status === "ARCHIVED" || !ev.activo;
}

export function AppShell({ children }: AppShellProps) {
  const { user, logout, isOfflineSession } = useAuthStore();
  const roles = useEffectiveRoles();
  const navItems = getNavItemsForRoles(roles);

  const {
    theme,
    toggleTheme,
    activeSection,
    setActiveSection,
    activeEventId,
    setActiveEventId,
    showArchivedEvents,
    setShowArchivedEvents,
    campOfflineMode,
    isOnline,
    pendingMutationsCount,
    setGlobalSearchOpen,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    setCreateEventOpen,
    setCollaboratorsOpen,
    openQuickPayment,
    setQuickExpenseOpen,
    setQuickEnrollOpen,
    triggerNewSubgroupModal,
    openMyProfile,
  } = useAppStore();
  const mobilePagerMode = useAppStore((s) => s.mobilePagerCount > 0);

  const { data: events = [] } = useEventsQuery(Boolean(user));
  const { isSyncing, toggleCampOfflineMode, flushPendingMutations } =
    useOfflineSync();
  const queryClient = useQueryClient();

  const [campSwitcherOpen, setCampSwitcherOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);

  const handlePullRefresh = useCallback(async () => {
    await queryClient.invalidateQueries();
    await queryClient.refetchQueries({ type: "active" });
  }, [queryClient]);

  const edgeDrawer = useEdgeSwipeDrawer({
    isOpen: mobileDrawerOpen,
    onOpen: () => setMobileDrawerOpen(true),
    onClose: () => setMobileDrawerOpen(false),
    disabled: campSwitcherOpen || quickActionsOpen,
  });

  const activeEvents = events.filter((e) => !isArchived(e));
  const archivedEvents = events.filter(isArchived);
  const selectorEvents = showArchivedEvents ? archivedEvents : activeEvents;

  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
  const canManageTeam =
    Boolean(activeEvent) &&
    (canManageUsers(roles) ||
      activeEvent?.mi_rol === "Admin" ||
      activeEvent?.creado_por_id === user?.id);

  // Quick actions for the mobile central "+" bottom-bar button (100% Lucide icons, zero emojis)
  const mobileQuickActions: ActionSheetItem[] = [
    {
      id: "qa-enroll",
      label: "Inscribir participante",
      description: "Sumar una persona al campamento activo",
      icon: UserPlus,
      tone: "pine",
      disabled: !activeEventId,
      onClick: () => setQuickEnrollOpen(true),
    },
    ...(canAccessFinance(roles)
      ? [
          {
            id: "qa-income",
            label: "Registrar cobro (Ingreso)",
            description: "Pagos directos, ventas u ofrendas",
            icon: ArrowDownLeft,
            tone: "pine" as const,
            disabled: !activeEventId,
            onClick: () => openQuickPayment(-1),
          },
          {
            id: "qa-expense",
            label: "Cargar egreso / gasto",
            description: "Registrar salida de caja del campamento",
            icon: ArrowUpRight,
            tone: "terracotta" as const,
            disabled: !activeEventId,
            onClick: () => setQuickExpenseOpen(true),
          },
        ]
      : []),
    ...(canAccessLogistics(roles)
      ? [
          {
            id: "qa-bus-rollcall",
            label: "Pase de lista transporte",
            description: "Controlar embarque IDA y VUELTA",
            icon: ClipboardCheck,
            tone: "default" as const,
            disabled: !activeEventId,
            onClick: () => setActiveSection("transport"),
          },
        ]
      : []),
  ];

  // Dynamic Contextual FAB actions per active section (Desktop only, zero emojis)
  const fabActions: FABAction[] = [];
  if (activeSection === "dashboard") {
    fabActions.push({
      id: "fab-create-camp",
      label: "Crear Nuevo Campamento",
      icon: <Sparkles className="h-4 w-4" strokeWidth={1.75} />,
      tone: "pine",
      onClick: () => setCreateEventOpen(true),
    });
  } else if (activeSection === "finance") {
    if (canAccessFinance(roles)) {
      fabActions.push({
        id: "fab-register-income",
        label: "Registrar Cobro (Ingreso)",
        icon: <ArrowDownLeft className="h-4 w-4" strokeWidth={1.75} />,
        tone: "pine",
        onClick: () => openQuickPayment(-1),
      });
      fabActions.push({
        id: "fab-register-expense",
        label: "Registrar Gasto (Egreso)",
        icon: <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />,
        tone: "terracotta",
        onClick: () => setQuickExpenseOpen(true),
      });
    }
  } else if (activeSection === "subgroups") {
    if (canManageSubgroups(roles)) {
      fabActions.push({
        id: "fab-create-subgroup",
        label: "Crear Sub-grupo",
        icon: <Plus className="h-4 w-4" strokeWidth={1.75} />,
        tone: "pine",
        onClick: () => triggerNewSubgroupModal(),
      });
    }
  } else if (
    activeSection === "campers" ||
    activeSection === "health" ||
    activeSection === "transport"
  ) {
    fabActions.push({
      id: "fab-enroll-participant",
      label: "Inscribir Participante",
      icon: <UserPlus className="h-4 w-4" strokeWidth={1.75} />,
      tone: "pine",
      onClick: () => setQuickEnrollOpen(true),
    });
    if (canAccessLogistics(roles)) {
      fabActions.push({
        id: "fab-bus-rollcall",
        label: "Pase de Lista Colectivo",
        icon: <Bus className="h-4 w-4" strokeWidth={1.75} />,
        tone: "neutral",
        onClick: () => setActiveSection("transport"),
      });
    }
  } else {
    fabActions.push({
      id: "fab-create-camp-fallback",
      label: "Crear Nuevo Campamento",
      icon: <Sparkles className="h-4 w-4" strokeWidth={1.75} />,
      tone: "pine",
      onClick: () => setCreateEventOpen(true),
    });
  }

  return (
    <div className="flex min-h-screen bg-canvas-light text-stone-900 dark:bg-canvas-dark dark:text-stone-100">
      {/* Desktop Left Sidebar (100% Solid & Sticky Full-Viewport Height so Offline Card & User NEVER disappear on tall pages!) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-stone-200/90 bg-surface-light px-4 py-5 dark:border-stone-800 dark:bg-surface-dark md:flex">
        <div className="mb-6 px-2">
          <BrandLogo variant="sidebar" />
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

          {canManageTeam && (
            <button
              type="button"
              onClick={() => setActiveSection("event_settings")}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                activeSection === "event_settings"
                  ? "bg-pine-600 text-white"
                  : "text-stone-600 hover:bg-surface-subtle hover:text-stone-900 dark:text-stone-400 dark:hover:bg-surface-darkSubtle dark:hover:text-stone-100"
              )}
            >
              <Tent className="h-4 w-4 shrink-0" />
              <span className="truncate">Config. Campamento</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSection("settings")}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
              activeSection === "settings"
                ? "bg-pine-600 text-white"
                : "text-stone-600 hover:bg-surface-subtle hover:text-stone-900 dark:text-stone-400 dark:hover:bg-surface-darkSubtle dark:hover:text-stone-100"
            )}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="truncate">Configuración</span>
          </button>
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
          <button
            type="button"
            onClick={openMyProfile}
            title="Ver mi perfil"
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl p-1 text-left transition hover:bg-surface-subtle dark:hover:bg-surface-darkSubtle"
          >
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.nombre_completo}
                className="h-8 w-8 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine-600 text-[11px] font-bold text-white">
                {(user?.nombre_completo ?? "U").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-stone-900 dark:text-stone-100">
                {user?.nombre_completo}
              </p>
              <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                {roles.join(" · ")}
              </p>
            </div>
          </button>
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
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Mobile Header (anchored at top:0, absorbing safe-area-inset-top as padding-top) */}
        <header className="ios-header-safe flex flex-col justify-end border-b border-[var(--border)] px-3 md:hidden">
          <div className="flex h-[52px] w-full items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <BrandLogo variant="compact" className="h-6 w-6 shrink-0" />
            <button
              type="button"
              onClick={() => setCampSwitcherOpen(true)}
              aria-label="Cambiar campamento"
              className="flex min-h-[44px] min-w-0 items-center gap-1.5 text-left"
            >
              <span className="truncate text-[14px] font-semibold text-[var(--text)]">
                {activeEvent
                  ? activeEvent.nombre
                  : showArchivedEvents
                  ? "Archivados"
                  : "Seleccionar campamento"}
              </span>
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                strokeWidth={1.75}
              />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Offline</span>
              </span>
            )}
            {pendingMutationsCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => flushPendingMutations()}
                aria-label="Sincronizar cambios pendientes"
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-amber-500/15 px-2 text-[11px] font-semibold tabular-nums text-amber-800 dark:text-amber-200"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{pendingMutationsCount}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              aria-label="Buscar participantes"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-muted)] transition active:bg-black/[0.04]"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
          </div>
          </div>
        </header>

        {/* Desktop Header */}
        <header className="pt-safe sticky top-0 z-20 hidden items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)]/90 px-6 pb-3 backdrop-blur-md md:flex">
          <div className="flex min-w-0 items-center gap-2">
            {/* Active / Archived Event Selector */}
            <select
              aria-label="Seleccionar campamento activo"
              value={activeEventId ?? ""}
              onChange={(e) =>
                setActiveEventId(e.target.value ? Number(e.target.value) : null)
              }
              className="h-9 max-w-xs truncate rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--text)] focus:border-pine-500 focus:outline-none"
            >
              {selectorEvents.length === 0 ? (
                <option value="">
                  {showArchivedEvents
                    ? "Sin archivados"
                    : "Sin campamentos activos"}
                </option>
              ) : (
                selectorEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.nombre} ({ev.año})
                  </option>
                ))
              )}
            </select>

            {/* Archived toggle filter when archived events exist */}
            {archivedEvents.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showArchivedEvents;
                  setShowArchivedEvents(next);
                  const list = next ? archivedEvents : activeEvents;
                  if (list.length > 0) {
                    setActiveEventId(list[0].id);
                  }
                }}
                title={
                  showArchivedEvents
                    ? "Volver a campamentos activos"
                    : "Ver campamentos archivados"
                }
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition tabular-nums",
                  showArchivedEvents
                    ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                )}
              >
                <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  {showArchivedEvents
                    ? "Archivados"
                    : `Archivo (${archivedEvents.length})`}
                </span>
              </button>
            )}

            {/* 1-Click Create Camp button */}
            <button
              type="button"
              onClick={() => setCreateEventOpen(true)}
              title="Crear nuevo campamento"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-pine-600 px-3 text-xs font-semibold text-white transition hover:bg-pine-700"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden lg:inline">Nuevo Campa</span>
            </button>

            {/* Manage Collaborators & Settings buttons */}
            {canManageTeam && (
              <>
                <button
                  type="button"
                  onClick={() => setCollaboratorsOpen(true)}
                  title="Gestionar equipo y colaboradores del campamento"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500/60"
                >
                  <Users
                    className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400"
                    strokeWidth={1.75}
                  />
                  <span className="hidden lg:inline">Equipo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSection("event_settings")}
                  title="Configuración del campamento"
                  aria-label="Configuración del campamento"
                  className={cn(
                    "inline-flex h-9 w-9 items-center justify-center rounded-xl border transition",
                    activeSection === "event_settings"
                      ? "border-pine-600 bg-pine-600 text-white"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-pine-500/60 hover:text-[var(--text)]"
                  )}
                >
                  <Tent className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </>
            )}

            {/* Discreet Online / Offline Indicator */}
            <span
              className={cn(
                "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold lg:inline-flex",
                isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-200"
              )}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>{isOnline ? "Online" : "Offline"}</span>
            </span>

            {pendingMutationsCount > 0 && isOnline && (
              <button
                type="button"
                onClick={() => flushPendingMutations()}
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold tabular-nums text-amber-900 hover:bg-amber-200 dark:bg-amber-900/50 dark:text-amber-200"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                <span>Sincronizar ({pendingMutationsCount})</span>
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Global Search Cmd+K trigger */}
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              aria-label="Buscar participantes"
              className="flex h-9 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-muted)] transition hover:border-pine-500/60 hover:text-[var(--text)]"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
              <span>Buscar...</span>
              <kbd className="hidden rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)] lg:inline-block">
                Ctrl K
              </kbd>
            </button>

            {/* Theme Selector & Quick Light/Dark Toggle */}
            <ThemeSelectorMenu />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Cambiar modo claro/oscuro"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition hover:text-[var(--text)]"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Sun className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main
          className={cn(
            "mx-auto w-full max-w-7xl flex-1 sm:px-6 md:py-5",
            mobilePagerMode
              ? "max-md:overflow-hidden max-md:p-0 max-md:pb-0 md:ios-main-bottom-space"
              : "ios-main-bottom-space px-4 py-3"
          )}
        >
          {isOfflineSession && (
            <div
              className={cn(
                "mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100",
                mobilePagerMode && "max-md:mx-4 max-md:mt-2 max-md:mb-2"
              )}
            >
              <div className="flex items-center gap-2">
                <WifiOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>
                  <strong>Sesión sin conexión:</strong> estás viendo y guardando
                  cambios localmente
                  {pendingMutationsCount > 0
                    ? ` (${pendingMutationsCount} pendiente${pendingMutationsCount === 1 ? "" : "s"} de sincronizar)`
                    : ""}
                  .
                </span>
              </div>
              <button
                type="button"
                disabled={!isOnline}
                onClick={logout}
                className="rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
              >
                {isOnline
                  ? "Iniciar sesión y sincronizar"
                  : "Esperando señal..."}
              </button>
            </div>
          )}
          <PullToRefresh
            onRefresh={handlePullRefresh}
            disabled={mobileDrawerOpen || campSwitcherOpen || quickActionsOpen}
          >
            {children}
          </PullToRefresh>
        </main>
      </div>

      {/* Floating Layers */}
      <BottomTabBar
        roles={roles}
        activeSection={activeSection}
        onSelect={setActiveSection}
        onOpenQuickActions={() => setQuickActionsOpen(true)}
        onOpenDrawer={() => setMobileDrawerOpen(true)}
        campOfflineMode={campOfflineMode}
      />
      <UnifiedSideMenu
        isDragging={edgeDrawer.isDragging}
        dragProgress={edgeDrawer.dragProgress}
      />
      <FAB actions={fabActions} />

      {/* Mobile Central Quick Actions Bottom Sheet */}
      <ActionBottomSheet
        open={quickActionsOpen}
        onClose={() => setQuickActionsOpen(false)}
        title="Acciones rápidas"
        actions={mobileQuickActions}
      />

      {/* Mobile Camp Switcher Bottom Sheet */}
      <BottomSheet
        open={campSwitcherOpen}
        onClose={() => setCampSwitcherOpen(false)}
        title="Campamentos"
        subtitle="Seleccioná el evento activo, consultá el archivo o creá uno nuevo"
      >
        <div className="space-y-4">
          {activeEvents.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Activos
              </p>
              <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                {activeEvents.map((ev) => {
                  const selected = ev.id === activeEventId;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setShowArchivedEvents(false);
                        setActiveEventId(ev.id);
                        setCampSwitcherOpen(false);
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition active:bg-black/[0.03]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-[var(--text)]">
                          {ev.nombre}
                        </p>
                        <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
                          {ev.año}
                          {ev.ubicacion ? ` · ${ev.ubicacion}` : ""}
                        </p>
                      </div>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400"
                          strokeWidth={2}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {archivedEvents.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
                Archivo ({archivedEvents.length})
              </p>
              <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                {archivedEvents.map((ev) => {
                  const selected = ev.id === activeEventId;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        setShowArchivedEvents(true);
                        setActiveEventId(ev.id);
                        setCampSwitcherOpen(false);
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition active:bg-black/[0.03]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-[var(--text)]">
                          {ev.nombre}
                        </p>
                        <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
                          {ev.año} · Archivado
                        </p>
                      </div>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400"
                          strokeWidth={2}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setCampSwitcherOpen(false);
              setCreateEventOpen(true);
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-pine-600 px-4 text-[13px] font-semibold text-white transition hover:bg-pine-700"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Nuevo Campamento
          </button>
        </div>
      </BottomSheet>

      <GlobalSearchModal />
      <SnackbarHost />
    </div>
  );
}
