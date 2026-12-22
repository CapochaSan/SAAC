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
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatDateAR } from "@/lib/format";
import { BRAND_THEMES, getBrandTheme } from "@/lib/themes";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import type { SamiHealthResponseDTO } from "@/types/saac";

type SettingsTab = "apariencia" | "cuenta" | "sami" | "sistema";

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
  } = useAppStore();

  const { data: events = [] } = useEventsQuery(Boolean(user));
  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
  const archivedEvents = events.filter(
    (e) => e.status === "ARCHIVED" || !e.activo
  );

  const [activeTab, setActiveTab] = useState<SettingsTab>("apariencia");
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
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
          <Settings className="h-5 w-5 text-pine-600 dark:text-pine-400" />
          Configuración de SAAC
        </h2>
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Identidad visual, cuenta personal, integración SAMI y estado del
          sistema
        </p>
      </div>

      {/* SAMI-style Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-800 dark:bg-surface-darkSubtle">
        {(
          [
            { id: "apariencia", label: "Apariencia y Tema", icon: Palette },
            { id: "cuenta", label: "Mi Cuenta", icon: User },
            { id: "sami", label: "Integración SAMI", icon: Link2 },
            { id: "sistema", label: "Sistema / Campamento", icon: Tent },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition sm:flex-none",
                activeTab === tab.id
                  ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                  : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Apariencia y Tema */}
      {activeTab === "apariencia" && (
        <Card className="space-y-4 p-5">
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
      )}

      {/* Tab 2: Mi Cuenta */}
      {activeTab === "cuenta" && (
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
      )}

      {/* Tab 3: Integración SAMI */}
      {activeTab === "sami" && (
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
      )}

      {/* Tab 4: Sistema / Campamento activo */}
      {activeTab === "sistema" && (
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
        </div>
      )}
    </div>
  );
}
