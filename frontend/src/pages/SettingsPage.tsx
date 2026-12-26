import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Check,
  CheckCircle2,
  Link2,
  Loader2,
  Palette,
  RefreshCw,
  Settings,
  Tent,
  User,
  XCircle,
} from "lucide-react";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatDateAR } from "@/lib/format";
import { BRAND_THEMES, getBrandTheme } from "@/lib/themes";
import { SAAC_CODENAME, SAAC_VERSION, SAAC_VERSION_LABEL } from "@/lib/version";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import type { SamiHealthResponseDTO } from "@/types/saac";

function getInitials(name?: string | null): string {
  if (!name) return "US";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "US";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SettingsPage() {
  const { user } = useAuthStore();
  const roles = useEffectiveRoles();
  const {
    brandTheme,
    setBrandTheme,
    activeEventId,
    setActiveEventId,
    setActiveSection,
    showArchivedEvents,
    setShowArchivedEvents,
    campOfflineMode,
    settingsTab: activeTab,
    setSettingsTab: setActiveTab,
  } = useAppStore();

  const { data: events = [] } = useEventsQuery(Boolean(user));
  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
  const archivedEvents = events.filter(
    (e) => e.status === "ARCHIVED" || !e.activo
  );

  const [healthLoading, setHealthLoading] = useState(false);
  const [health, setHealth] = useState<SamiHealthResponseDTO | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await saacApi.getSamiHealth();
      setHealth(res);
    } catch (err) {
      setHealthError(
        err instanceof Error
          ? err.message
          : "No se pudo verificar el estado de integración con SAMI."
      );
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "sami" && !health && !healthLoading) {
      void checkHealth();
    }
  }, [activeTab, health, healthLoading, checkHealth]);

  const currentTheme = getBrandTheme(brandTheme);

  return (
    <div>
      <SwipeableTabPager
        ariaLabel="Secciones de configuración de SAAC"
        activeTabId={activeTab}
        onTabChange={setActiveTab}
        headerSlot={
          <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
            <MobilePageHeader title="Configuración" />

            <div className="hidden md:block">
              <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                <Settings className="h-5 w-5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                Configuración de SAAC
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Identidad visual, cuenta personal, integración SAMI y estado del
                sistema
              </p>
            </div>
          </div>
        }
        tabs={[
          {
            id: "apariencia",
            label: "Apariencia",
            icon: <Palette className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <Card className="space-y-3.5 p-3.5 md:space-y-4 md:p-5">
          <div>
            <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
              Identidad Visual · Iglesia Río de Vida (Río II)
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Elegí el tema visual de la aplicación. El logo, los colores y el
              contraste se actualizan en vivo y quedan guardados en este
              dispositivo.
            </p>
          </div>

          {/* Mobile compact 2×3 theme grid (< md) */}
          <div className="grid grid-cols-2 gap-2.5 md:hidden">
            {BRAND_THEMES.map((option) => {
              const active = option.id === currentTheme.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setBrandTheme(option.id)}
                  aria-pressed={active}
                  className={cn(
                    "relative rounded-xl p-3 text-left transition-colors",
                    active
                      ? "border-2 border-[var(--primary)] bg-[var(--primary-soft)]/70"
                      : "border border-[var(--border)] bg-[var(--surface)]"
                  )}
                >
                  {active && (
                    <span className="absolute right-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--primary)] text-white">
                      <Check className="h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
                    </span>
                  )}

                  <div className="flex items-center justify-between gap-1.5 pr-6">
                    <img
                      src={option.logoSrc}
                      alt={option.name}
                      className="h-7 w-7 shrink-0 rounded-full border border-[var(--border)] object-cover"
                    />
                    <div className="flex shrink-0 items-center gap-1">
                      {option.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3.5 w-3.5 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>

                  <p className="mt-2 truncate text-[13px] font-semibold leading-tight text-[var(--text)]">
                    {option.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {option.isDark ? "Modo Oscuro" : "Modo Claro"}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Desktop theme grid (>= md): intact */}
          <div className="hidden grid-cols-1 gap-3 sm:grid-cols-2 md:grid lg:grid-cols-3">
            {BRAND_THEMES.map((option) => {
              const active = option.id === currentTheme.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setBrandTheme(option.id)}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition",
                    active
                      ? "border-pine-600 bg-pine-50/60 dark:border-pine-500 dark:bg-pine-950/35"
                      : "border-stone-200 bg-surface-light hover:border-stone-300 dark:border-stone-800 dark:bg-surface-darkSubtle dark:hover:border-stone-700"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={option.logoSrc}
                        alt={option.name}
                        className="h-11 w-11 shrink-0 rounded-full border border-stone-200/80 object-cover dark:border-stone-700"
                      />
                      <div>
                        <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {option.name}
                        </p>
                        <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                          {option.isDark ? "Modo Oscuro" : "Modo Claro"}
                        </span>
                      </div>
                    </div>

                    {active && (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-pine-600 text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    {option.description}
                  </p>

                  <div className="flex items-center gap-1.5 pt-1">
                    {option.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="h-4 w-7 rounded-md border border-stone-300/70 dark:border-stone-700"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
            ),
          },
          {
            id: "cuenta",
            label: "Mi Cuenta",
            icon: <User className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-4">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.nombre_completo}
                className="h-16 w-16 rounded-full border border-stone-200 object-cover dark:border-stone-700"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-pine-600 text-lg font-extrabold text-white">
                {getInitials(user?.nombre_completo)}
              </div>
            )}
            <div>
              <h3 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                {user?.nombre_completo ?? "Usuario"}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {user?.email} · @{user?.username}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {roles.map((r) => (
                  <StatusBadge key={r} label={r} variant="pine" />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-stone-200/80 pt-4 text-xs dark:border-stone-800 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
              <p className="font-semibold text-stone-500">Tema activo</p>
              <p className="mt-1 font-bold text-stone-900 dark:text-stone-100">
                {currentTheme.name}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
              <p className="font-semibold text-stone-500">
                Modo Campamento Offline
              </p>
              <p className="mt-1 font-bold text-stone-900 dark:text-stone-100">
                {campOfflineMode ? "Activado" : "Desactivado"}
              </p>
            </div>
          </div>
        </Card>
            ),
          },
          {
            id: "sami",
            label: "Integración SAMI",
            icon: <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                Estado de Integración SAMI ↔ SAAC
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Verificación servidor-a-servidor (las credenciales se mantienen
                protegidas en el backend).
              </p>
            </div>

            <button
              type="button"
              disabled={healthLoading}
              onClick={() => void checkHealth()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-semibold text-stone-700 transition hover:border-pine-500 disabled:opacity-50 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200"
            >
              {healthLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Verificar conexión
            </button>
          </div>

          {healthError ? (
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {healthError}
            </div>
          ) : health ? (
            <div className="space-y-3">
              <div
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-4 text-xs",
                  health.reachable
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
                )}
              >
                {health.reachable ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div className="space-y-1">
                  <p className="font-bold">{health.message}</p>
                  <p className="opacity-80">
                    Servidor SAMI: {health.samiUrl ?? "No configurado"}
                    {health.latencyMs !== null &&
                    health.latencyMs !== undefined
                      ? ` · Latencia: ${health.latencyMs} ms`
                      : ""}
                  </p>
                  <p className="text-[11px] opacity-75">
                    Última verificación:{" "}
                    {new Date(health.checkedAt).toLocaleString("es-AR")}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-surface-subtle p-4 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="mb-2 font-bold text-stone-800 dark:text-stone-200">
                  Endpoints de Integración Activos (Fase 1)
                </p>
                <ul className="space-y-1 font-mono text-[11px] text-stone-600 dark:text-stone-400">
                  <li>GET /api/v1/integracion/saac/personas (SAMI)</li>
                  <li>POST /api/v1/integracion/saac/visitantes (SAMI)</li>
                  <li>
                    GET /api/v1/events/&#123;event_id&#125;/sami-candidates
                    (SAAC)
                  </li>
                  <li>
                    POST /api/v1/events/&#123;event_id&#125;/sync-visitantes-to-sami
                    (SAAC)
                  </li>
                </ul>
              </div>
            </div>
          ) : null}
        </Card>
            ),
          },
          {
            id: "sistema",
            label: "Sistema",
            icon: <Tent className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
              <Tent className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              Campamento Activo
            </h3>
            {activeEvent ? (
              <div className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
                <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {activeEvent.nombre} ({activeEvent.año})
                </p>
                <p>
                  Fechas: {formatDateAR(activeEvent.fecha_inicio)} al{" "}
                  {formatDateAR(activeEvent.fecha_fin)}
                </p>
                {activeEvent.ubicacion && (
                  <p>Predio: {activeEvent.ubicacion}</p>
                )}
                <button
                  type="button"
                  onClick={() => setActiveSection("event_settings")}
                  className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 text-xs font-bold text-white transition hover:bg-pine-700"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Ir a Config. Campamento
                </button>
              </div>
            ) : (
              <p className="text-xs text-stone-500">
                No hay ningún campamento seleccionado actualmente.
              </p>
            )}
          </Card>

          <Card className="space-y-3 p-5">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
              <Archive className="h-4 w-4 text-stone-500" />
              Archivo Histórico ({archivedEvents.length})
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Alterná el selector superior entre campamentos activos y
              archivados para consultar ediciones anteriores.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowArchivedEvents(!showArchivedEvents)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-semibold text-stone-700 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200"
              >
                {showArchivedEvents
                  ? "Ver Campamentos Activos"
                  : "Ver Campamentos Archivados"}
              </button>
              {archivedEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowArchivedEvents(true);
                    setActiveEventId(archivedEvents[0].id);
                    setActiveSection("dashboard");
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-200 px-3.5 text-xs font-semibold text-stone-700 hover:bg-surface-subtle dark:border-stone-700 dark:text-stone-200"
                >
                  Abrir último archivado
                </button>
              )}
            </div>
          </Card>

          <Card className="space-y-2.5 p-5 md:col-span-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
              <Settings className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              Versión y Estado de la Plataforma
            </h3>
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Versión
                </p>
                <p className="mt-0.5 font-semibold tabular-nums text-[var(--text-primary)]">
                  {SAAC_VERSION_LABEL}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Arquitectura
                </p>
                <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                  PWA Offline-First · IndexedDB
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3.5 py-2.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                  Organización
                </p>
                <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                  Iglesia Río de Vida · Río II
                </p>
              </div>
            </div>
          </Card>
        </div>
            ),
          },
        ]}
      />

      <footer className="mt-8 border-t border-[var(--border)] pb-[calc(88px+env(safe-area-inset-bottom))] pt-4 text-center text-[13px] text-[var(--text-muted)] md:pb-6">
        <p className="font-medium tabular-nums">
          SAAC v{SAAC_VERSION} · &ldquo;{SAAC_CODENAME}&rdquo;
        </p>
        <p className="mt-0.5 text-[12px] opacity-85">
          Iglesia Cristiana Evangélica Río de Vida · Río II
        </p>
      </footer>
    </div>
  );
}
