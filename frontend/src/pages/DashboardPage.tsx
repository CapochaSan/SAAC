import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  HeartPulse,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";
import { CompactStatRow } from "@/components/mobile/CompactStatRow";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { BentoItem } from "@/components/ui/BentoItem";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useEventEnrollmentsQuery,
  useFinancialSummaryQuery,
  useKitchenSummaryQuery,
  useSubgroupsQuery,
  useTransportRosterQuery,
} from "@/hooks/useSaacQueries";
import { formatARS, formatPercent, toNumber } from "@/lib/format";
import {
  canAccessFinance,
  canAccessHealth,
  canAccessLogistics,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";

interface DonutSegment {
  key: string;
  label: string;
  count: number;
  color: string;
}

function InteractivePaymentDonut({
  distribution,
}: {
  distribution: Record<string, number>;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const segments: DonutSegment[] = [
    {
      key: "COMPLETAMENTE_PAGO",
      label: "Completamente Pago",
      count: distribution.COMPLETAMENTE_PAGO ?? 0,
      color: "#1F5E4B",
    },
    {
      key: "PARCIALMENTE_PAGO",
      label: "Parcialmente Pago",
      count: distribution.PARCIALMENTE_PAGO ?? 0,
      color: "#D97706",
    },
    {
      key: "SIN_SALDO_A_FAVOR",
      label: "Sin Saldo a Favor",
      count: distribution.SIN_SALDO_A_FAVOR ?? 0,
      color: "#DC2626",
    },
  ];

  const total = segments.reduce((sum, s) => sum + s.count, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  const activeSeg = segments.find((s) => s.key === hoveredKey);

  return (
    <div className="flex flex-col items-center gap-4 md:flex-row">
      <div className="relative h-[148px] w-[148px] shrink-0 md:h-32 md:w-32">
        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
          <circle
            cx="55"
            cy="55"
            r={radius}
            fill="none"
            strokeWidth="14"
            className="stroke-stone-100 dark:stroke-stone-800"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count === 0) return null;
              const fraction = seg.count / total;
              const dash = fraction * circumference;
              const offset = -accumulated * circumference;
              accumulated += fraction;
              const isHovered = hoveredKey === seg.key;
              return (
                <circle
                  key={seg.key}
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHovered ? 17 : 14}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() =>
                    setHoveredKey((prev) =>
                      prev === seg.key ? null : seg.key
                    )
                  }
                  className="cursor-pointer transition-all duration-200"
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-semibold tabular-nums text-[var(--text)]">
            {activeSeg ? activeSeg.count : total}
          </span>
          <span className="text-[10px] font-medium text-[var(--text-muted)]">
            {activeSeg ? "pers." : "total"}
          </span>
        </div>
      </div>

      <div className="w-full divide-y divide-[var(--border)] md:divide-y-0 md:space-y-1.5">
        {segments.map((seg) => {
          const pct = total > 0 ? ((seg.count / total) * 100).toFixed(1) : "0.0";
          return (
            <button
              key={seg.key}
              type="button"
              onMouseEnter={() => setHoveredKey(seg.key)}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() =>
                setHoveredKey((prev) => (prev === seg.key ? null : seg.key))
              }
              className="flex min-h-[40px] w-full items-center justify-between gap-3 px-1 py-1.5 text-left text-[13px] transition hover:bg-[var(--surface-subtle)] md:min-h-0 md:rounded-lg md:px-2.5 md:text-xs"
            >
              <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--text)]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="break-words">{seg.label}</span>
              </span>
              <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-[var(--text)]">
                {seg.count}{" "}
                <span className="font-normal text-[var(--text-muted)]">
                  · {pct}%
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const roles = useEffectiveRoles();
  const { activeEventId, setActiveSection } = useAppStore();

  const showFinance = canAccessFinance(roles);
  const showHealth = canAccessHealth(roles);
  const showLogistics = canAccessLogistics(roles);

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const { data: financial } = useFinancialSummaryQuery(
    activeEventId,
    showFinance
  );
  const { data: kitchen } = useKitchenSummaryQuery(activeEventId, showHealth);
  const { data: transport } = useTransportRosterQuery(
    activeEventId,
    showLogistics
  );
  const { data: teams } = useSubgroupsQuery(activeEventId, "EQUIPO_COMPETICION");
  const { data: rooms } = useSubgroupsQuery(activeEventId, "HABITACION");

  if (!activeEventId) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-surface-light p-8 text-center dark:border-stone-800 dark:bg-surface-dark">
        <BrandLogo variant="empty" />
        <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
          No hay un evento activo seleccionado. Creá o seleccioná un campamento
          en el selector superior.
        </p>
      </div>
    );
  }

  const totalEnrolled = enrollments.length;
  const completedForms = enrollments.filter(
    (e) => e.estado_inscripcion === "Inscripción Completada"
  ).length;
  const formPct =
    totalEnrolled > 0 ? Math.round((completedForms / totalEnrolled) * 100) : 0;

  const busCapacity = 60; // Standard charter coach capacity reference
  const busIdaCount =
    transport?.total_viaja_ida ??
    enrollments.filter((e) => e.va_colectivo_ida).length;
  const busVueltaCount =
    transport?.total_viaja_vuelta ??
    enrollments.filter((e) => e.va_colectivo_vuelta).length;
  const busFillPct = Math.min(100, Math.round((busIdaCount / busCapacity) * 100));

  const unpaidCount =
    (financial?.distribucion_estados?.PARCIALMENTE_PAGO ?? 0) +
    (financial?.distribucion_estados?.SIN_SALDO_A_FAVOR ?? 0);
  const kitchenAlertsCount =
    kitchen?.total_con_restricciones_o_menu_especial ?? 0;

  return (
    <div className="space-y-4 md:space-y-5">
      <MobilePageHeader title="Inicio" />

      <div className="hidden flex-wrap items-end justify-between gap-2 md:flex">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-[var(--text)]">
            Tablero del Campamento
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Resumen general del campamento en tiempo real
          </p>
        </div>
      </div>

      {/* Bento Grid */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-4 lg:grid-cols-4">
        {/* Financial Overview Bento Tile (only Admin / Tesorero) */}
        {showFinance && (
          <BentoItem
            colSpan={2}
            accent="pine"
            title="Balance del campamento"
            subtitle={
              financial
                ? `Presupuesto total: ${formatARS(financial.presupuesto_total_evento)}`
                : "Cargando métricas..."
            }
            icon={<Wallet className="h-4 w-4" strokeWidth={1.75} />}
            action={
              <button
                type="button"
                onClick={() => setActiveSection("finance")}
                className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap text-xs font-semibold text-pine-700 hover:underline dark:text-pine-200"
              >
                Ver cuentas <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            }
          >
            {financial ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Recaudado Imputado
                    </p>
                    <p className="mt-1 text-[24px] font-semibold leading-tight tracking-tight tabular-nums text-[var(--text)]">
                      {formatARS(financial.total_recaudado_imputado)}
                    </p>
                  </div>
                  <span className="text-[13px] font-semibold tabular-nums text-pine-700 dark:text-pine-200">
                    {formatPercent(financial.porcentaje_ejecucion_presupuesto)}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                  <div
                    style={{
                      width: `${Math.min(
                        100,
                        toNumber(financial.porcentaje_ejecucion_presupuesto)
                      )}%`,
                    }}
                    className="h-full rounded-full bg-pine-600 transition-all duration-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--border)] xl:grid-cols-4">
                  <div className="min-w-0 bg-[var(--surface-subtle)]/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      Efectivo
                    </p>
                    <p className="mt-0.5 text-[14px] font-semibold tabular-nums whitespace-nowrap text-[var(--text)] md:text-xs">
                      {formatARS(financial.total_efectivo)}
                    </p>
                  </div>
                  <div className="min-w-0 bg-[var(--surface-subtle)]/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      Transferencias
                    </p>
                    <p className="mt-0.5 text-[14px] font-semibold tabular-nums whitespace-nowrap text-[var(--text)] md:text-xs">
                      {formatARS(financial.total_transferencias)}
                    </p>
                  </div>
                  <div className="min-w-0 bg-[var(--surface-subtle)]/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      Ventas
                    </p>
                    <p className="mt-0.5 text-[14px] font-semibold tabular-nums whitespace-nowrap text-[var(--text)] md:text-xs">
                      {formatARS(financial.total_ventas_autogestion)}
                    </p>
                  </div>
                  <div className="min-w-0 bg-[var(--surface-subtle)]/50 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      Ofrendas Asig.
                    </p>
                    <p className="mt-0.5 text-[14px] font-semibold tabular-nums whitespace-nowrap text-[var(--text)] md:text-xs">
                      {formatARS(financial.total_ofrendas_asignadas)}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">Cargando balance...</p>
            )}
          </BentoItem>
        )}

        {/* Mobile Operational KPIs (2x2 hairline grid) */}
        <CompactStatRow
          className="md:hidden"
          items={[
            {
              id: "kpi-enrolled",
              label: "Inscriptos",
              value: totalEnrolled,
              subtitle: `${completedForms} completas`,
            },
            showFinance
              ? {
                  id: "kpi-unpaid",
                  label: "Faltan pagar",
                  value: unpaidCount,
                  tone: unpaidCount > 0 ? "terracotta" : "emerald",
                  subtitle: "Parcial o sin saldo",
                }
              : {
                  id: "kpi-bus",
                  label: "Colectivo IDA",
                  value: `${busIdaCount} / ${busCapacity}`,
                  subtitle: `${busFillPct}% ocupado`,
                },
            showFinance
              ? {
                  id: "kpi-cash",
                  label: "Saldo en caja",
                  value: formatARS(
                    financial?.balance_neto_caja ??
                      financial?.total_pagos_directos ??
                      0
                  ),
                  tone:
                    toNumber(financial?.balance_neto_caja ?? 0) < 0
                      ? "danger"
                      : "pine",
                }
              : {
                  id: "kpi-teams",
                  label: "Equipos",
                  value: teams?.total_grupos ?? 0,
                  subtitle: `${teams?.total_integrantes ?? 0} asignados`,
                },
            {
              id: "kpi-med",
              label: "Alertas médicas",
              value: kitchenAlertsCount,
              tone: kitchenAlertsCount > 0 ? "danger" : "default",
              subtitle: "Menú / alergias",
            },
          ]}
        />

        {/* Interactive Payment States Donut Chart */}
        {showFinance && (
          <BentoItem
            colSpan={2}
            title="Estados de Pago"
            subtitle="Distribución de pagos confirmados y pendientes"
            icon={<Wallet className="h-4 w-4" />}
          >
            {financial ? (
              <InteractivePaymentDonut
                distribution={financial.distribucion_estados}
              />
            ) : (
              <p className="text-xs text-stone-400">Cargando gráfico...</p>
            )}
          </BentoItem>
        )}

        {/* Kitchen Summary & Dietary Alerts (Red/Orange high-visibility) */}
        {showHealth && (
          <BentoItem
            colSpan={2}
            accent={
              (kitchen?.total_con_restricciones_o_menu_especial ?? 0) > 0
                ? "alert"
                : "none"
            }
            title="Resumen de Cocina y Alertas Alimenticias"
            subtitle="Menús especiales, celiaquía y alergias"
            icon={<Utensils className="h-4 w-4 text-red-600" />}
            action={
              <button
                type="button"
                onClick={() => setActiveSection("health")}
                className="inline-flex items-center gap-1 text-xs font-bold text-terracotta-600 hover:underline dark:text-orange-300"
              >
                Abrir Cocina <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 dark:border-red-900/70 dark:bg-red-950/40">
                <div className="flex items-center gap-2 text-red-800 dark:text-red-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="text-xs font-bold">
                    Participantes con Menú Especial / Alergia
                  </span>
                </div>
                <span className="text-lg font-semibold tabular-nums text-red-700 dark:text-red-300">
                  {kitchen?.total_con_restricciones_o_menu_especial ?? 0}
                </span>
              </div>

              {kitchen &&
              Object.keys(kitchen.resumen_por_categoria).length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(kitchen.resumen_por_categoria).map(
                    ([cat, count]) => (
                      <StatusBadge
                        key={cat}
                        label={`${cat}: ${count}`}
                        variant={
                          cat.toLowerCase().includes("celia") ||
                          cat.toLowerCase().includes("alergia")
                            ? "danger"
                            : "terracotta"
                        }
                      />
                    )
                  )}
                </div>
              ) : (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Sin alertas alimentarias registradas todavía.
                </p>
              )}
            </div>
          </BentoItem>
        )}

        {/* Bus Capacity & Enrollments Progress */}
        <BentoItem
          colSpan={2}
          title="Colectivo e Inscripciones"
          subtitle="Progreso operativo de traslados y fichas completas"
          icon={<Bus className="h-4 w-4" />}
          action={
            showLogistics && (
              <button
                type="button"
                onClick={() => setActiveSection("transport")}
                className="inline-flex items-center gap-1 text-xs font-bold text-pine-700 hover:underline dark:text-pine-300"
              >
                Pase de lista <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )
          }
        >
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold tabular-nums text-stone-700 dark:text-stone-300">
                  Cupo Colectivo IDA ({busIdaCount} / {busCapacity} plazas)
                </span>
                <span className="font-semibold tabular-nums text-pine-700 dark:text-pine-300">
                  {busFillPct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle dark:bg-surface-darkSubtle">
                <div
                  style={{ width: `${busFillPct}%` }}
                  className="h-full rounded-full bg-pine-600 transition-all"
                />
              </div>
              <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                Viajan VUELTA: <strong>{busVueltaCount}</strong> · Check-in IDA:{" "}
                <strong>{transport?.total_check_in_ida ?? 0}</strong>
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold tabular-nums text-stone-700 dark:text-stone-300">
                  Inscripciones Completadas ({completedForms} / {totalEnrolled})
                </span>
                <span className="font-semibold tabular-nums text-terracotta-600 dark:text-orange-300">
                  {formPct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle dark:bg-surface-darkSubtle">
                <div
                  style={{ width: `${formPct}%` }}
                  className="h-full rounded-full bg-terracotta-500 transition-all"
                />
              </div>
            </div>
          </div>
        </BentoItem>

        {/* Subgroups Snapshot */}
        <BentoItem
          colSpan={2}
          title="Grupos y Habitaciones"
          subtitle="Organización de equipos y dormitorios"
          icon={<Users className="h-4 w-4" />}
          action={
            <button
              type="button"
              onClick={() => setActiveSection("subgroups")}
              className="inline-flex items-center gap-1 text-xs font-bold text-pine-700 hover:underline dark:text-pine-300"
            >
              Organizar <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-subtle p-3 dark:bg-surface-darkSubtle">
              <p className="text-[11px] font-semibold text-stone-500">
                Equipos de Competición
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--text)]">
                {teams?.total_grupos ?? 0}
              </p>
              <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {teams?.total_integrantes ?? 0} asignados
              </p>
            </div>
            <div className="rounded-xl bg-[var(--surface-subtle)] p-3">
              <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                Habitaciones Activas
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-[var(--text)]">
                {rooms?.total_grupos ?? 0}
              </p>
              <p className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {rooms?.total_integrantes ?? 0} camas ocupadas
              </p>
            </div>
          </div>
        </BentoItem>

        {/* Health Quick Status */}
        {showHealth && (
          <BentoItem
            colSpan={2}
            title="Cobertura y Salud"
            subtitle="Fichas médicas disponibles incluso sin señal"
            icon={<HeartPulse className="h-4 w-4" />}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-2xl font-semibold tabular-nums text-[var(--text)]">
                  {totalEnrolled}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Participantes bajo seguimiento médico
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection("health")}
                className="rounded-xl border border-stone-200 bg-surface-subtle px-3.5 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              >
                Consultar Fichas
              </button>
            </div>
          </BentoItem>
        )}
      </div>
    </div>
  );
}
