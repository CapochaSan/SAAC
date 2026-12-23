import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  Gift,
  HeartHandshake,
  Plus,
  Printer,
  Receipt,
  Search,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  ActiveFilterChips,
  FilterBottomSheet,
  FilterTriggerButton,
  type ActiveFilterChip,
} from "@/components/mobile/FilterBottomSheet";
import { CompactStatRow } from "@/components/mobile/CompactStatRow";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { ResponsiveDataList } from "@/components/mobile/ResponsiveDataList";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { EXPENSE_CATEGORIES } from "@/components/modals/QuickExpenseSheet";
import { CamperInstallmentSection } from "@/components/finance/CamperInstallmentSection";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { PageListSkeleton } from "@/components/ui/Skeleton";
import {
  PaymentStatusBadge,
  PaymentStatusDot,
  StatusBadge,
} from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useAccountStatementQuery,
  useEventEnrollmentsQuery,
  useExpensesQuery,
  useFinancialSummaryQuery,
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
import { canAccessFinance, canViewStatements, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { EstadoPago, ExpenseCategory } from "@/types/saac";

export function FinancePage() {
  const roles = useEffectiveRoles();
  const isFinanceAdmin = canAccessFinance(roles);
  const { activeEventId, openQuickPayment, setQuickExpenseOpen } =
    useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [financeTab, setFinanceTab] = useState<
    "resumen" | "cuentas" | "cuotas" | "egresos"
  >(isFinanceAdmin ? "resumen" : "cuentas");
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<
    ExpenseCategory | "ALL"
  >("ALL");

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [debtFilter, setDebtFilter] = useState<
    "ALL" | "CON_DEUDA" | "SIN_DEUDA"
  >("ALL");
  const [accountsPageSize, setAccountsPageSize] = useState<number>(10);
  const [accountsPage, setAccountsPage] = useState<number>(1);
  const [expenseSearch, setExpenseSearch] = useState("");
  const [expensesPageSize, setExpensesPageSize] = useState<number>(10);
  const [expensesPage, setExpensesPage] = useState<number>(1);
  const [statementInscriptionId, setStatementInscriptionId] = useState<
    number | null
  >(null);
  const [offeringModalOpen, setOfferingModalOpen] = useState(false);

  // Offering fund form state
  const [fundOrigen, setFundOrigen] = useState("Ofrenda Iglesia Central");
  const [fundMonto, setFundMonto] = useState("");
  const [fundSaving, setFundSaving] = useState(false);

  // Manual tariff override state inside statement sheet
  const [overrideTarifa, setOverrideTarifa] = useState("");
  const [overrideMotivo, setOverrideMotivo] = useState("");
  const [overrideSaving, setOverrideSaving] = useState(false);

  // Installment templates & receipt menu state
  const [tplNombre, setTplNombre] = useState("");
  const [tplEsDefault, setTplEsDefault] = useState(false);
  const [tplCuotas, setTplCuotas] = useState<
    Array<{ nombre: string; monto: string; fecha_vencimiento: string }>
  >([
    {
      nombre: "Cuota 1",
      monto: "",
      fecha_vencimiento: new Date().toISOString().slice(0, 10),
    },
  ]);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [genMode, setGenMode] = useState<"fixed" | "percent">("fixed");
  const [genCount, setGenCount] = useState("3");
  const [genFixedAmount, setGenFixedAmount] = useState("");
  const [genBaseTotal, setGenBaseTotal] = useState("");
  const [genPercent, setGenPercent] = useState("0");
  const [genFirstDate, setGenFirstDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [planNombre, setPlanNombre] = useState("");
  const [planMonto, setPlanMonto] = useState("");
  const [planVencimiento, setPlanVencimiento] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [savingPlan, setSavingPlan] = useState(false);
  const [openReceiptId, setOpenReceiptId] = useState<number | null>(null);
  const [mobileAccountFiltersOpen, setMobileAccountFiltersOpen] =
    useState(false);

  const { data: installmentPlans = [] } = useQuery({
    queryKey: ["installment-plans", activeEventId],
    enabled: Boolean(activeEventId && isFinanceAdmin),
    queryFn: () => saacApi.listInstallmentPlans(activeEventId!),
  });

  const { data: installmentTemplates = [] } = useQuery({
    queryKey: ["installment-templates", activeEventId],
    enabled: Boolean(activeEventId && isFinanceAdmin),
    queryFn: () => saacApi.listInstallmentTemplates(activeEventId!),
  });

  const { data: installmentsOverview } = useQuery({
    queryKey: ["installments-overview", activeEventId],
    enabled: Boolean(activeEventId && isFinanceAdmin),
    queryFn: () => saacApi.getEventInstallmentsOverview(activeEventId!),
  });

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId || !tplNombre.trim()) return;
    const validCuotas = tplCuotas.filter(
      (c) => c.nombre.trim() && Number(c.monto) > 0 && c.fecha_vencimiento
    );
    if (validCuotas.length === 0) {
      showSnackbar({
        message: "Agregá al menos una cuota con monto válido.",
        tone: "warning",
      });
      return;
    }
    setSavingTemplate(true);
    try {
      await saacApi.createInstallmentTemplate(activeEventId, {
        nombre: tplNombre.trim(),
        es_default: tplEsDefault,
        cuotas: validCuotas.map((c, idx) => ({
          nombre: c.nombre.trim(),
          monto: Number(c.monto).toFixed(2),
          fecha_vencimiento: c.fecha_vencimiento,
          orden: idx + 1,
        })),
      });
      setTplNombre("");
      setTplEsDefault(false);
      setTplCuotas([
        {
          nombre: "Cuota 1",
          monto: "",
          fecha_vencimiento: new Date().toISOString().slice(0, 10),
        },
      ]);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["installment-templates", activeEventId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["installments-overview", activeEventId],
        }),
      ]);
      showSnackbar({
        message: "Plantilla de plan de cuotas creada.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo crear la plantilla.",
        tone: "error",
      });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (templateId: number) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteInstallmentTemplate(activeEventId, templateId);
      await queryClient.invalidateQueries({
        queryKey: ["installment-templates", activeEventId],
      });
      showSnackbar({ message: "Plantilla eliminada.", tone: "info" });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo eliminar la plantilla.",
        tone: "error",
      });
    }
  };

  const handleCreateInstallmentPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId || !planNombre.trim() || !planMonto) return;
    const numeric = Number(planMonto);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    setSavingPlan(true);
    try {
      await saacApi.createInstallmentPlan(activeEventId, {
        nombre: planNombre.trim(),
        monto: numeric.toFixed(2),
        fecha_vencimiento: planVencimiento,
        orden: installmentPlans.length + 1,
      });
      setPlanNombre("");
      setPlanMonto("");
      await queryClient.invalidateQueries({
        queryKey: ["installment-plans", activeEventId],
      });
      showSnackbar({
        message: "Cuota agregada al plan del campamento.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo guardar la cuota.",
        tone: "error",
      });
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeleteInstallmentPlan = async (planId: number) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteInstallmentPlan(activeEventId, planId);
      await queryClient.invalidateQueries({
        queryKey: ["installment-plans", activeEventId],
      });
      showSnackbar({ message: "Cuota eliminada del plan.", tone: "info" });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo eliminar la cuota.",
        tone: "error",
      });
    }
  };

  const handleCopyWhatsAppReceipt = async (
    personaNombre: string,
    monto: string,
    descripcion: string,
    fecha: string,
    saldoFaltante: string
  ) => {
    setOpenReceiptId(null);
    const text = [
      `✅ *Comprobante de Pago - Iglesia Río de Vida (Río II)*`,
      `👤 Participante: ${personaNombre}`,
      `💵 Monto abonado: ${formatARS(monto)}`,
      `📝 Concepto: ${descripcion}`,
      `📅 Fecha: ${formatDateAR(fecha)}`,
      `💳 Saldo restante: ${formatARS(saldoFaltante)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showSnackbar({
        message: "Resumen copiado al portapapeles para WhatsApp.",
        tone: "success",
      });
    } catch {
      showSnackbar({
        message: "No se pudo copiar al portapapeles.",
        tone: "error",
      });
    }
  };

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const { data: pendingBalances } = usePendingBalancesQuery(
    activeEventId,
    isFinanceAdmin || canViewStatements(roles)
  );
  const pendingDebtByInscriptionId = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of pendingBalances?.items ?? []) {
      map.set(item.inscripcion_id, String(item.saldo_faltante));
    }
    return map;
  }, [pendingBalances?.items]);
  const { data: summary } = useFinancialSummaryQuery(
    activeEventId,
    isFinanceAdmin
  );
  const { data: expensesData, isLoading: loadingExpenses } = useExpensesQuery(
    activeEventId,
    expenseCategoryFilter,
    isFinanceAdmin
  );
  const { data: statement, isLoading: loadingStatement } =
    useAccountStatementQuery(statementInscriptionId);

  const handleDeleteExpense = async (expenseId: number, concept: string) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteExpense(activeEventId, expenseId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["expenses", activeEventId] }),
        queryClient.invalidateQueries({
          queryKey: ["financial-summary", activeEventId],
        }),
      ]);
      showSnackbar({
        message: `Egreso "${concept}" eliminado.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo eliminar el egreso.",
        tone: "error",
      });
    }
  };

  const filteredEnrollments = useMemo(() => {
    const q = debouncedSearch
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    return enrollments.filter((enr) => {
      if (statusFilter !== "ALL" && enr.estado_pago !== statusFilter) {
        return false;
      }
      if (roleFilter !== "ALL" && enr.rol_evento !== roleFilter) {
        return false;
      }
      if (debtFilter !== "ALL") {
        const isPaid =
          enr.estado_pago === "COMPLETAMENTE_PAGO" ||
          enr.estado_pago === "Pagado" ||
          enr.estado_pago === "Becado" ||
          toNumber(enr.tarifa_asignada) <= 0;
        if (debtFilter === "CON_DEUDA" && isPaid) return false;
        if (debtFilter === "SIN_DEUDA" && !isPaid) return false;
      }
      if (!q) return true;
      const name = (enr.persona?.nombre_completo ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      const dni = (enr.persona?.dni ?? "").toLowerCase();
      return name.includes(q) || dni.includes(q);
    });
  }, [enrollments, debouncedSearch, statusFilter, roleFilter, debtFilter]);

  useEffect(() => {
    setAccountsPage(1);
  }, [debouncedSearch, statusFilter, roleFilter, debtFilter, accountsPageSize]);

  const accountsTotalPages = Math.max(
    1,
    Math.ceil(filteredEnrollments.length / accountsPageSize)
  );
  const safeAccountsPage = Math.min(accountsPage, accountsTotalPages);
  const accountsStartIdx = (safeAccountsPage - 1) * accountsPageSize;
  const paginatedEnrollments = filteredEnrollments.slice(
    accountsStartIdx,
    accountsStartIdx + accountsPageSize
  );

  const filteredExpenses = useMemo(() => {
    const items = expensesData?.items ?? [];
    const q = expenseSearch
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    if (!q) return items;
    return items.filter((exp) =>
      exp.concept
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .includes(q)
    );
  }, [expensesData?.items, expenseSearch]);

  useEffect(() => {
    setExpensesPage(1);
  }, [expenseSearch, expenseCategoryFilter, expensesPageSize]);

  const expensesTotalPages = Math.max(
    1,
    Math.ceil(filteredExpenses.length / expensesPageSize)
  );
  const safeExpensesPage = Math.min(expensesPage, expensesTotalPages);
  const expensesStartIdx = (safeExpensesPage - 1) * expensesPageSize;
  const paginatedExpenses = filteredExpenses.slice(
    expensesStartIdx,
    expensesStartIdx + expensesPageSize
  );

  const suggestions = useMemo(
    () =>
      enrollments
        .filter((e) => {
          const q = search.trim().toLowerCase();
          if (!q) return false;
          return (
            (e.persona?.nombre_completo ?? "").toLowerCase().includes(q) ||
            (e.persona?.dni ?? "").includes(q)
          );
        })
        .map((e) => ({
          id: e.id,
          label: e.persona?.nombre_completo ?? `Inscripción #${e.id}`,
          meta: `DNI ${e.persona?.dni ?? "-"}`,
        })),
    [enrollments, search]
  );

  const handleRegisterOfferingFund = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeEventId) return;
    const amount = Number(fundMonto);
    if (!Number.isFinite(amount) || amount <= 0) return;

    setFundSaving(true);
    try {
      await saacApi.createOfferingFund({
        evento_id: activeEventId,
        origen: fundOrigen.trim(),
        monto_total: amount.toFixed(2),
        fecha_ingreso: new Date().toISOString().slice(0, 10),
      });
      await queryClient.invalidateQueries({ queryKey: ["financial-summary"] });
      showSnackbar({
        message: "Ingreso al pozo de ofrendas registrado.",
        tone: "success",
      });
      setFundMonto("");
      setOfferingModalOpen(false);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error registrando pozo de ofrendas.",
        tone: "error",
      });
    } finally {
      setFundSaving(false);
    }
  };

  const handleTariffOverride = async (event: FormEvent) => {
    event.preventDefault();
    if (!statementInscriptionId) return;
    const newTariff = Number(overrideTarifa);
    if (!Number.isFinite(newTariff) || newTariff < 0) return;

    setOverrideSaving(true);
    try {
      await saacApi.overrideTariff(statementInscriptionId, {
        nueva_tarifa: newTariff.toFixed(2),
        motivo: overrideMotivo.trim(),
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["statement", statementInscriptionId],
        }),
        queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      ]);
      showSnackbar({
        message: "Tarifa actualizada y auditada correctamente.",
        tone: "success",
      });
      setOverrideTarifa("");
      setOverrideMotivo("");
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo sobreescribir la tarifa.",
        tone: "error",
      });
    } finally {
      setOverrideSaving(false);
    }
  };

  const clearAccountFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatusFilter("ALL");
    setRoleFilter("ALL");
    setDebtFilter("ALL");
  };

  const accountFilterChips: ActiveFilterChip[] = [
    ...(statusFilter !== "ALL"
      ? [
          {
            id: "st",
            label:
              statusFilter === "COMPLETAMENTE_PAGO"
                ? "Pago: Completo"
                : statusFilter === "PARCIALMENTE_PAGO"
                ? "Pago: Parcial"
                : "Pago: Sin saldo",
            onRemove: () => setStatusFilter("ALL"),
          },
        ]
      : []),
    ...(roleFilter !== "ALL"
      ? [
          {
            id: "rol",
            label: `Rol: ${roleFilter}`,
            onRemove: () => setRoleFilter("ALL"),
          },
        ]
      : []),
    ...(debtFilter !== "ALL"
      ? [
          {
            id: "debt",
            label:
              debtFilter === "CON_DEUDA" ? "Con deuda" : "Sin deuda",
            onRemove: () => setDebtFilter("ALL"),
          },
        ]
      : []),
  ];

  const renderFinanceTabContent = (tabId: "resumen" | "cuentas" | "cuotas" | "egresos") => (
    <div className="space-y-4">
      {/* TAB 1: RESUMEN */}
      {isFinanceAdmin && tabId === "resumen" && (
        <div className="space-y-4">
          {summary && (
            <>
              {/* Mobile compact flat KPIs */}
              <div className="space-y-3 md:hidden">
                <CompactStatRow
                  hero={{
                    label: "Balance Neto en Caja",
                    value: formatARS(
                      summary.balance_neto_caja ?? summary.total_pagos_directos
                    ),
                    subtitle: "Ingresos Directos - Egresos acumulados",
                    tone:
                      toNumber(summary.balance_neto_caja ?? 0) < 0
                        ? "danger"
                        : "pine",
                    badge: (
                      <span className="text-[12px] font-semibold tabular-nums text-pine-700 dark:text-pine-200">
                        {formatPercent(summary.porcentaje_ejecucion_presupuesto)}
                      </span>
                    ),
                    progressPct: Math.min(
                      100,
                      toNumber(summary.porcentaje_ejecucion_presupuesto)
                    ),
                  }}
                  items={[
                    {
                      id: "m-ingresos",
                      label: "Total Ingresos",
                      value: formatARS(
                        summary.total_ingresos ??
                          summary.total_recaudado_imputado
                      ),
                      tone: "emerald",
                    },
                    {
                      id: "m-egresos",
                      label: "Total Egresos",
                      value: formatARS(summary.total_egresos ?? 0),
                      tone: "terracotta",
                    },
                    {
                      id: "m-efectivo",
                      label: "Efectivo",
                      value: formatARS(summary.total_efectivo),
                    },
                    {
                      id: "m-transf",
                      label: "Transferencias",
                      value: formatARS(summary.total_transferencias),
                    },
                    {
                      id: "m-ventas",
                      label: "Ventas",
                      value: formatARS(summary.total_ventas_autogestion),
                      tone: "pine",
                    },
                    {
                      id: "m-ofrendas",
                      label: "Ofrendas Asig.",
                      value: formatARS(summary.total_ofrendas_asignadas),
                      subtitle: `Disp: ${formatARS(summary.total_ofrendas_sin_asignar)}`,
                    },
                  ]}
                />

                <CompactStatRow
                  items={[
                    {
                      id: "m-cuota-aldia",
                      label: "Al día",
                      value: installmentsOverview?.total_al_dia ?? 0,
                      tone: "emerald",
                    },
                    {
                      id: "m-cuota-parcial",
                      label: "Parciales",
                      value: installmentsOverview?.total_con_parciales ?? 0,
                      tone: "terracotta",
                    },
                    {
                      id: "m-cuota-venc",
                      label: "Vencidas",
                      value: installmentsOverview?.total_con_vencidas ?? 0,
                      tone: "danger",
                    },
                    {
                      id: "m-cuota-sinplan",
                      label: "Sin plan",
                      value: installmentsOverview?.total_sin_plan ?? 0,
                    },
                  ]}
                />
              </div>

              {/* Desktop KPI cards preserved */}
              <div className="hidden space-y-3 md:block">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Card className="border-emerald-200/80 dark:border-emerald-900/60">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        Total Ingresos
                      </p>
                      <ArrowDownLeft className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
                    </div>
                    <p className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatARS(
                        summary.total_ingresos ?? summary.total_recaudado_imputado
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-stone-500">
                      Directos ({formatARS(summary.total_pagos_directos)}) + Ventas +
                      Ofrendas
                    </p>
                  </Card>

                  <Card className="border-terracotta-200/80 dark:border-orange-900/60">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        Total Egresos
                      </p>
                      <ArrowUpRight className="h-4 w-4 text-terracotta-500" strokeWidth={1.75} />
                    </div>
                    <p className="mt-1 text-xl font-extrabold tabular-nums text-terracotta-600 dark:text-orange-400">
                      {formatARS(summary.total_egresos ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-stone-500">
                      Efectivo: {formatARS(summary.egresos_efectivo ?? 0)} · Transf.:{" "}
                      {formatARS(summary.egresos_transferencia ?? 0)}
                    </p>
                  </Card>

                  <Card className="border-pine-200/90 dark:border-pine-800/80">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        Balance Neto en Caja
                      </p>
                      <Wallet className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                    </div>
                    <p
                      className={cn(
                        "mt-1 text-xl font-extrabold tabular-nums",
                        toNumber(summary.balance_neto_caja ?? 0) < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-pine-700 dark:text-pine-300"
                      )}
                    >
                      {formatARS(
                        summary.balance_neto_caja ?? summary.total_pagos_directos
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      Ingresos Directos - Egresos acumulados
                    </p>
                  </Card>
                </div>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <Card>
                    <p className="text-[11px] font-semibold text-stone-500">
                      Cobros Efectivo
                    </p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-stone-900 dark:text-stone-100">
                      {formatARS(summary.total_efectivo)}
                    </p>
                  </Card>
                  <Card>
                    <p className="text-[11px] font-semibold text-stone-500">
                      Transferencias
                    </p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-stone-900 dark:text-stone-100">
                      {formatARS(summary.total_transferencias)}
                    </p>
                  </Card>
                  <Card>
                    <p className="text-[11px] font-semibold text-stone-500">
                      Crédito Ventas
                    </p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-pine-700 dark:text-pine-300">
                      {formatARS(summary.total_ventas_autogestion)}
                    </p>
                  </Card>
                  <Card>
                    <p className="text-[11px] font-semibold text-stone-500">
                      Ofrendas (Asig. / Disp.)
                    </p>
                    <p className="mt-1 text-sm font-extrabold tabular-nums text-stone-900 dark:text-stone-100">
                      {formatARS(summary.total_ofrendas_asignadas)}{" "}
                      <span className="text-xs font-semibold text-stone-500">
                        / {formatARS(summary.total_ofrendas_sin_asignar)}
                      </span>
                    </p>
                  </Card>
                  <Card className="col-span-2 lg:col-span-1">
                    <p className="text-[11px] font-semibold text-stone-500">
                      Ejecución Global
                    </p>
                    <p className="mt-1 text-base font-extrabold tabular-nums text-pine-700 dark:text-pine-300">
                      {formatPercent(summary.porcentaje_ejecucion_presupuesto)}
                    </p>
                  </Card>
                </div>
              </div>
            </>
          )}

          {/* Desktop Estado visual de Cuotas */}
          <Card className="hidden p-4 md:block">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500">
              <Calendar className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
              Estado de Cuotas del Campamento
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/20">
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Al día
                </p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-emerald-800 dark:text-emerald-200">
                  {installmentsOverview?.total_al_dia ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Con pagos parciales
                </p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-amber-800 dark:text-amber-200">
                  {installmentsOverview?.total_con_parciales ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-red-200/80 bg-red-50/50 p-3 dark:border-red-900/60 dark:bg-red-950/20">
                <p className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                  Con cuotas vencidas
                </p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-red-800 dark:text-red-200">
                  {installmentsOverview?.total_con_vencidas ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-surface-subtle/60 p-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="text-[11px] font-semibold text-stone-500">
                  Sin plan asignado
                </p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-stone-800 dark:text-stone-200">
                  {installmentsOverview?.total_sin_plan ?? 0}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: PLANES DE CUOTAS */}
      {isFinanceAdmin && tabId === "cuotas" && (
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                Plantillas de Planes de Cuotas
              </h3>
              <p className="text-xs text-stone-500">
                Creá planes estándar (Contado, 3 cuotas, 6 cuotas...) para
                asignar luego a cada participante.
              </p>
            </div>

            {installmentTemplates.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {installmentTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-2xl border border-stone-200/80 bg-surface-subtle/50 p-4 dark:border-stone-800 dark:bg-surface-darkSubtle"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                            {tpl.nombre}
                          </h4>
                          {tpl.es_default && (
                            <StatusBadge label="Por defecto" variant="pine" />
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500">
                          {tpl.cuotas.length} cuota
                          {tpl.cuotas.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTemplate(tpl.id)}
                        className="text-stone-400 hover:text-red-600"
                        title="Eliminar plantilla"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <ul className="mt-2.5 space-y-1 text-xs">
                      {tpl.cuotas.map((c) => (
                        <li
                          key={c.id}
                          className="flex justify-between text-stone-700 dark:text-stone-300"
                        >
                          <span>
                            {c.nombre} (vence {formatDateAR(c.fecha_vencimiento)})
                          </span>
                          <span className="font-bold">
                            {formatARS(c.monto)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleCreateTemplate}
              className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
            >
              {/* Block A: Name & default */}
              <div className="space-y-3 p-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Nueva Plantilla
                </h4>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    required
                    value={tplNombre}
                    onChange={(e) => setTplNombre(e.target.value)}
                    placeholder="Nombre (ej. Plan 3 Cuotas)"
                    className="h-11 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:h-10 md:rounded-xl md:text-sm"
                  />
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text)] sm:min-h-0">
                    <input
                      type="checkbox"
                      checked={tplEsDefault}
                      onChange={(e) => setTplEsDefault(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 text-pine-600"
                    />
                    Usar como plan sugerido
                  </label>
                </div>
              </div>

              {/* Block B: Flattened Quick Generator */}
              <div className="space-y-3 bg-[var(--surface-subtle)]/50 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Generador rápido de cuotas
                  </span>
                  <div className="grid grid-cols-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold sm:inline-flex">
                    <button
                      type="button"
                      onClick={() => setGenMode("fixed")}
                      className={cn(
                        "min-h-[36px] rounded-md px-2.5 py-1 transition sm:min-h-0",
                        genMode === "fixed"
                          ? "bg-pine-600 text-white"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      Monto fijo
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenMode("percent")}
                      className={cn(
                        "min-h-[36px] rounded-md px-2.5 py-1 transition sm:min-h-0",
                        genMode === "percent"
                          ? "bg-pine-600 text-white"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      Total + %
                    </button>
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="min-w-0">
                    <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                      Cant. cuotas
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={genCount}
                      onChange={(e) => setGenCount(e.target.value)}
                      className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--text)] md:h-9 md:text-xs"
                    />
                  </div>
                  {genMode === "fixed" ? (
                    <div className="min-w-0 sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                        Precio por cuota (ARS)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        value={genFixedAmount}
                        onChange={(e) => setGenFixedAmount(e.target.value)}
                        placeholder="Ej. 35000"
                        className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--text)] md:h-9 md:text-xs"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                          Monto base (ARS)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          value={genBaseTotal}
                          onChange={(e) => setGenBaseTotal(e.target.value)}
                          placeholder="Ej. 120000"
                          className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--text)] md:h-9 md:text-xs"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                          Recargo / Desc. (%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={genPercent}
                          onChange={(e) => setGenPercent(e.target.value)}
                          placeholder="Ej. 10 o -5"
                          className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] tabular-nums text-[var(--text)] md:h-9 md:text-xs"
                        />
                      </div>
                    </>
                  )}
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                      1° vencimiento
                    </label>
                    <input
                      type="date"
                      value={genFirstDate}
                      onChange={(e) => setGenFirstDate(e.target.value)}
                      className="ios-date-input rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] md:min-h-[36px] md:h-9 md:text-xs"
                    />
                  </div>
                  <div className="col-span-2 flex items-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => {
                        const count = Math.max(
                          1,
                          Math.min(24, Math.floor(Number(genCount) || 1))
                        );
                        let perInstallment = 0;
                        if (genMode === "fixed") {
                          perInstallment = Number(genFixedAmount) || 0;
                        } else {
                          const base = Number(genBaseTotal) || 0;
                          const pct = Number(genPercent) || 0;
                          const totalWithPct = base * (1 + pct / 100);
                          perInstallment =
                            Math.round((totalWithPct / count) * 100) / 100;
                        }
                        if (perInstallment <= 0) {
                          showSnackbar({
                            message:
                              "Ingresá un monto válido para generar las cuotas.",
                            tone: "error",
                          });
                          return;
                        }
                        const start = genFirstDate
                          ? new Date(`${genFirstDate}T00:00:00`)
                          : new Date();
                        const rows = Array.from({ length: count }, (_, idx) => {
                          const d = new Date(start);
                          d.setMonth(d.getMonth() + idx);
                          const iso = d.toISOString().slice(0, 10);
                          return {
                            nombre: `Cuota ${idx + 1}`,
                            monto: String(perInstallment),
                            fecha_vencimiento: iso,
                          };
                        });
                        setTplCuotas(rows);
                      }}
                      className="min-h-[44px] w-full rounded-lg bg-pine-600 px-3 text-xs font-semibold text-white hover:bg-pine-700 md:min-h-0 md:h-9"
                    >
                      Generar cuotas
                    </button>
                  </div>
                </div>
              </div>

              {/* Block C: Editable Installment Rows */}
              <div className="divide-y divide-[var(--border)]">
                {tplCuotas.map((c, idx) => (
                  <div
                    key={idx}
                    className="space-y-2.5 p-4 md:grid md:grid-cols-[1fr_140px_160px_44px] md:items-end md:gap-2.5 md:space-y-0 md:py-3"
                  >
                    <div className="flex items-end gap-2 md:block">
                      <div className="min-w-0 flex-1">
                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)] md:hidden">
                          Nombre cuota
                        </label>
                        <input
                          type="text"
                          required
                          value={c.nombre}
                          onChange={(e) =>
                            setTplCuotas((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, nombre: e.target.value }
                                  : row
                              )
                            )
                          }
                          placeholder="Nombre cuota"
                          className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[14px] text-[var(--text)] md:h-9 md:bg-[var(--surface)] md:text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setTplCuotas((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label={`Eliminar ${c.nombre || "cuota"}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-red-600 md:hidden"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </div>
                    <div className="grid min-w-0 grid-cols-2 gap-2.5 md:contents">
                      <div className="min-w-0">
                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)] md:hidden">
                          Monto (ARS)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          required
                          value={c.monto}
                          onChange={(e) =>
                            setTplCuotas((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, monto: e.target.value }
                                  : row
                              )
                            )
                          }
                          placeholder="Monto ARS"
                          className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[14px] tabular-nums text-[var(--text)] md:h-9 md:bg-[var(--surface)] md:text-xs"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)] md:hidden">
                          Vencimiento
                        </label>
                        <input
                          type="date"
                          required
                          value={c.fecha_vencimiento}
                          onChange={(e) =>
                            setTplCuotas((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, fecha_vencimiento: e.target.value }
                                  : row
                              )
                            )
                          }
                          className="ios-date-input rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[14px] text-[var(--text)] md:min-h-[36px] md:h-9 md:bg-[var(--surface)] md:text-xs"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setTplCuotas((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Eliminar ${c.nombre || "cuota"}`}
                      className="hidden h-9 w-[44px] items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-600 md:flex"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Footer actions */}
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setTplCuotas((prev) => [
                        ...prev,
                        {
                          nombre: `Cuota ${prev.length + 1}`,
                          monto: "",
                          fecha_vencimiento: new Date().toISOString().slice(0, 10),
                        },
                      ])
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-pine-700 hover:underline dark:text-pine-300 sm:min-h-0"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Agregar cuota
                  </button>
                  {tplCuotas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstValid = tplCuotas.find(
                          (row) => Number(row.monto) > 0
                        )?.monto;
                        if (!firstValid) {
                          showSnackbar({
                            message:
                              "Completá el monto en al menos una cuota para igualarlas.",
                            tone: "info",
                          });
                          return;
                        }
                        setTplCuotas((prev) =>
                          prev.map((row) => ({ ...row, monto: firstValid }))
                        );
                      }}
                      className="min-h-[44px] text-xs font-medium text-[var(--text-muted)] hover:text-pine-700 hover:underline dark:hover:text-pine-300 sm:min-h-0"
                    >
                      Aplicar mismo monto a todas
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="min-h-[44px] w-full rounded-lg bg-pine-600 px-5 text-xs font-semibold text-white hover:bg-pine-700 disabled:opacity-50 sm:w-auto md:h-9"
                >
                  {savingTemplate ? "Guardando..." : "Guardar plantilla"}
                </button>
              </div>
            </form>
          </Card>

          <Card className="space-y-3 p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Cuotas del Plan General ({installmentPlans.length})
            </h3>
            {installmentPlans.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {installmentPlans.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-surface-subtle/60 px-3 py-2 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
                  >
                    <div>
                      <p className="font-bold text-stone-900 dark:text-stone-100">
                        {pl.nombre}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {formatARS(pl.monto)} · Vence{" "}
                        {formatDateAR(pl.fecha_vencimiento)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteInstallmentPlan(pl.id)}
                      title="Eliminar cuota"
                      className="text-stone-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={handleCreateInstallmentPlan}
              className="grid grid-cols-1 gap-2 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={planNombre}
                onChange={(e) => setPlanNombre(e.target.value)}
                placeholder="Nombre (ej. Cuota 1)"
                className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={planMonto}
                onChange={(e) => setPlanMonto(e.target.value)}
                placeholder="Monto ARS"
                className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <input
                type="date"
                required
                value={planVencimiento}
                onChange={(e) => setPlanVencimiento(e.target.value)}
                className="ios-date-input rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] md:min-h-[36px] md:h-9 md:rounded-xl md:text-xs"
              />
              <button
                type="submit"
                disabled={savingPlan}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-pine-600 px-3 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingPlan ? "Guardando..." : "Agregar cuota general"}
              </button>
            </form>
          </Card>
        </div>
      )}

      {tabId === "egresos" && isFinanceAdmin ? (
        <div className="space-y-4">
          {/* Category Breakdown Row */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {EXPENSE_CATEGORIES.map((cat) => {
              const catTotal =
                summary?.egresos_por_categoria?.[cat.id] ??
                expensesData?.desglose_por_categoria?.[cat.id] ??
                0;
              const active = expenseCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setExpenseCategoryFilter(active ? "ALL" : cat.id)
                  }
                  className={cn(
                    "rounded-2xl border p-3 text-left transition",
                    active
                      ? "border-terracotta-500 bg-terracotta-50 dark:bg-orange-950/50"
                      : "border-stone-200 bg-surface-light hover:border-stone-300 dark:border-stone-800 dark:bg-surface-dark"
                  )}
                >
                  <p className="truncate text-[10px] font-bold uppercase tracking-wider text-stone-500">
                    {cat.id}
                  </p>
                  <p className="mt-1 text-sm font-extrabold text-stone-900 dark:text-stone-100">
                    {formatARS(catTotal)}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Filter bar + Search + Add Expense */}
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  placeholder="Buscar egreso por concepto..."
                  className="h-9 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-9 pr-3 text-xs dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
              <button
                type="button"
                onClick={() => setQuickExpenseOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-terracotta-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-terracotta-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo Egreso
              </button>
            </div>
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto md:flex-wrap">
              <button
                type="button"
                onClick={() => setExpenseCategoryFilter("ALL")}
                className={cn(
                  "min-h-[38px] shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                  expenseCategoryFilter === "ALL"
                    ? "border-terracotta-500 bg-terracotta-500 text-white"
                    : "border-stone-200 bg-surface-subtle text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                )}
              >
                Todas las categorías
              </button>
              {EXPENSE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setExpenseCategoryFilter(cat.id)}
                  className={cn(
                    "min-h-[38px] shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    expenseCategoryFilter === cat.id
                      ? "border-terracotta-500 bg-terracotta-500 text-white"
                      : "border-stone-200 bg-surface-subtle text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                  )}
                >
                  {cat.id}
                </button>
              ))}
            </div>
          </Card>

          {/* Expense Transactions List */}
          <div className="space-y-2.5">
            {loadingExpenses ? (
              <PageListSkeleton rows={5} withStats={false} />
            ) : filteredExpenses.length === 0 ? (
              <Card className="py-10 text-center text-sm text-stone-500">
                No hay egresos registrados para esta selección.
              </Card>
            ) : (
              paginatedExpenses.map((exp) => (
                <Card
                  key={exp.id}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-terracotta-50 text-terracotta-600 dark:bg-orange-950/60 dark:text-orange-300">
                      <Receipt className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                          {exp.concept}
                        </p>
                        <StatusBadge label={exp.category} variant="terracotta" />
                        <StatusBadge
                          label={exp.payment_method}
                          variant="neutral"
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        {formatDateAR(exp.date)}
                        {exp.receipt_url ? ` · Comp: ${exp.receipt_url}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="text-base font-extrabold text-terracotta-600 dark:text-orange-400">
                      -{formatARS(exp.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id, exp.concept)}
                      title="Eliminar egreso"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              ))
            )}
          </div>

          {filteredExpenses.length > 0 && (
            <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3 text-xs text-stone-600 dark:text-stone-400">
                <span>
                  Mostrando{" "}
                  <strong className="text-stone-900 dark:text-stone-100">
                    {expensesStartIdx + 1}–
                    {Math.min(
                      expensesStartIdx + expensesPageSize,
                      filteredExpenses.length
                    )}
                  </strong>{" "}
                  de{" "}
                  <strong className="text-stone-900 dark:text-stone-100">
                    {filteredExpenses.length}
                  </strong>
                </span>
                <select
                  value={expensesPageSize}
                  onChange={(e) => setExpensesPageSize(Number(e.target.value))}
                  aria-label="Egresos por página"
                  className="h-8 rounded-lg border border-stone-200 bg-surface-light px-2 text-xs font-semibold text-stone-800 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  {[10, 25, 50, 100].map((s) => (
                    <option key={s} value={s}>
                      {s} por página
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeExpensesPage <= 1}
                  onClick={() => setExpensesPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </button>
                <span className="px-2 text-xs font-semibold tabular-nums">
                  {safeExpensesPage} / {expensesTotalPages}
                </span>
                <button
                  type="button"
                  disabled={safeExpensesPage >= expensesTotalPages}
                  onClick={() =>
                    setExpensesPage((p) => Math.min(expensesTotalPages, p + 1))
                  }
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                >
                  Siguiente
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          )}
        </div>
      ) : tabId === "cuentas" ? (
        <>
          {/* Mobile Search + FilterSheet Trigger */}
          <div className="space-y-2 md:hidden">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setDebouncedSearch(e.target.value);
                  }}
                  placeholder="Buscar por nombre o DNI..."
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-[15px] text-[var(--text)] outline-none focus:border-pine-500"
                />
              </div>
              <FilterTriggerButton
                activeCount={accountFilterChips.length}
                onClick={() => setMobileAccountFiltersOpen(true)}
              />
            </div>

            <ActiveFilterChips
              chips={accountFilterChips}
              onClearAll={clearAccountFilters}
            />

            <FilterBottomSheet
              open={mobileAccountFiltersOpen}
              onClose={() => setMobileAccountFiltersOpen(false)}
              title="Filtrar cuentas"
              resultCount={filteredEnrollments.length}
              onClear={clearAccountFilters}
            >
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Estado de pago
                </label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
                >
                  <option value="ALL">Todos</option>
                  <option value="COMPLETAMENTE_PAGO">Completamente Pago</option>
                  <option value="PARCIALMENTE_PAGO">Parcialmente Pago</option>
                  <option value="SIN_SALDO_A_FAVOR">Sin Saldo</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Rol
                </label>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
                >
                  <option value="ALL">Todos</option>
                  <option value="Acampante">Acampantes</option>
                  <option value="Profe">Profes</option>
                  <option value="Cocina">Cocina</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Deuda
                </label>
                <select
                  value={debtFilter}
                  onChange={(e) =>
                    setDebtFilter(
                      e.target.value as "ALL" | "CON_DEUDA" | "SIN_DEUDA"
                    )
                  }
                  className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
                >
                  <option value="ALL">Todas</option>
                  <option value="CON_DEUDA">Con deuda pendiente</option>
                  <option value="SIN_DEUDA">Sin deuda</option>
                </select>
              </div>
            </FilterBottomSheet>
          </div>

          {/* Desktop Search & Combinable Filters Bar */}
          <Card className="hidden space-y-3 p-4 md:block">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SearchInput
                value={search}
                onChange={setSearch}
                onDebouncedChange={setDebouncedSearch}
                suggestions={suggestions}
                onSelectSuggestion={(s) =>
                  setStatementInscriptionId(Number(s.id))
                }
                placeholder="Buscar participante por nombre o DNI..."
                className="sm:max-w-sm"
              />

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filtrar por estado de pago"
                  className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  <option value="ALL">Pago: Todos</option>
                  <option value="COMPLETAMENTE_PAGO">Completamente Pago</option>
                  <option value="PARCIALMENTE_PAGO">Parcialmente Pago</option>
                  <option value="SIN_SALDO_A_FAVOR">Sin Saldo</option>
                </select>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  aria-label="Filtrar por rol"
                  className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  <option value="ALL">Rol: Todos</option>
                  <option value="Acampante">Acampantes</option>
                  <option value="Profe">Profes</option>
                  <option value="Cocina">Cocina</option>
                </select>

                <select
                  value={debtFilter}
                  onChange={(e) =>
                    setDebtFilter(
                      e.target.value as "ALL" | "CON_DEUDA" | "SIN_DEUDA"
                    )
                  }
                  aria-label="Filtrar por deuda"
                  className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  <option value="ALL">Deuda: Todas</option>
                  <option value="CON_DEUDA">Con deuda pendiente</option>
                  <option value="SIN_DEUDA">Sin deuda</option>
                </select>

                {(search ||
                  statusFilter !== "ALL" ||
                  roleFilter !== "ALL" ||
                  debtFilter !== "ALL") && (
                  <button
                    type="button"
                    onClick={clearAccountFilters}
                    className="inline-flex h-9 items-center gap-1 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-600 hover:bg-surface-subtle dark:border-stone-700 dark:text-stone-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </Card>

          {/* Participant Accounts List */}
          <ResponsiveDataList
            items={paginatedEnrollments}
            keyExtractor={(enr) => enr.id}
            emptyState={
              <Card className="py-10 text-center text-sm text-[var(--text-muted)]">
                No se encontraron cuentas corrientes para los filtros seleccionados.
              </Card>
            }
            renderMobileRow={(enr) => {
              const rawDni = enr.persona?.dni ?? "";
              const cleanDni =
                rawDni && !rawDni.startsWith("SAMI-")
                  ? `DNI ${formatDNI(rawDni)}`
                  : "Sin DNI";
              return {
                title: enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`,
                subtitle: `${cleanDni} · Tarifa ${formatARS(enr.tarifa_asignada)}`,
                onClick: () => setStatementInscriptionId(enr.id),
                showChevron: !isFinanceAdmin,
                topRight: (
                  <PaymentStatusDot
                    status={enr.estado_pago as EstadoPago}
                    debtAmount={pendingDebtByInscriptionId.get(enr.id)}
                  />
                ),
                trailingAction: isFinanceAdmin ? (
                  <button
                    type="button"
                    onClick={() => openQuickPayment(enr.id)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 text-[12px] font-semibold text-pine-700 dark:text-pine-200"
                  >
                    Imputar
                  </button>
                ) : undefined,
              };
            }}
            renderDesktop={() => (
              <div className="space-y-2.5">
                {paginatedEnrollments.map((enr) => (
                  <Card
                    key={enr.id}
                    interactive
                    onClick={() => setStatementInscriptionId(enr.id)}
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                          {enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`}
                        </p>
                        <StatusBadge label={enr.rol_evento} variant="neutral" />
                      </div>
                      <p className="mt-0.5 text-xs tabular-nums text-stone-500 dark:text-stone-400">
                        DNI {enr.persona?.dni ?? "-"} · Tarifa asignada:{" "}
                        <strong className="text-stone-800 dark:text-stone-200">
                          {formatARS(enr.tarifa_asignada)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                      <PaymentStatusBadge status={enr.estado_pago as EstadoPago} />
                      {isFinanceAdmin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openQuickPayment(enr.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-pine-50 px-3 py-1.5 text-xs font-bold text-pine-700 transition hover:bg-pine-100 dark:bg-pine-900/50 dark:text-pine-200"
                        >
                          <Banknote className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Imputar
                        </button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          />

          {filteredEnrollments.length > 0 && (
            <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3 text-xs text-stone-600 dark:text-stone-400">
                <span>
                  Mostrando{" "}
                  <strong className="text-stone-900 dark:text-stone-100">
                    {accountsStartIdx + 1}–
                    {Math.min(
                      accountsStartIdx + accountsPageSize,
                      filteredEnrollments.length
                    )}
                  </strong>{" "}
                  de{" "}
                  <strong className="text-stone-900 dark:text-stone-100">
                    {filteredEnrollments.length}
                  </strong>
                </span>
                <select
                  value={accountsPageSize}
                  onChange={(e) => setAccountsPageSize(Number(e.target.value))}
                  aria-label="Cuentas por página"
                  className="h-8 rounded-lg border border-stone-200 bg-surface-light px-2 text-xs font-semibold text-stone-800 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  {[10, 25, 50, 100].map((s) => (
                    <option key={s} value={s}>
                      {s} por página
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeAccountsPage <= 1}
                  onClick={() => setAccountsPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </button>
                <span className="px-2 text-xs font-semibold tabular-nums">
                  {safeAccountsPage} / {accountsTotalPages}
                </span>
                <button
                  type="button"
                  disabled={safeAccountsPage >= accountsTotalPages}
                  onClick={() =>
                    setAccountsPage((p) => Math.min(accountsTotalPages, p + 1))
                  }
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
                >
                  Siguiente
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          )}
        </>
      ) : null}
    </div>
  );

  const financeHeaderSlot = (
    <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
      <MobilePageHeader
        title="Finanzas"
        primaryAction={
          isFinanceAdmin
            ? {
                label: "Ingreso",
                icon: Plus,
                onClick: () => openQuickPayment(-1),
              }
            : undefined
        }
        overflowTitle="Acciones de Finanzas"
        overflowActions={
          isFinanceAdmin
            ? [
                {
                  id: "fin-expense",
                  label: "Cargar Egreso",
                  description: "Registrar un gasto o salida de caja",
                  icon: ArrowUpRight,
                  tone: "terracotta",
                  onClick: () => setQuickExpenseOpen(true),
                },
                {
                  id: "fin-offering",
                  label: "Pozo Ofrenda",
                  description: "Registrar fondo de ofrenda o beca",
                  icon: HeartHandshake,
                  tone: "pine",
                  onClick: () => setOfferingModalOpen(true),
                },
              ]
            : []
        }
      />

      <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            Finanzas y Cuentas Corrientes
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Saldo Faltante = Tarifa Asignada - (Pagos Directos + Ventas +
            Ofrendas)
          </p>
        </div>

        {isFinanceAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOfferingModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
            >
              <Gift className="h-3.5 w-3.5 text-terracotta-500" strokeWidth={1.75} />
              Pozo Ofrenda
            </button>
            <button
              type="button"
              onClick={() => setQuickExpenseOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-terracotta-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-terracotta-600"
            >
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              Cargar Egreso
            </button>
            <button
              type="button"
              onClick={() => openQuickPayment(-1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Registrar Ingreso
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div>
      {isFinanceAdmin ? (
        <SwipeableTabPager
          ariaLabel="Secciones de finanzas"
          activeTabId={financeTab}
          onTabChange={setFinanceTab}
          headerSlot={financeHeaderSlot}
          tabs={[
            {
              id: "resumen",
              label: "Resumen",
              render: () => renderFinanceTabContent("resumen"),
            },
            {
              id: "cuentas",
              label: "Cuentas",
              count: enrollments.length,
              render: () => renderFinanceTabContent("cuentas"),
            },
            {
              id: "cuotas",
              label: "Planes",
              count: installmentTemplates.length,
              render: () => renderFinanceTabContent("cuotas"),
            },
            {
              id: "egresos",
              label: "Egresos",
              count: expensesData?.total_count ?? 0,
              tone: "terracotta",
              render: () => renderFinanceTabContent("egresos"),
            },
          ]}
        />
      ) : (
        <div className="space-y-4 md:space-y-5">
          {financeHeaderSlot}
          {renderFinanceTabContent("cuentas")}
        </div>
      )}

      {/* Individual Statement Bottom Sheet */}
      <BottomSheet
        open={statementInscriptionId !== null}
        onClose={() => setStatementInscriptionId(null)}
        title={statement?.persona_nombre ?? "Estado de Cuenta Corriente"}
        subtitle={
          statement
            ? `DNI ${statement.persona_dni} · ${statement.rol_evento}`
            : "Detalle de movimientos financieros"
        }
        maxWidthClass="md:max-w-2xl"
      >
        {loadingStatement || !statement ? (
          <p className="py-8 text-center text-xs text-stone-500">
            Cargando cuenta corriente...
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-surface-subtle p-4 dark:border-stone-800 dark:bg-surface-darkSubtle">
              <div>
                <p className="text-xs font-semibold text-stone-500">
                  Saldo Faltante
                </p>
                <p
                  className={cn(
                    "text-2xl font-extrabold",
                    toNumber(statement.saldo_faltante) <= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-stone-900 dark:text-stone-100"
                  )}
                >
                  {formatARS(statement.saldo_faltante)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <PaymentStatusBadge status={statement.estado_pago} />
                <span className="text-xs font-semibold text-stone-500">
                  Cubierto: {formatPercent(statement.porcentaje_cubierto)}
                </span>
              </div>
            </div>

            {/* Primary 1-Click Register Payment CTA inside Statement Sheet */}
            {isFinanceAdmin && (
              <button
                type="button"
                onClick={() => {
                  const id = statement.inscripcion_id;
                  setStatementInscriptionId(null);
                  openQuickPayment(id);
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
              >
                <Banknote className="h-4 w-4" />
                Registrar Pago / Venta / Ofrenda para{" "}
                {statement.persona_nombre.split(" ")[0]}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-800">
                <p className="text-[10px] font-semibold uppercase text-stone-500">
                  Tarifa
                </p>
                <p className="text-xs font-bold">
                  {formatARS(statement.tarifa_asignada)}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-800">
                <p className="text-[10px] font-semibold uppercase text-stone-500">
                  Pagos Directos
                </p>
                <p className="text-xs font-bold text-pine-700 dark:text-pine-300">
                  {formatARS(statement.total_pagos_directos)}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-800">
                <p className="text-[10px] font-semibold uppercase text-stone-500">
                  Ventas
                </p>
                <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  {formatARS(statement.total_credito_ventas)}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-2.5 dark:border-stone-800">
                <p className="text-[10px] font-semibold uppercase text-stone-500">
                  Ofrendas
                </p>
                <p className="text-xs font-bold text-terracotta-600 dark:text-orange-300">
                  {formatARS(statement.total_subsidio_ofrendas)}
                </p>
              </div>
            </div>

            {/* Installment Status inside Statement Sheet */}
            {activeEventId && (
              <CamperInstallmentSection
                eventId={activeEventId}
                inscripcionId={statement.inscripcion_id}
                canEdit={isFinanceAdmin}
              />
            )}

            {/* Movements Ledger */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-500">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Historial de Movimientos ({statement.movimientos.length})
                </h4>
                {isFinanceAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = statement.inscripcion_id;
                      setStatementInscriptionId(null);
                      openQuickPayment(id);
                    }}
                    className="text-xs font-bold text-pine-700 hover:underline dark:text-pine-300"
                  >
                    + Nuevo movimiento
                  </button>
                )}
              </div>

              {statement.movimientos.length === 0 ? (
                <p className="rounded-xl border border-dashed border-stone-200 py-5 text-center text-xs text-stone-400 dark:border-stone-800">
                  Sin movimientos acreditados todavía.
                </p>
              ) : (
                <ul className="space-y-2">
                  {statement.movimientos.map((mov) => (
                    <li
                      key={`${mov.tipo}-${mov.movimiento_id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/80 px-3 py-2.5 text-xs dark:border-stone-800"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-stone-900 dark:text-stone-100">
                          {mov.descripcion}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {formatDateAR(mov.fecha)}
                          {mov.comprobante ? ` · Comp: ${mov.comprobante}` : ""}
                          {mov.porcentaje_cubierto
                            ? ` · ${formatPercent(mov.porcentaje_cubierto)} cubierto`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                          +{formatARS(mov.monto)}
                        </span>
                        {mov.tipo === "PAGO_DIRECTO" && mov.movimiento_id > 0 && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenReceiptId((prev) =>
                                  prev === mov.movimiento_id
                                    ? null
                                    : mov.movimiento_id
                                )
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-semibold text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                            >
                              <Printer className="h-3 w-3" />
                              Comprobante / Ticket
                            </button>
                            {openReceiptId === mov.movimiento_id && (
                              <div className="absolute right-0 top-8 z-30 w-48 rounded-xl border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenReceiptId(null);
                                    void saacApi.downloadPaymentReceipt(
                                      mov.movimiento_id,
                                      "a4"
                                    );
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                                >
                                  <FileText className="h-3.5 w-3.5 text-red-600" />
                                  Descargar PDF (A4)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenReceiptId(null);
                                    void saacApi.downloadPaymentReceipt(
                                      mov.movimiento_id,
                                      "80mm"
                                    );
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                                >
                                  <Receipt className="h-3.5 w-3.5 text-pine-600" />
                                  Ticket 80mm (PDF)
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyWhatsAppReceipt(
                                      statement.persona_nombre,
                                      String(mov.monto),
                                      mov.descripcion,
                                      mov.fecha,
                                      String(statement.saldo_faltante)
                                    )
                                  }
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  Copiar para WhatsApp
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Audited Manual Tariff Override */}
            {isFinanceAdmin && (
              <form
                onSubmit={handleTariffOverride}
                className="rounded-2xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle"
              >
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-pine-600" />
                  Sobreescritura Manual Auditada de Tarifa
                </p>
                {statement.tarifa_override_motivo && (
                  <p className="mb-2 text-[11px] text-amber-800 dark:text-amber-300">
                    Último motivo registrado: {statement.tarifa_override_motivo}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={overrideTarifa}
                    onChange={(e) => setOverrideTarifa(e.target.value)}
                    placeholder="Nueva tarifa ARS"
                    className="h-9 rounded-xl border border-stone-200 bg-surface-light px-3 text-xs dark:border-stone-700 dark:bg-surface-dark"
                  />
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={overrideMotivo}
                    onChange={(e) => setOverrideMotivo(e.target.value)}
                    placeholder="Motivo obligatorio (auditoría)"
                    className="h-9 rounded-xl border border-stone-200 bg-surface-light px-3 text-xs sm:col-span-2 dark:border-stone-700 dark:bg-surface-dark"
                  />
                </div>
                <div className="mt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={overrideSaving}
                    className="rounded-xl bg-stone-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-60 dark:bg-stone-100 dark:text-stone-900"
                  >
                    {overrideSaving ? "Aplicando..." : "Guardar Excepción"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Offering Pool Deposit Sheet */}
      <BottomSheet
        open={offeringModalOpen}
        onClose={() => setOfferingModalOpen(false)}
        title="Registrar Ingreso al Pozo de Ofrendas"
        subtitle="Fondos disponibles para asignar becas a participantes"
      >
        <form onSubmit={handleRegisterOfferingFund} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Origen / Concepto
            </label>
            <input
              type="text"
              required
              value={fundOrigen}
              onChange={(e) => setFundOrigen(e.target.value)}
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Monto Total (ARS)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={fundMonto}
              onChange={(e) => setFundMonto(e.target.value)}
              placeholder="Ej. 150000"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setOfferingModalOpen(false)}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={fundSaving}
              className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-60"
            >
              {fundSaving ? "Guardando..." : "Ingresar al Pozo"}
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
