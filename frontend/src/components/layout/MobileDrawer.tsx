import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Bus,
  CloudDownload,
  HeartPulse,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import {
  canAccessHealth,
  canAccessLogistics,
  canManageUsers,
  cn,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";

export function MobileDrawer() {
  const { user, logout } = useAuthStore();
  const roles = useEffectiveRoles();
  const {
    theme,
    toggleTheme,
    campOfflineMode,
    lastSyncedAt,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    setCreateEventOpen,
    setCollaboratorsOpen,
    setActiveSection,
    activeEventId,
  } = useAppStore();
  const { isSyncing, toggleCampOfflineMode } = useOfflineSync();

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

  const isGlobalAdmin = canManageUsers(roles);
  const initials = (user?.nombre_completo || user?.username || "SA")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <AnimatePresence>
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menú lateral de usuario"
        >
          {/* Translucent Glassmorphism Backdrop (allowed exclusively on floating overlays) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-stone-950/45 backdrop-blur-md"
          />

          {/* Slide-over Drawer Panel */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className="pt-safe pb-safe relative z-10 flex h-full w-[84vw] max-w-xs flex-col border-l border-stone-200/80 bg-surface-light/95 px-5 shadow-2xl backdrop-blur-xl dark:border-stone-800/90 dark:bg-surface-dark/95"
          >
            {/* Header with Close button */}
            <div className="flex items-center justify-between border-b border-stone-200 pb-4 pt-2 dark:border-stone-800">
              <span className="text-xs font-extrabold uppercase tracking-wider text-pine-700 dark:text-pine-400">
                Menú SAAC
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* User Profile Card (Google Avatar + Name + Email) */}
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.nombre_completo}
                  className="h-12 w-12 shrink-0 rounded-full border-2 border-pine-500/40 object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-pine-600 text-sm font-extrabold text-white">
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-stone-900 dark:text-stone-100">
                  {user?.nombre_completo}
                </p>
                <p className="truncate text-xs text-stone-500 dark:text-stone-400">
                  {user?.email}
                </p>
                <p className="mt-0.5 truncate text-[10px] font-bold uppercase tracking-wide text-pine-700 dark:text-pine-400">
                  {roles.join(" · ") || "Colaborador"}
                </p>
              </div>
            </div>

            {/* Scrollable Controls */}
            <div className="mt-4 flex-1 space-y-3 overflow-y-auto pb-4">
              {/* Camp Quick Actions */}
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Campamentos
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setCreateEventOpen(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-800 transition hover:border-pine-500/60 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-100"
                >
                  <Plus className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                  Crear Nuevo Campamento
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setActiveSection("settings");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-800 transition hover:border-pine-500/60 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-100"
                >
                  <Settings className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                  Configuración y Tema
                </button>

                {activeEventId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setCollaboratorsOpen(true);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-800 transition hover:border-pine-500/60 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-100"
                    >
                      <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                      Gestionar Equipo del Campamento
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setActiveSection("event_settings");
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-800 transition hover:border-pine-500/60 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-100"
                    >
                      <Settings className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                      Configuración del Campamento
                    </button>
                  </>
                )}
              </div>

              {/* Offline Mode Switch */}
              <div className="rounded-2xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isSyncing ? (
                      <RefreshCw className="h-4 w-4 animate-spin text-pine-600" />
                    ) : (
                      <CloudDownload className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                    )}
                    <div>
                      <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Modo Campamento Offline
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {isSyncing
                          ? "Sincronizando datos..."
                          : campOfflineMode
                          ? "Activo · Listo sin señal"
                          : "Desactivado"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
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
                        "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                        campOfflineMode ? "translate-x-6" : "translate-x-1"
                      )}
                    />
                  </button>
                </div>
                {lastSyncedAt && (
                  <p className="mt-2 text-[10px] text-stone-400">
                    Última sinc.:{" "}
                    {new Date(lastSyncedAt).toLocaleTimeString("es-AR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                )}
              </div>

              {/* Theme Switch */}
              <div className="flex items-center justify-between rounded-2xl border border-stone-200 bg-surface-subtle px-3.5 py-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <div className="flex items-center gap-2.5">
                  {theme === "light" ? (
                    <Sun className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Moon className="h-4 w-4 text-pine-400" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      Apariencia
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {theme === "light" ? "Modo Claro" : "Modo Oscuro"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={theme === "dark"}
                  onClick={toggleTheme}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                    theme === "dark"
                      ? "bg-pine-600"
                      : "bg-stone-300 dark:bg-stone-700"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                      theme === "dark" ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>

              {/* Quick Navigation Links for Mobile */}
              <div className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Secciones
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setActiveSection("campers");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  <UserCheck className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                  Campamentistas
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setActiveSection("subgroups");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                  Grupos (Equipos y Piezas)
                </button>

                {canAccessHealth(roles) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      setActiveSection("health");
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                  >
                    <HeartPulse className="h-4 w-4 text-terracotta-500" />
                    Salud y Cocina
                  </button>
                )}

                {canAccessLogistics(roles) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setActiveSection("transport");
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                    >
                      <Bus className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                      Colectivo
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileDrawerOpen(false);
                        setActiveSection("reports");
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                    >
                      <BarChart3 className="h-4 w-4 text-terracotta-500" />
                      Reportes
                    </button>
                  </>
                )}

                {isGlobalAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      setActiveSection("admin_users");
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-200"
                  >
                    <ShieldCheck className="h-4 w-4 text-stone-500" />
                    Administración de Usuarios
                  </button>
                )}
              </div>
            </div>

            {/* Prominent Logout Button */}
            <div className="border-t border-stone-200 pt-3 pb-2 dark:border-stone-800">
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  logout();
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-600 text-xs font-bold text-white transition hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                Cerrar Sesión
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
