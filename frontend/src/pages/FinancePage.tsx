import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  FileSpreadsheet,
  Gift,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import {
  PaymentStatusBadge,
  StatusBadge,
} from "@/components/ui/StatusBadge";
import {
  useAccountStatementQuery,
  useEventEnrollmentsQuery,
  useFinancialSummaryQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatARS, formatDateAR, formatPercent, toNumber } from "@/lib/format";
import { canAccessFinance, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { EstadoPago } from "@/types/saac";

export function FinancePage() {
  const roles = useAuthStore((s) => s.roles);
  const isFinanceAdmin = canAccessFinance(roles);
  const { activeEventId, openQuickPayment } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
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

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const { data: summary } = useFinancialSummaryQuery(
    activeEventId,
    isFinanceAdmin
  );
  const { data: statement, isLoading: loadingStatement } =
    useAccountStatementQuery(statementInscriptionId);

  const filteredEnrollments = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return enrollments.filter((enr) => {
      if (statusFilter !== "ALL" && enr.estado_pago !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const name = (enr.persona?.nombre_completo ?? "").toLowerCase();
      const dni = (enr.persona?.dni ?? "").toLowerCase();
      return name.includes(q) || dni.includes(q);
    });
  }, [enrollments, debouncedSearch, statusFilter]);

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
            >
              <Gift className="h-3.5 w-3.5 text-terracotta-500" />
              Cargar Pozo Ofrenda
            </button>
            <button
              type="button"
              onClick={() => openQuickPayment(-1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar Movimiento
            </button>
          </div>
        )}
      </div>

      {/* Consolidated Summary KPI Row */}
      {isFinanceAdmin && summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Card>
            <p className="text-[11px] font-semibold text-stone-500">
              Caja Efectivo
            </p>
            <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
              {formatARS(summary.total_efectivo)}
            </p>
          </Card>
          <Card>
            <p className="text-[11px] font-semibold text-stone-500">
              Transferencias
            </p>
            <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
              {formatARS(summary.total_transferencias)}
            </p>
          </Card>
          <Card>
            <p className="text-[11px] font-semibold text-stone-500">
              Crédito Ventas
            </p>
            <p className="mt-1 text-lg font-extrabold text-pine-700 dark:text-pine-300">
              {formatARS(summary.total_ventas_autogestion)}
            </p>
          </Card>
          <Card>
            <p className="text-[11px] font-semibold text-stone-500">
              Ofrendas (Asig. / Disp.)
            </p>
            <p className="mt-1 text-sm font-extrabold text-stone-900 dark:text-stone-100">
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
            <p className="mt-1 text-lg font-extrabold text-pine-700 dark:text-pine-300">
              {formatPercent(summary.porcentaje_ejecucion_presupuesto)}
            </p>
          </Card>
        </div>
      )}

      {/* Search & Status Filter Bar */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={search}
          onChange={setSearch}
          onDebouncedChange={setDebouncedSearch}
          suggestions={suggestions}
          onSelectSuggestion={(s) => setStatementInscriptionId(Number(s.id))}
          placeholder="Buscar participante por nombre o DNI..."
          className="sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "Todos" },
            { id: "COMPLETAMENTE_PAGO", label: "Completamente Pago" },
            { id: "PARCIALMENTE_PAGO", label: "Parcialmente Pago" },
            { id: "SIN_SALDO_A_FAVOR", label: "Sin Saldo" },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                statusFilter === chip.id
                  ? "border-pine-600 bg-pine-600 text-white"
                  : "border-stone-200 bg-surface-subtle text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
              )}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Participant Accounts List */}
      <div className="space-y-2.5">
        {filteredEnrollments.length === 0 ? (
          <Card className="py-10 text-center text-sm text-stone-500">
            No se encontraron cuentas corrientes para los filtros seleccionados.
          </Card>
        ) : (
          filteredEnrollments.map((enr) => (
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
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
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
                    <Banknote className="h-3.5 w-3.5" />
                    Imputar
                  </button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>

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
                      <span className="shrink-0 font-extrabold text-emerald-700 dark:text-emerald-400">
                        +{formatARS(mov.monto)}
                      </span>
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
