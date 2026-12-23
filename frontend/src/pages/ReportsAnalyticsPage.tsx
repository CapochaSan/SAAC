import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Banknote,
  BarChart3,
  Bus,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  ShieldCheck,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import {
  ActiveFilterChips,
  FilterBottomSheet,
  FilterTriggerButton,
  type ActiveFilterChip,
} from "@/components/mobile/FilterBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { ResponsiveDataList } from "@/components/mobile/ResponsiveDataList";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { DonutChart, type DonutSegment } from "@/components/ui/DonutChart";
import { SearchInput } from "@/components/ui/SearchInput";
import { PaymentStatusBadge, PaymentStatusDot } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useEventEnrollmentsQuery,
  useFinancialSummaryQuery,
  useInsuranceRosterQuery,
  usePendingBalancesQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  formatARS,
  formatDateAR,
  formatDNI,
  formatPercent,
  toNumber,
} from "@/lib/format";
import { canAccessFinance, canAccessLogistics, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";

const EXPENSE_COLOR_MAP: Record<string, { label: string; color: string }> = {
  TRANSPORTE: { label: "Transporte", color: "#3B82F6" },
  ALIMENTACION: { label: "Alimentación", color: "#10B981" },
  PREDIO: { label: "Predio", color: "#F59E0B" },
  MATERIALES: { label: "Materiales", color: "#8B5CF6" },
  OTROS: { label: "Otros", color: "#EC4899" },
};

export function ReportsAnalyticsPage() {
  const roles = useEffectiveRoles();
  const canViewFinance = canAccessFinance(roles);
  const canViewLogistics = canAccessLogistics(roles);

  const {
    activeEventId,
    openQuickPayment,
    setActiveSection,
    openCamperProfile,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [reportsTab, setReportsTab] = useState<
    "estadisticas" | "saldos" | "exportaciones"
  >("estadisticas");
  const [pendingFilter, setPendingFilter] = useState<
    "ALL" | "PARCIALMENTE_PAGO" | "SIN_SALDO_A_FAVOR"
  >("ALL");
  const [pendingRoleFilter, setPendingRoleFilter] = useState<string>("ALL");
  const [pendingSearch, setPendingSearch] = useState("");
  const [debouncedPendingSearch, setDebouncedPendingSearch] = useState("");
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingPageSize, setPendingPageSize] = useState(10);
  const [mobilePendingFiltersOpen, setMobilePendingFiltersOpen] =
    useState(false);
  const [showInsurancePreview, setShowInsurancePreview] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [busModalOpen, setBusModalOpen] = useState(false);
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<number[]>([]);
  const [busTramo, setBusTramo] = useState<"AMBOS" | "IDA" | "VUELTA">("AMBOS");

  const { data: transportVehicles = [], isLoading: loadingVehicles } = useQuery({
    queryKey: ["transport-vehicles", activeEventId],
    queryFn: () => saacApi.listTransportVehicles(activeEventId!),
    enabled: Boolean(activeEventId && busModalOpen),
  });

  const handleOpenBusModal = () => {
    setSelectedVehicleIds([]);
    setBusTramo("AMBOS");
    setBusModalOpen(true);
  };

  const handleGenerateBusPdf = async () => {
    if (!activeEventId) return;
    const idsToExport =
      selectedVehicleIds.length > 0
        ? selectedVehicleIds
        : transportVehicles.map((v) => v.id);
    setDownloading("transport-pdf");
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: "transport",
        format: "pdf",
        vehicle_ids: idsToExport,
        tramo: busTramo,
      });
      setBusModalOpen(false);
      showSnackbar({
        message: "Planilla de Transporte PDF descargada.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error generando planilla de transporte.",
        tone: "error",
      });
    } finally {
      setDownloading(null);
    }
  };

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const { data: summary } = useFinancialSummaryQuery(
    activeEventId,
    canViewFinance
  );
  const { data: pendingData } = usePendingBalancesQuery(
    activeEventId,
    canViewFinance
  );
  const { data: insurance } = useInsuranceRosterQuery(
    activeEventId,
    canViewLogistics
  );

  const demographics = useMemo(() => {
    const active = enrollments.filter((e) => e.estado_inscripcion !== "Cancelada");
    let sumAge = 0;
    let countAge = 0;
    let males = 0;
    let females = 0;
    let kids = 0;
    const brackets = { "0-12": 0, "13-17": 0, "18-29": 0, "30+": 0 };
    const roleCounts = new Map<string, number>();
    const today = new Date();

    for (const enr of active) {
      const role = enr.rol_evento || "Sin rol";
      roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      const sx = enr.persona?.sexo;
      if (sx === "M") males += 1;
      else if (sx === "F") females += 1;

      if (enr.persona?.fecha_nacimiento) {
        const dob = new Date(enr.persona.fecha_nacimiento);
        if (!Number.isNaN(dob.getTime())) {
          let age = today.getFullYear() - dob.getFullYear();
          const m = today.getMonth() - dob.getMonth();
          if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age -= 1;
          if (age >= 0 && age <= 120) {
            sumAge += age;
            countAge += 1;
            if (age <= 12) {
              kids += 1;
              brackets["0-12"] += 1;
            } else if (age <= 17) {
              brackets["13-17"] += 1;
            } else if (age <= 29) {
              brackets["18-29"] += 1;
            } else {
              brackets["30+"] += 1;
            }
          }
        }
      }
    }

    const genderSegments: DonutSegment[] = [
      { id: "females", label: "Mujeres (F)", value: females, color: "#C85A32" },
      { id: "males", label: "Hombres (M)", value: males, color: "#1F5E4B" },
    ].filter((s) => s.value > 0);

    return {
      totalActive: active.length,
      avgAge: countAge > 0 ? Math.round((sumAge / countAge) * 10) / 10 : 0,
      males,
      females,
      kids,
      brackets,
      genderSegments,
      roles: Array.from(roleCounts.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [enrollments]);

  const handleDownloadDemographicCsv = () => {
    const rows = [
      ["Indicador", "Valor"],
      ["Participantes Activos", String(demographics.totalActive)],
      ["Promedio de Edad", `${demographics.avgAge} años`],
      ["Hombres (M)", String(demographics.males)],
      ["Mujeres (F)", String(demographics.females)],
      ["Niños (0-12)", String(demographics.kids)],
      ["Adolescentes (13-17)", String(demographics.brackets["13-17"])],
      ["Jóvenes (18-29)", String(demographics.brackets["18-29"])],
      ["Adultos (30+)", String(demographics.brackets["30+"])],
      ...demographics.roles.map(([r, c]) => [`Rol: ${r}`, String(c)]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `estadisticas_campamento_${activeEventId ?? "saac"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Donut 1: Expenses by Category
  const expenseSegments: DonutSegment[] = useMemo(() => {
    const raw = summary?.egresos_por_categoria ?? {};
    return Object.entries(EXPENSE_COLOR_MAP).map(([key, meta]) => ({
      id: key,
      label: meta.label,
      value: toNumber(raw[key] ?? 0),
      color: meta.color,
    }));
  }, [summary?.egresos_por_categoria]);

  // Donut 2: Income by Source
  const incomeSegments: DonutSegment[] = useMemo(() => {
    if (!summary) return [];
    return [
      {
        id: "directos",
        label: "Pagos Directos",
        value: toNumber(summary.total_pagos_directos),
        color: "#1F5E4B",
      },
      {
        id: "ventas",
        label: "Ventas Autogestión",
        value: toNumber(summary.total_ventas_autogestion),
        color: "#F59E0B",
      },
      {
        id: "ofrendas",
        label: "Pozo de Ofrendas",
        value: toNumber(summary.total_ofrendas_pozo),
        color: "#C85A32",
      },
    ];
  }, [summary]);

  // Donut 3: Total Pagado vs. Saldo Faltante (Total a Recaudar)
  const collectionSegments: DonutSegment[] = useMemo(() => {
    if (!summary) return [];
    return [
      {
        id: "recaudado",
        label: "Total Pagado / Acreditado",
        value: toNumber(summary.total_recaudado_imputado),
        color: "#1F5E4B",
      },
      {
        id: "pendiente",
        label: "Falta Recaudar",
        value: toNumber(summary.saldo_pendiente_global),
        color: "#EF4444",
      },
    ];
  }, [summary]);

  // Filtered pending participants
  const filteredPending = useMemo(() => {
    const list = pendingData?.items ?? [];
    const q = debouncedPendingSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (pendingFilter !== "ALL" && item.estado_pago !== pendingFilter) {
        return false;
      }
      if (
        pendingRoleFilter !== "ALL" &&
        item.rol_evento !== pendingRoleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.nombre_completo.toLowerCase().includes(q) ||
        item.dni.includes(q)
      );
    });
  }, [
    debouncedPendingSearch,
    pendingData?.items,
    pendingFilter,
    pendingRoleFilter,
  ]);

  const pendingTotalPages = Math.max(
    1,
    Math.ceil(filteredPending.length / pendingPageSize)
  );
  const safePendingPage = Math.min(pendingPage, pendingTotalPages);
  const paginatedPending = useMemo(
    () =>
      filteredPending.slice(
        (safePendingPage - 1) * pendingPageSize,
        safePendingPage * pendingPageSize
      ),
    [filteredPending, safePendingPage, pendingPageSize]
  );

  const pendingFilterChips: ActiveFilterChip[] = [
    ...(pendingFilter !== "ALL"
      ? [
          {
            id: "estado",
            label:
              pendingFilter === "PARCIALMENTE_PAGO"
                ? "Pago: Parcial"
                : "Pago: Sin Saldo",
            onRemove: () => {
              setPendingFilter("ALL");
              setPendingPage(1);
            },
          },
        ]
      : []),
    ...(pendingRoleFilter !== "ALL"
      ? [
          {
            id: "rol",
            label: `Rol: ${pendingRoleFilter}`,
            onRemove: () => {
              setPendingRoleFilter("ALL");
              setPendingPage(1);
            },
          },
        ]
      : []),
  ];

  const clearPendingFilters = () => {
    setPendingFilter("ALL");
    setPendingRoleFilter("ALL");
    setPendingPage(1);
  };

  const handleExport = async (
    reportType: "insurance" | "transport" | "subgroups" | "financial",
    format: "pdf" | "xlsx"
  ) => {
    if (!activeEventId) return;
    const key = `${reportType}-${format}`;
    setDownloading(key);
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: reportType,
        format,
        ...(reportType === "subgroups"
          ? { tipo_grupo: "EQUIPO_COMPETICION" as const }
          : {}),
      });
      showSnackbar({
        message: `Reporte descargado correctamente (${reportType.toUpperCase()} · ${format.toUpperCase()}).`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo generar el documento.",
        tone: "error",
      });
    } finally {
      setDownloading(null);
    }
  };

  const budgetPct = Math.min(
    100,
    Math.max(0, toNumber(summary?.porcentaje_ejecucion_presupuesto ?? 0))
  );

  const renderReportsTabContent = (tabId: "estadisticas" | "saldos" | "exportaciones") => (
    <div className="space-y-4">
      {/* TAB 3: PLANILLA DEL SEGURO Y EXPORTACIONES */}
      {tabId === "exportaciones" && (
      <div className="space-y-4">
      <Card className="p-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Centro de Exportación Oficial
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <button
            type="button"
            disabled={downloading !== null || !activeEventId}
            onClick={() => handleExport("subgroups", "pdf")}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-terracotta-500 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-terracotta-600 disabled:opacity-60"
          >
            <Trophy className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Equipos (PDF Color)
          </button>

          <button
            type="button"
            disabled={downloading !== null || !activeEventId}
            onClick={handleOpenBusModal}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-pine-600 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            <Bus className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Planilla Colectivo PDF
          </button>

          {canViewFinance && (
            <button
              type="button"
              disabled={downloading !== null || !activeEventId}
              onClick={() => handleExport("financial", "pdf")}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-stone-800 disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
            >
              <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              Finanzas Resumido PDF
            </button>
          )}

          <button
            type="button"
            disabled={downloading !== null || !activeEventId}
            onClick={() => handleExport("insurance", "pdf")}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs font-bold text-[var(--text)] transition hover:border-pine-500 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4 shrink-0 text-pine-600" strokeWidth={1.75} />
            Seguro PDF
          </button>

          <button
            type="button"
            disabled={downloading !== null || !activeEventId}
            onClick={() => handleExport("insurance", "xlsx")}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs font-bold text-[var(--text)] transition hover:border-emerald-500 disabled:opacity-60"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700" strokeWidth={1.75} />
            Seguro Excel
          </button>
        </div>
      </Card>
      </div>
      )}

      {/* TAB 1: REPORTES Y ESTADÍSTICAS */}
      {tabId === "estadisticas" && (
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                <div>
                  <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                    Estadísticas Demográficas y de Roles
                  </h3>
                  <p className="text-xs text-stone-500">
                    Base: {demographics.totalActive} participantes activos
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadDemographicCsv}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:text-stone-200"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar resumen (.csv)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200/80 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="text-[11px] font-semibold text-stone-500">
                  Promedio de edad
                </p>
                <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
                  {demographics.avgAge} años
                </p>
              </div>
              <div className="rounded-xl border border-stone-200/80 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="text-[11px] font-semibold text-stone-500">
                  Mujeres / Hombres
                </p>
                <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
                  {demographics.females}F · {demographics.males}M
                </p>
              </div>
              <div className="rounded-xl border border-stone-200/80 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="text-[11px] font-semibold text-stone-500">
                  Niños (0–12 años)
                </p>
                <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
                  {demographics.kids}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200/80 bg-surface-subtle/50 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="text-[11px] font-semibold text-stone-500">
                  Adolescentes (13–17)
                </p>
                <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
                  {demographics.brackets["13-17"]}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <DonutChart
                title="Hombres vs. Mujeres"
                subtitle="Distribución por sexo"
                segments={demographics.genderSegments}
                valueFormatter={(v) => String(Math.round(v))}
                emptyText="Sin datos de sexo registrados."
              />
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                  Participantes por Rol y Franja Etaria
                </h4>
                <div className="space-y-2">
                  {demographics.roles.map(([role, count]) => {
                    const pct =
                      demographics.totalActive > 0
                        ? Math.round((count / demographics.totalActive) * 100)
                        : 0;
                    return (
                      <div key={role} className="space-y-1 text-xs">
                        <div className="flex justify-between font-semibold">
                          <span>{role}</span>
                          <span>
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                          <div
                            className="h-full rounded-full bg-pine-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2 pt-2 text-[11px] text-stone-500">
                  <span>0–12: {demographics.brackets["0-12"]}</span>
                  <span>· 13–17: {demographics.brackets["13-17"]}</span>
                  <span>· 18–29: {demographics.brackets["18-29"]}</span>
                  <span>· 30+: {demographics.brackets["30+"]}</span>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Financial Analytics Suite */}
      {tabId === "estadisticas" && canViewFinance && summary && (
        <>
          {/* Global Budget Progress Card */}
          <Card className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-500">
                  <TrendingUp className="h-4 w-4 text-pine-600" />
                  Progreso Global de Recaudación
                </p>
                <p className="mt-1 text-2xl font-extrabold text-stone-900 dark:text-stone-100">
                  {formatARS(summary.total_recaudado_imputado)}{" "}
                  <span className="text-sm font-semibold text-stone-500">
                    de {formatARS(summary.presupuesto_total_evento)}
                  </span>
                </p>
              </div>
              <div className="text-right">
                <span className="text-2xl font-extrabold text-pine-700 dark:text-pine-400">
                  {formatPercent(summary.porcentaje_ejecucion_presupuesto)}
                </span>
                <p className="text-[11px] font-medium text-stone-500">
                  Falta recaudar: {formatARS(summary.saldo_pendiente_global)}
                </p>
              </div>
            </div>

            <div className="mt-3 h-3.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
              <div
                style={{ width: `${budgetPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-pine-600 to-emerald-500 transition-all duration-500"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-400">
              <span>
                Balance Neto en Caja:{" "}
                <strong className="text-pine-700 dark:text-pine-300">
                  {formatARS(
                    summary.balance_neto_caja ?? summary.total_pagos_directos
                  )}
                </strong>
              </span>
              <span>
                Total Egresos:{" "}
                <strong className="text-terracotta-600 dark:text-orange-400">
                  {formatARS(summary.total_egresos ?? 0)}
                </strong>
              </span>
            </div>
          </Card>

          {/* Donut Charts Grid: Gastos + Ingresos + Total Pagado vs A Recaudar */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <DonutChart
                title="Gastos por Categoría"
                subtitle="Porcentaje y monto gastado en cada rubro"
                segments={expenseSegments}
                emptyText="Todavía no se registraron gastos."
              />
            </Card>
            <Card className="p-5">
              <DonutChart
                title="Ingresos por Fuente"
                subtitle="Pagos Directos vs. Ventas vs. Ofrendas"
                segments={incomeSegments}
                emptyText="Todavía no se registraron ingresos."
              />
            </Card>
          </div>

          <Card className="p-5">
            <DonutChart
              title="Total Pagado vs. Total a Recaudar"
              subtitle="Comparación visual entre lo ya recaudado y lo que falta cobrar"
              segments={collectionSegments}
              emptyText="Aún no hay tarifas asignadas en este campamento."
            />
          </Card>
        </>
      )}

      {/* TAB 2: SALDOS PENDIENTES */}
      {tabId === "saldos" && canViewFinance && (
        <div className="space-y-3 md:space-y-0">
          {/* Mobile 1-row search + FilterBottomSheet */}
          <div className="space-y-2 md:hidden">
            <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
              <span className="font-semibold">
                Saldos pendientes ({filteredPending.length})
              </span>
              <span className="font-semibold tabular-nums text-terracotta-600 dark:text-orange-400">
                Deuda: {formatARS(pendingData?.total_deuda_acumulada ?? 0)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={pendingSearch}
                  onChange={(e) => {
                    setPendingSearch(e.target.value);
                    setDebouncedPendingSearch(e.target.value);
                    setPendingPage(1);
                  }}
                  placeholder="Buscar nombre o DNI..."
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-[15px] text-[var(--text)] outline-none focus:border-pine-500"
                />
              </div>
              <FilterTriggerButton
                activeCount={pendingFilterChips.length}
                onClick={() => setMobilePendingFiltersOpen(true)}
              />
            </div>

            <ActiveFilterChips
              chips={pendingFilterChips}
              onClearAll={clearPendingFilters}
            />

            <FilterBottomSheet
              open={mobilePendingFiltersOpen}
              onClose={() => setMobilePendingFiltersOpen(false)}
              title="Filtrar saldos pendientes"
              resultCount={filteredPending.length}
              onClear={clearPendingFilters}
            >
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Estado de pago
                </label>
                <select
                  value={pendingFilter}
                  onChange={(e) => {
                    setPendingFilter(
                      e.target.value as
                        | "ALL"
                        | "PARCIALMENTE_PAGO"
                        | "SIN_SALDO_A_FAVOR"
                    );
                    setPendingPage(1);
                  }}
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
                >
                  <option value="ALL">Todos los estados</option>
                  <option value="PARCIALMENTE_PAGO">Parcial</option>
                  <option value="SIN_SALDO_A_FAVOR">Sin Saldo</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Rol
                </label>
                <select
                  value={pendingRoleFilter}
                  onChange={(e) => {
                    setPendingRoleFilter(e.target.value);
                    setPendingPage(1);
                  }}
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
                >
                  <option value="ALL">Todos los roles</option>
                  <option value="Acampante">Acampante</option>
                  <option value="Profe">Profe</option>
                  <option value="Cocina">Cocina</option>
                </select>
              </div>
            </FilterBottomSheet>
          </div>

          <Card padded={false} className="overflow-hidden border-0 bg-transparent md:border md:bg-[var(--surface)]">
            <div className="hidden flex-col gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800 md:flex lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
                  <AlertCircle className="h-4 w-4 text-terracotta-500" strokeWidth={1.75} />
                  Participantes con Saldo Pendiente (
                  {filteredPending.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Deuda acumulada total:{" "}
                  <strong className="tabular-nums text-terracotta-600 dark:text-orange-400">
                    {formatARS(pendingData?.total_deuda_acumulada ?? 0)}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SearchInput
                  value={pendingSearch}
                  onChange={setPendingSearch}
                  onDebouncedChange={(v) => {
                    setDebouncedPendingSearch(v);
                    setPendingPage(1);
                  }}
                  placeholder="Buscar nombre o DNI..."
                  className="w-full sm:w-56"
                />
                {[
                  { id: "ALL" as const, label: "Todos" },
                  { id: "PARCIALMENTE_PAGO" as const, label: "Parcial" },
                  { id: "SIN_SALDO_A_FAVOR" as const, label: "Sin Saldo" },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setPendingFilter(chip.id);
                      setPendingPage(1);
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-1.5 text-xs font-bold transition",
                      pendingFilter === chip.id
                        ? "border-pine-600 bg-pine-600 text-white"
                        : "border-stone-200 bg-surface-subtle text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                    )}
                  >
                    {chip.label}
                  </button>
                ))}
                <select
                  aria-label="Filtrar saldos por rol"
                  value={pendingRoleFilter}
                  onChange={(e) => {
                    setPendingRoleFilter(e.target.value);
                    setPendingPage(1);
                  }}
                  className="h-8 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                >
                  <option value="ALL">Rol: Todos</option>
                  <option value="Acampante">Acampante</option>
                  <option value="Profe">Profe</option>
                  <option value="Cocina">Cocina</option>
                </select>
              </div>
            </div>

            <ResponsiveDataList
              items={paginatedPending}
              keyExtractor={(item) => item.inscripcion_id}
              emptyState={
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-8 text-center text-xs text-[var(--text-muted)] md:rounded-none md:border-0">
                  No hay saldos pendientes para este filtro.
                </div>
              }
              renderMobileRow={(item) => ({
                title: item.nombre_completo,
                subtitle: `DNI ${formatDNI(item.dni)} · ${item.rol_evento}`,
                right: (
                  <div className="flex flex-col items-end gap-0.5 text-right">
                    <span className="text-[14px] font-semibold tabular-nums text-terracotta-600 dark:text-orange-400">
                      {formatARS(item.saldo_faltante)}
                    </span>
                    <PaymentStatusDot status={item.estado_pago} />
                  </div>
                ),
                onClick: () => openCamperProfile(item.inscripcion_id, "cuenta"),
              })}
              renderDesktop={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-surface-darkSubtle dark:text-stone-400">
                      <tr>
                        <th className="px-4 py-3">Participante</th>
                        <th className="px-4 py-3">DNI</th>
                        <th className="px-4 py-3">Estado</th>
                        <th className="px-4 py-3 text-right">Tarifa</th>
                        <th className="px-4 py-3 text-right">Acreditado</th>
                        <th className="px-4 py-3 text-right">Saldo Faltante</th>
                        <th className="px-4 py-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {paginatedPending.map((item) => (
                        <tr
                          key={item.inscripcion_id}
                          className="hover:bg-surface-subtle/60 dark:hover:bg-surface-darkSubtle/60"
                        >
                          <td className="px-4 py-2.5 font-bold text-stone-900 dark:text-stone-100">
                            {item.nombre_completo}
                            <span className="ml-1.5 text-[10px] font-medium text-stone-400">
                              {item.rol_evento}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-stone-600 dark:text-stone-400">
                            {formatDNI(item.dni)}
                          </td>
                          <td className="px-4 py-2.5">
                            <PaymentStatusBadge status={item.estado_pago} />
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-stone-700 dark:text-stone-300">
                            {formatARS(item.tarifa_asignada)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatARS(item.total_acreditado)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-extrabold tabular-nums text-terracotta-600 dark:text-orange-400">
                            {formatARS(item.saldo_faltante)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSection("finance");
                                openQuickPayment(item.inscripcion_id);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-pine-50 px-2.5 py-1 text-[11px] font-bold text-pine-700 hover:bg-pine-100 dark:bg-pine-900/50 dark:text-pine-200"
                            >
                              <Banknote className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Cobrar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            />

            {filteredPending.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs md:mt-0 md:rounded-none md:border-x-0 md:border-b-0 md:border-t md:px-4 md:py-3">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <span className="tabular-nums">Total: {filteredPending.length}</span>
                  <span className="hidden sm:inline-flex">
                    <select
                      value={pendingPageSize}
                      onChange={(e) => {
                        setPendingPageSize(Number(e.target.value));
                        setPendingPage(1);
                      }}
                      className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--text)]"
                    >
                      {[10, 25, 50].map((s) => (
                        <option key={s} value={s}>
                          {s} / pág
                        </option>
                      ))}
                    </select>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePendingPage <= 1}
                    onClick={() => setPendingPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Ant.
                  </button>
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {safePendingPage} / {pendingTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePendingPage >= pendingTotalPages}
                    onClick={() => setPendingPage((p) => p + 1)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                  >
                    Sig.
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Collapsible Official Insurance Roster Preview */}
      {tabId === "exportaciones" && canViewLogistics && (
        <Card padded={false} className="overflow-hidden">
          <button
            type="button"
            onClick={() => setShowInsurancePreview((prev) => !prev)}
            className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--surface-subtle)]/60 md:px-5 md:py-4"
          >
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)] md:font-extrabold">
                <ShieldCheck className="h-4 w-4 shrink-0 text-pine-600" strokeWidth={1.75} />
                <span className="truncate">
                  Planilla Seguro ({insurance?.total_asegurados ?? 0})
                </span>
              </h3>
              <p className="text-[12px] text-[var(--text-muted)]">
                Orden alfabético con N° Orden, DNI, Nac. y Edad
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold text-pine-700 dark:text-pine-300">
              {showInsurancePreview ? "Ocultar" : "Ver lista"}
            </span>
          </button>

          {showInsurancePreview && (
            <div className="border-t border-[var(--border)] p-3 md:p-0">
              <ResponsiveDataList
                items={insurance?.filas ?? []}
                keyExtractor={(row) => row.numero_orden}
                emptyState={
                  <p className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    No hay asegurados registrados.
                  </p>
                }
                renderMobileRow={(row) => {
                  const missingDni = !row.dni || row.dni.trim() === "";
                  const missingDob =
                    !row.fecha_nacimiento || row.fecha_nacimiento.trim() === "";
                  const alertText =
                    missingDni && missingDob
                      ? "Falta DNI y Fecha de nacimiento"
                      : missingDni
                        ? "Falta DNI"
                        : missingDob
                          ? "Falta Fecha de nacimiento"
                          : undefined;
                  return {
                    title: row.apellido_nombre,
                    topRight: (
                      <span className="text-[12px] font-semibold tabular-nums text-[var(--text-muted)]">
                        #{row.numero_orden}
                      </span>
                    ),
                    subtitle: `DNI ${row.dni ? formatDNI(row.dni) : "—"} · ${row.fecha_nacimiento ? formatDateAR(row.fecha_nacimiento) : "—"} · ${row.edad ?? "—"} años`,
                    alertLine: alertText,
                  };
                }}
                renderDesktop={() => (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-surface-darkSubtle dark:text-stone-400">
                        <tr>
                          <th className="px-4 py-3">N° Orden</th>
                          <th className="px-4 py-3">Apellido y Nombre</th>
                          <th className="px-4 py-3">DNI</th>
                          <th className="px-4 py-3">Fecha Nac.</th>
                          <th className="px-4 py-3 text-right">Edad</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {(insurance?.filas ?? []).map((row) => (
                          <tr key={row.numero_orden}>
                            <td className="px-4 py-2 font-mono font-bold tabular-nums text-stone-500">
                              {row.numero_orden}
                            </td>
                            <td className="px-4 py-2 font-semibold text-stone-900 dark:text-stone-100">
                              {row.apellido_nombre}
                            </td>
                            <td className="px-4 py-2 font-mono tabular-nums text-stone-700 dark:text-stone-300">
                              {formatDNI(row.dni)}
                            </td>
                            <td className="px-4 py-2 tabular-nums text-stone-600 dark:text-stone-400">
                              {formatDateAR(row.fecha_nacimiento)}
                            </td>
                            <td className="px-4 py-2 text-right font-bold tabular-nums text-stone-900 dark:text-stone-100">
                              {row.edad}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );

  return (
    <div>
      <SwipeableTabPager
        ariaLabel="Secciones de reportes"
        activeTabId={reportsTab}
        onTabChange={setReportsTab}
        headerSlot={
          <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
            <MobilePageHeader title="Reportes" />

            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
              <div className="flex items-center gap-3">
                <BrandLogo variant="compact" />
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                    <BarChart3 className="h-5 w-5 text-pine-600 dark:text-pine-400" />
                    Reportes
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Gráficos de gastos, ingresos, cuentas pendientes y descargas en PDF
                    y Excel
                  </p>
                </div>
              </div>
            </div>
          </div>
        }
        tabs={
          canViewFinance
            ? [
                {
                  id: "estadisticas",
                  label: "Estadísticas",
                  render: () => renderReportsTabContent("estadisticas"),
                },
                {
                  id: "saldos",
                  label: "Saldos",
                  count: pendingData?.total_pendientes ?? 0,
                  render: () => renderReportsTabContent("saldos"),
                },
                {
                  id: "exportaciones",
                  label: "Seguro",
                  render: () => renderReportsTabContent("exportaciones"),
                },
              ]
            : [
                {
                  id: "estadisticas",
                  label: "Estadísticas",
                  render: () => renderReportsTabContent("estadisticas"),
                },
                {
                  id: "exportaciones",
                  label: "Seguro",
                  render: () => renderReportsTabContent("exportaciones"),
                },
              ]
        }
      />

      <BottomSheet
        open={busModalOpen}
        onClose={() => downloading === null && setBusModalOpen(false)}
        title="Planilla Colectivo / Transporte PDF"
        subtitle="Elegí qué vehículos y tramo incluir en el PDF"
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Tramo a incluir
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "AMBOS", label: "Ambos" },
                  { id: "IDA", label: "Solo IDA" },
                  { id: "VUELTA", label: "Solo VUELTA" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBusTramo(t.id)}
                  className={cn(
                    "h-9 rounded-xl border text-xs font-bold transition",
                    busTramo === t.id
                      ? "border-pine-600 bg-pine-50 text-pine-700 dark:border-pine-500 dark:bg-pine-950/50 dark:text-pine-300"
                      : "border-stone-200 text-stone-600 dark:border-stone-700 dark:text-stone-300"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                Vehículos ({transportVehicles.length})
              </label>
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedVehicleIds(transportVehicles.map((v) => v.id))
                  }
                  className="text-pine-600 hover:underline dark:text-pine-400"
                >
                  Seleccionar todos
                </button>
                <span className="text-stone-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedVehicleIds([])}
                  className="text-stone-500 hover:underline"
                >
                  Ninguno
                </button>
              </div>
            </div>

            {loadingVehicles ? (
              <p className="py-4 text-center text-xs text-stone-500">
                Cargando vehículos...
              </p>
            ) : transportVehicles.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-500 dark:border-stone-700">
                No hay vehículos cargados en este campamento. Se exportará el
                listado general.
              </p>
            ) : (
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {transportVehicles.map((v) => {
                  const checked = selectedVehicleIds.includes(v.id);
                  const occIda = v.pasajeros.filter(
                    (p) => p.tramo === "IDA"
                  ).length;
                  const occVuelta = v.pasajeros.filter(
                    (p) => p.tramo === "VUELTA"
                  ).length;
                  return (
                    <label
                      key={v.id}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition",
                        checked
                          ? "border-pine-600 bg-pine-50/70 dark:border-pine-500 dark:bg-pine-950/40"
                          : "border-stone-200 dark:border-stone-800"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedVehicleIds((prev) => [...prev, v.id]);
                            } else {
                              setSelectedVehicleIds((prev) =>
                                prev.filter((id) => id !== v.id)
                              );
                            }
                          }}
                          className="h-4 w-4 rounded border-stone-300 text-pine-600"
                        />
                        <div>
                          <p className="font-bold text-stone-900 dark:text-stone-100">
                            {v.nombre}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {v.tipo} · {v.tramo}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold tabular-nums text-stone-600 dark:text-stone-400">
                        IDA {occIda}/{v.capacidad_asientos} · VUELTA{" "}
                        {occVuelta}/{v.capacidad_asientos}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBusModalOpen(false)}
              className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={
                downloading !== null ||
                (transportVehicles.length > 0 &&
                  selectedVehicleIds.length === 0)
              }
              onClick={handleGenerateBusPdf}
              className="h-10 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-50"
            >
              {downloading === "transport-pdf"
                ? "Generando..."
                : "Generar PDF"}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
