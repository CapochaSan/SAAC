import { useEffect, useState } from "react";
import {
  BarChart3,
  Bus,
  CalendarClock,
  Check,
  ChevronDown,
  CloudDownload,
  ExternalLink,
  HeartPulse,
  LogOut,
  Palette,
  RefreshCw,
  Settings,
  Shield,
  Tent,
  Users,
  UsersRound,
  WifiOff,
  X,
} from "lucide-react";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { BRAND_THEMES, getBrandTheme } from "@/lib/themes";
import {
  canAccessHealth,
  canAccessLogistics,
  canManageUsers,
  cn,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";

const SAMI_WEB_URL = (
  (import.meta.env.VITE_SAMI_WEB_URL as string | undefined) ||
  "https://sami.iglesiariodevida.org"
).replace(/\/$/, "");

export interface UnifiedSideMenuProps {
  isDragging?: boolean;
  dragProgress?: number;
}

export function UnifiedSideMenu({
  isDragging = false,
  dragProgress = 0,
}: UnifiedSideMenuProps) {
  const { user, logout } = useAuthStore();
  const roles = useEffectiveRoles();
  const {
    brandTheme,
    setBrandTheme,
    campOfflineMode,
    isOnline,
    pendingMutationsCount,
    lastSyncedAt,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    setCollaboratorsOpen,
    activeSection,
    setActiveSection,
    activeEventId,
    openMyProfile,
  } = useAppStore();
  const { isSyncing, toggleCampOfflineMode, flushPendingMutations } =
    useOfflineSync();
  const { data: events = [] } = useEventsQuery(Boolean(user));

  const [themePickerOpen, setThemePickerOpen] = useState(false);

  const visible = mobileDrawerOpen || isDragging;
  const effectiveProgress = isDragging ? dragProgress : mobileDrawerOpen ? 1 : 0;

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

  if (!visible) return null;

  const currentTheme = getBrandTheme(brandTheme);
  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
  const isGlobalAdmin = canManageUsers(roles);
  const canManageTeam =
    Boolean(activeEvent) &&
    (isGlobalAdmin ||
      activeEvent?.mi_rol === "Admin" ||
      activeEvent?.creado_por_id === user?.id);
  const showGroups = !roles.every((r) => r === "Cocina" || r === "Medico");

  const initials = (user?.nombre_completo || user?.username || "SA")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const navigateTo = (section: typeof activeSection) => {
    setMobileDrawerOpen(false);
    setActiveSection(section);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end md:hidden"
      role="dialog"
      aria-modal={mobileDrawerOpen ? "true" : undefined}
      aria-label="Menú lateral"
    >
      <div
        onClick={() => setMobileDrawerOpen(false)}
        style={{
          opacity: effectiveProgress,
          transition: isDragging
            ? "none"
            : "opacity 240ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
      />

      <aside
        style={{
          transform: `translate3d(${(1 - effectiveProgress) * 100}%, 0, 0)`,
          transition: isDragging
            ? "none"
            : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className="relative z-10 flex h-full w-[85vw] max-w-[320px] flex-col border-l border-[var(--border)] bg-[var(--surface)] pt-[env(safe-area-inset-top)] shadow-none"
      >
        {/* 1. Cabecera fija: avatar, nombre, email y rol */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 pb-3.5 pt-2.5">
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              openMyProfile();
            }}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left transition active:opacity-75"
          >
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.nombre_completo}
                className="h-10 w-10 shrink-0 rounded-full border border-[var(--border)] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pine-600 text-xs font-semibold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold leading-tight text-[var(--text)]">
                {user?.nombre_completo}
              </p>
              <p className="truncate text-[12px] text-[var(--text-muted)]">
                {user?.email}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-medium text-pine-700 dark:text-pine-200">
                {roles[0] ?? "Colaborador"}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Cerrar menú"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] active:bg-black/[0.04]"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* 2. Cuerpo scrolleable */}
        <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Operación del campamento
            </p>

            {canAccessHealth(roles) && (
              <button
                type="button"
                onClick={() => navigateTo("health")}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                  activeSection === "health"
                    ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "text-[var(--text)] active:bg-black/[0.03]"
                )}
              >
                <HeartPulse
                  className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <span className="truncate">Salud y Cocina</span>
              </button>
            )}

            {showGroups && (
              <button
                type="button"
                onClick={() => navigateTo("subgroups")}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                  activeSection === "subgroups"
                    ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "text-[var(--text)] active:bg-black/[0.03]"
                )}
              >
                <UsersRound
                  className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <span className="truncate">Grupos y Habitaciones</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTo("schedule")}
              className={cn(
                "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                activeSection === "schedule"
                  ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                  : "text-[var(--text)] active:bg-black/[0.03]"
              )}
            >
              <CalendarClock
                className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                strokeWidth={1.75}
              />
              <span className="truncate">Cronograma</span>
            </button>

            {canAccessLogistics(roles) && (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo("transport")}
                  className={cn(
                    "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                    activeSection === "transport"
                      ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                      : "text-[var(--text)] active:bg-black/[0.03]"
                  )}
                >
                  <Bus
                    className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">Transporte</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo("reports")}
                  className={cn(
                    "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                    activeSection === "reports"
                      ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                      : "text-[var(--text)] active:bg-black/[0.03]"
                  )}
                >
                  <BarChart3
                    className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                    strokeWidth={1.75}
                  />
                  <span className="truncate">Reportes y Seguro</span>
                </button>
              </>
            )}
          </div>

          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Gestión y equipo
            </p>

            {canManageTeam && (
              <button
                type="button"
                onClick={() => navigateTo("event_settings")}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                  activeSection === "event_settings"
                    ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "text-[var(--text)] active:bg-black/[0.03]"
                )}
              >
                <Tent
                  className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <span className="truncate">Config. Campamento</span>
              </button>
            )}

            {(isGlobalAdmin || canManageTeam) && (
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  if (isGlobalAdmin) {
                    setActiveSection("admin_users");
                  } else {
                    setCollaboratorsOpen(true);
                  }
                }}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                  activeSection === "admin_users"
                    ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "text-[var(--text)] active:bg-black/[0.03]"
                )}
              >
                <Shield
                  className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <span className="truncate">Equipo y Usuarios</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTo("settings")}
              className={cn(
                "flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-[14px] font-medium transition",
                activeSection === "settings"
                  ? "bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                  : "text-[var(--text)] active:bg-black/[0.03]"
              )}
            >
              <Settings
                className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                strokeWidth={1.75}
              />
              <span className="truncate">Configuración General</span>
            </button>
          </div>

          {/* Sección Ecosistema: enlace externo a SAMI */}
          <div className="space-y-0.5">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Ecosistema
            </p>
            <a
              href={SAMI_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-[14px] font-medium text-[var(--text)] transition active:bg-black/[0.03]"
            >
              <span className="flex min-w-0 items-center gap-3">
                <Users
                  className="h-[18px] w-[18px] shrink-0 text-pine-700 dark:text-pine-200"
                  strokeWidth={1.75}
                />
                <span className="truncate">Abrir SAMI</span>
              </span>
              <ExternalLink
                className="h-4 w-4 shrink-0 text-[var(--text-muted)]"
                strokeWidth={1.75}
              />
            </a>
          </div>

          {/* Preferencias */}
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Preferencias
            </p>

            <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50">
              <button
                type="button"
                onClick={() => setThemePickerOpen((v) => !v)}
                aria-expanded={themePickerOpen}
                className="flex min-h-[48px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition active:bg-black/[0.03]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Palette
                    className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                    strokeWidth={1.75}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[var(--text)]">
                      Apariencia / Tema
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {currentTheme.name}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform",
                    themePickerOpen && "rotate-180"
                  )}
                  strokeWidth={1.75}
                />
              </button>

              {themePickerOpen && (
                <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--surface)]">
                  {BRAND_THEMES.map((option) => {
                    const active = option.id === currentTheme.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setBrandTheme(option.id);
                          setThemePickerOpen(false);
                        }}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition active:bg-black/[0.03]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={option.logoSrc}
                            alt={option.name}
                            className="h-6 w-6 shrink-0 rounded-full border border-[var(--border)] object-cover"
                          />
                          <span className="truncate text-[13px] font-medium text-[var(--text)]">
                            {option.name}
                          </span>
                        </div>
                        {active && (
                          <Check
                            className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-200"
                            strokeWidth={2}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  {isSyncing ? (
                    <RefreshCw
                      className="h-[18px] w-[18px] shrink-0 animate-spin text-pine-600"
                      strokeWidth={1.75}
                    />
                  ) : !isOnline ? (
                    <WifiOff
                      className="h-[18px] w-[18px] shrink-0 text-amber-600"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <CloudDownload
                      className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]"
                      strokeWidth={1.75}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[var(--text)]">
                      {isOnline ? "Online · Caché" : "Modo Offline"}
                    </p>
                    <p className="truncate text-[11px] tabular-nums text-[var(--text-muted)]">
                      {isSyncing
                        ? "Sincronizando..."
                        : campOfflineMode
                        ? "Offline guardado"
                        : lastSyncedAt
                        ? `Sinc. ${new Date(lastSyncedAt).toLocaleTimeString(
                            "es-AR",
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}`
                        : "Desactivado"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Activar o desactivar modo offline"
                  aria-checked={campOfflineMode}
                  disabled={isSyncing}
                  onClick={toggleCampOfflineMode}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                    campOfflineMode
                      ? "bg-pine-600"
                      : "bg-stone-300 dark:bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
                      campOfflineMode ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>
              {pendingMutationsCount > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => flushPendingMutations()}
                  className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 text-[12px] font-semibold tabular-nums text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Sincronizar ({pendingMutationsCount})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3. Footer fijo */}
        <div className="border-t border-[var(--border)] px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              logout();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-red-200 bg-transparent text-[13px] font-medium text-red-700 transition active:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:active:bg-red-950/30"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            Cerrar sesión
          </button>
        </div>
      </aside>
    </div>
  );
}
