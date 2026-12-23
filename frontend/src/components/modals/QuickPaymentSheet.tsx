import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Gift, Pizza } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { triggerPaymentCelebration } from "@/components/ui/CelebrationBurst";
import { useEventEnrollmentsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
  type OfflineActionType,
} from "@/lib/db";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { MetodoPago } from "@/types/saac";

type MovementTab = "payment" | "sales" | "offering";

export function QuickPaymentSheet() {
  const {
    activeEventId,
    isOnline,
    quickPaymentInscriptionId,
    openQuickPayment,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);

  const [tab, setTab] = useState<MovementTab>("payment");
  const [selectedInscriptionId, setSelectedInscriptionId] = useState<string>("");
  const [monto, setMonto] = useState("");
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("EFECTIVO");
  const [comprobante, setComprobante] = useState("");
  const [cuotaId, setCuotaId] = useState<string>("");
  const [concepto, setConcepto] = useState("");
  const [actividad, setActividad] = useState("Venta de Pizzas");
  const [motivo, setMotivo] = useState("Beca parcial de ofrenda");
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  const isOpen = quickPaymentInscriptionId !== null;

  const { data: installmentPlans = [] } = useQuery({
    queryKey: ["installment-plans", activeEventId],
    enabled: Boolean(activeEventId && isOpen && tab === "payment"),
    queryFn: () => saacApi.listInstallmentPlans(activeEventId!),
  });

  const { data: camperInstallments = [] } = useQuery({
    queryKey: ["installment-status", Number(selectedInscriptionId)],
    enabled: Boolean(
      Number(selectedInscriptionId) > 0 && isOpen && tab === "payment"
    ),
    queryFn: () =>
      saacApi.getInscriptionInstallmentStatus(Number(selectedInscriptionId)),
  });

  const cuotaOptions =
    camperInstallments.length > 0
      ? camperInstallments.map((c) => ({
          id: c.id,
          nombre: c.nombre,
          monto: c.monto,
          pendiente: Number(c.pendiente),
        }))
      : installmentPlans.map((p) => ({
          id: p.id,
          nombre: p.nombre,
          monto: p.monto,
          pendiente: Number(p.monto),
        }));

  const selectedCuota = cuotaOptions.find((c) => String(c.id) === cuotaId);
  const numericMontoPreview = Number(monto);
  const showPartialAlert =
    tab === "payment" &&
    selectedCuota !== undefined &&
    selectedCuota.pendiente > 0 &&
    Number.isFinite(numericMontoPreview) &&
    numericMontoPreview > 0 &&
    numericMontoPreview < selectedCuota.pendiente;
  const showExcessAlert =
    tab === "payment" &&
    selectedCuota !== undefined &&
    selectedCuota.pendiente > 0 &&
    Number.isFinite(numericMontoPreview) &&
    numericMontoPreview > selectedCuota.pendiente;

  useEffect(() => {
    if (quickPaymentInscriptionId && quickPaymentInscriptionId > 0) {
      setSelectedInscriptionId(String(quickPaymentInscriptionId));
    } else if (enrollments.length > 0 && !selectedInscriptionId) {
      setSelectedInscriptionId(String(enrollments[0].id));
    }
  }, [quickPaymentInscriptionId, enrollments, selectedInscriptionId]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const inscriptionId = Number(selectedInscriptionId);
    const numericAmount = Number(monto);

    if (!inscriptionId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      showSnackbar({
        message: "Ingresá un participante y un monto válido mayor a cero.",
        tone: "warning",
      });
      return;
    }

    setSubmitting(true);
    const normalizedAmount = numericAmount.toFixed(2);
    const queueOfflineMovement = async () => {
      const actionType: OfflineActionType =
        tab === "payment"
          ? "PAYMENT"
          : tab === "sales"
          ? "SALES_CREDIT"
          : "OFFERING";
      const payload =
        tab === "payment"
          ? {
              inscripcion_id: inscriptionId,
              monto: normalizedAmount,
              metodo_pago: metodoPago,
              fecha_pago: fecha,
              comprobante: comprobante.trim() || undefined,
            }
          : tab === "sales"
          ? {
              inscripcion_id: inscriptionId,
              actividad: actividad.trim(),
              monto: normalizedAmount,
              fecha_acreditacion: fecha,
            }
          : {
              inscripcion_id: inscriptionId,
              monto: normalizedAmount,
              motivo: motivo.trim(),
              fecha_asignacion: fecha,
            };

      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId ?? 0,
        type: actionType,
        payload,
        label: `Movimiento financiero ($${normalizedAmount})`,
        queued_at: new Date().toISOString(),
      });

      // Optimistically reflect in cached financial summary & statement
      if (activeEventId) {
        const sumKey = cacheKeys.financialSummary(activeEventId);
        const sumSnap = await offlineDb.financialSummaries.get(sumKey);
        if (sumSnap) {
          const d = sumSnap.data;
          const nextSummary = {
            ...d,
            total_pagos_directos: (
              Number(d.total_pagos_directos || 0) +
              (tab === "payment" ? numericAmount : 0)
            ).toFixed(2),
            total_efectivo: (
              Number(d.total_efectivo || 0) +
              (tab === "payment" && metodoPago === "EFECTIVO"
                ? numericAmount
                : 0)
            ).toFixed(2),
            total_transferencias: (
              Number(d.total_transferencias || 0) +
              (tab === "payment" && metodoPago === "TRANSFERENCIA"
                ? numericAmount
                : 0)
            ).toFixed(2),
            total_ventas_autogestion: (
              Number(d.total_ventas_autogestion || 0) +
              (tab === "sales" ? numericAmount : 0)
            ).toFixed(2),
            total_ofrendas_asignadas: (
              Number(d.total_ofrendas_asignadas || 0) +
              (tab === "offering" ? numericAmount : 0)
            ).toFixed(2),
            total_recaudado_imputado: (
              Number(d.total_recaudado_imputado || 0) + numericAmount
            ).toFixed(2),
            total_ingresos: (
              Number(d.total_ingresos || 0) + numericAmount
            ).toFixed(2),
            balance_neto_caja: (
              Number(d.balance_neto_caja || 0) + numericAmount
            ).toFixed(2),
            saldo_pendiente_global: Math.max(
              0,
              Number(d.saldo_pendiente_global || 0) - numericAmount
            ).toFixed(2),
          };
          await offlineDb.financialSummaries.put({
            ...sumSnap,
            updated_at: new Date().toISOString(),
            data: nextSummary,
          });
          queryClient.setQueryData(
            ["financial-summary", activeEventId],
            nextSummary
          );
        }
      }

      const stmtKey = cacheKeys.accountStatement(inscriptionId);
      const stmtSnap = await offlineDb.accountStatements.get(stmtKey);
      if (stmtSnap) {
        const s = stmtSnap.data;
        const nextAccredited = Number(s.total_acreditado || 0) + numericAmount;
        const nextPending = Math.max(
          0,
          Number(s.saldo_faltante || 0) - numericAmount
        );
        const nextStmt = {
          ...s,
          total_acreditado: nextAccredited.toFixed(2),
          saldo_faltante: nextPending.toFixed(2),
          movimientos: [
            {
              movimiento_id: -Date.now(),
              tipo:
                tab === "payment"
                  ? ("PAGO_DIRECTO" as const)
                  : tab === "sales"
                  ? ("CREDITO_VENTA" as const)
                  : ("SUBSIDIO_OFRENDA" as const),
              monto: normalizedAmount,
              fecha,
              descripcion:
                tab === "payment"
                  ? `${metodoPago} (pendiente sync)`
                  : tab === "sales"
                  ? `${actividad.trim()} (pendiente sync)`
                  : `${motivo.trim()} (pendiente sync)`,
              metodo_pago: tab === "payment" ? metodoPago : null,
            },
            ...s.movimientos,
          ],
        };
        await offlineDb.accountStatements.put({
          ...stmtSnap,
          updated_at: new Date().toISOString(),
          data: nextStmt,
        });
        queryClient.setQueryData(["statement", inscriptionId], nextStmt);
      }

      setPendingMutationsCount(await getTotalPendingMutationsCount());
      showSnackbar({
        message:
          "Movimiento guardado sin conexión (se sincronizará automáticamente al volver la señal).",
        tone: "warning",
      });
      setMonto("");
      setComprobante("");
      openQuickPayment(null);
    };

    try {
      if (!isOnline) {
        await queueOfflineMovement();
        return;
      }

      if (tab === "payment") {
        await saacApi.createPayment({
          inscripcion_id: inscriptionId,
          monto: normalizedAmount,
          metodo_pago: metodoPago,
          fecha_pago: fecha,
          comprobante: comprobante.trim() || undefined,
          cuota_id: cuotaId ? Number(cuotaId) : null,
          concepto: concepto.trim() || null,
        });
      } else if (tab === "sales") {
        await saacApi.createSalesCredit({
          inscripcion_id: inscriptionId,
          actividad: actividad.trim(),
          monto: normalizedAmount,
          fecha_acreditacion: fecha,
        });
      } else {
        await saacApi.assignOffering({
          inscripcion_id: inscriptionId,
          monto: normalizedAmount,
          motivo: motivo.trim(),
          fecha_asignacion: fecha,
        });
      }

      // Check updated account statement to fire 100% completion celebration!
      let completedNow = false;
      try {
        const statement = await saacApi.getInscriptionStatement(inscriptionId);
        completedNow = statement.estado_pago === "COMPLETAMENTE_PAGO";
      } catch {
        // ignore secondary check failure
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-balances"] }),
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["statement", inscriptionId] }),
      ]);

      if (completedNow) {
        triggerPaymentCelebration();
        showSnackbar({
          message: "¡Movimiento registrado y cuenta 100% COMPLETAMENTE PAGA!",
          tone: "success",
        });
      } else {
        showSnackbar({
          message: "Movimiento financiero registrado correctamente.",
          tone: "success",
        });
      }

      setMonto("");
      setComprobante("");
      openQuickPayment(null);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineMovement();
        return;
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error al registrar el movimiento financiero.",
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={isOpen}
      onClose={() => openQuickPayment(null)}
      title="Registrar Movimiento Financiero"
      subtitle="Cobranzas directas, créditos por autogestión (pizzas/locro) o becas de ofrendas"
    >
      {/* Movement type selector */}
      <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl bg-surface-subtle p-1 dark:bg-surface-darkSubtle">
        {[
          { id: "payment" as const, label: "Cobro", icon: Banknote },
          { id: "sales" as const, label: "Ventas", icon: Pizza },
          { id: "offering" as const, label: "Ofrenda", icon: Gift },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition",
                active
                  ? "bg-surface-light text-pine-700 shadow-sm dark:bg-surface-dark dark:text-pine-200"
                  : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
            Participante
          </label>
          <select
            required
            value={selectedInscriptionId}
            onChange={(e) => setSelectedInscriptionId(e.target.value)}
            className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
          >
            {enrollments.map((enr) => (
              <option key={enr.id} value={enr.id}>
                {enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`} — DNI{" "}
                {enr.persona?.dni ?? "-"}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Monto (ARS)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              placeholder="Ej. 30000"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>

          <div className="min-w-0">
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Fecha
            </label>
            <input
              type="date"
              required
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="ios-date-input rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        </div>

        {tab === "payment" && (
          <div className="space-y-3">
            {showPartialAlert && selectedCuota && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Pago parcial: estás cubriendo{" "}
                  <strong>
                    ${numericMontoPreview.toLocaleString("es-AR")}
                  </strong>{" "}
                  de{" "}
                  <strong>
                    ${selectedCuota.pendiente.toLocaleString("es-AR")}
                  </strong>
                  . Restarán{" "}
                  <strong>
                    $
                    {(
                      selectedCuota.pendiente - numericMontoPreview
                    ).toLocaleString("es-AR")}
                  </strong>{" "}
                  pendientes en {selectedCuota.nombre}.
                </span>
              </div>
            )}

            {showExcessAlert && selectedCuota && (
              <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                <span>
                  El monto ingresado supera el pendiente de{" "}
                  <strong>{selectedCuota.nombre}</strong> por{" "}
                  <strong>
                    $
                    {(
                      numericMontoPreview - selectedCuota.pendiente
                    ).toLocaleString("es-AR")}
                  </strong>
                  . El excedente se acreditará al saldo siguiente.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Método de Pago
                </label>
                <select
                  value={metodoPago}
                  onChange={(e) => setMetodoPago(e.target.value as MetodoPago)}
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                >
                  <option value="EFECTIVO">Efectivo (Caja)</option>
                  <option value="TRANSFERENCIA">Transferencia Bancaria</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  N° Comprobante
                </label>
                <input
                  type="text"
                  value={comprobante}
                  onChange={(e) => setComprobante(e.target.value)}
                  placeholder="Ej. REC-045 / TRF-992"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {cuotaOptions.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Asociar a Cuota
                  </label>
                  <select
                    value={cuotaId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCuotaId(val);
                      const found = cuotaOptions.find(
                        (p) => String(p.id) === val
                      );
                      if (found) {
                        setConcepto(found.nombre);
                        if (!monto && found.pendiente > 0) {
                          setMonto(String(found.pendiente));
                        }
                      }
                    }}
                    className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                  >
                    <option value="">Pago a cuenta / Concepto libre</option>
                    {cuotaOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} ($
                        {p.pendiente > 0
                          ? `${p.pendiente.toLocaleString("es-AR")} pend.`
                          : `${p.monto} pagada`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={cuotaOptions.length > 0 ? "" : "sm:col-span-2"}>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Concepto (opcional)
                </label>
                <input
                  type="text"
                  value={concepto}
                  onChange={(e) => setConcepto(e.target.value)}
                  placeholder="Ej. Seña, Cuota 1, Saldo total..."
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                />
              </div>
            </div>
          </div>
        )}

        {tab === "sales" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Actividad de Autogestión
            </label>
            <input
              type="text"
              required
              value={actividad}
              onChange={(e) => setActividad(e.target.value)}
              placeholder="Ej. Venta de Pizzas, Locro 25 de Mayo"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        )}

        {tab === "offering" && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Motivo de Asignación de Beca
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej. Beca parcial hermanos"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => openQuickPayment(null)}
            className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            {submitting ? "Guardando..." : "Confirmar Movimiento"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
