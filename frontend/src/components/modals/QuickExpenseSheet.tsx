import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, DollarSign, Link2, Receipt, Tag } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
} from "@/lib/db";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { ExpenseCategory, MetodoPago } from "@/types/saac";

export const EXPENSE_CATEGORIES: Array<{
  id: ExpenseCategory;
  label: string;
}> = [
  { id: "TRANSPORTE", label: "Transporte / Colectivo" },
  { id: "ALIMENTACION", label: "Alimentación / Comedor" },
  { id: "PREDIO", label: "Alquiler de Predio" },
  { id: "MATERIALES", label: "Materiales / Juegos" },
  { id: "OTROS", label: "Otros Gastos" },
];

export function QuickExpenseSheet() {
  const {
    activeEventId,
    isOnline,
    quickExpenseOpen,
    setQuickExpenseOpen,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("ALIMENTACION");
  const [paymentMethod, setPaymentMethod] = useState<MetodoPago>("EFECTIVO");
  const [expenseDate, setExpenseDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [receiptUrl, setReceiptUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return;

    setSaving(true);
    const expensePayload = {
      event_id: activeEventId,
      amount: numericAmount.toFixed(2),
      concept: concept.trim(),
      category,
      payment_method: paymentMethod,
      date: expenseDate,
      receipt_url: receiptUrl.trim() || undefined,
    };

    const queueOfflineExpense = async () => {
      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId,
        type: "EXPENSE",
        payload: expensePayload,
        label: `Egreso: ${expensePayload.concept}`,
        queued_at: new Date().toISOString(),
      });

      const expKey = cacheKeys.expenses(activeEventId);
      const expSnap = await offlineDb.expenses.get(expKey);
      const optimisticExpense = {
        id: -Date.now(),
        event_id: activeEventId,
        amount: expensePayload.amount,
        concept: `${expensePayload.concept} (pendiente sync)`,
        category: expensePayload.category,
        payment_method: expensePayload.payment_method,
        date: expensePayload.date,
        receipt_url: expensePayload.receipt_url ?? null,
        created_by_id: null,
        created_by_name: "Offline",
        created_at: new Date().toISOString(),
      };
      const baseExp = expSnap?.data ?? {
        evento_id: activeEventId,
        total_count: 0,
        total_egresos: "0.00",
        desglose_por_categoria: {},
        items: [],
      };
      const nextExp = {
        ...baseExp,
        total_count: baseExp.total_count + 1,
        total_egresos: (
          Number(baseExp.total_egresos || 0) + numericAmount
        ).toFixed(2),
        desglose_por_categoria: {
          ...baseExp.desglose_por_categoria,
          [category]: (
            Number(baseExp.desglose_por_categoria[category] || 0) + numericAmount
          ).toFixed(2),
        },
        items: [optimisticExpense, ...baseExp.items],
      };
      await offlineDb.expenses.put({
        key: expKey,
        evento_id: activeEventId,
        updated_at: new Date().toISOString(),
        data: nextExp,
      });
      queryClient.setQueryData(["expenses", activeEventId, "ALL"], nextExp);

      const sumKey = cacheKeys.financialSummary(activeEventId);
      const sumSnap = await offlineDb.financialSummaries.get(sumKey);
      if (sumSnap) {
        const d = sumSnap.data;
        const currentByCat = d.egresos_por_categoria ?? {};
        const nextSummary = {
          ...d,
          total_egresos: (
            Number(d.total_egresos || 0) + numericAmount
          ).toFixed(2),
          balance_neto_caja: (
            Number(d.balance_neto_caja || 0) - numericAmount
          ).toFixed(2),
          egresos_por_categoria: {
            ...currentByCat,
            [category]: (
              Number(currentByCat[category] || 0) + numericAmount
            ).toFixed(2),
          },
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

      setPendingMutationsCount(await getTotalPendingMutationsCount());
      showSnackbar({
        message: `Egreso "${concept.trim()}" guardado sin conexión (se sincronizará al volver la señal).`,
        tone: "warning",
      });
      setAmount("");
      setConcept("");
      setReceiptUrl("");
      setQuickExpenseOpen(false);
    };

    try {
      if (!isOnline) {
        await queueOfflineExpense();
        return;
      }

      await saacApi.createExpense(activeEventId, {
        amount: expensePayload.amount,
        concept: expensePayload.concept,
        category: expensePayload.category,
        payment_method: expensePayload.payment_method,
        date: expensePayload.date,
        receipt_url: expensePayload.receipt_url,
      });

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["expenses", activeEventId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["financial-summary", activeEventId],
        }),
      ]);

      showSnackbar({
        message: `Egreso "${concept.trim()}" registrado en caja.`,
        tone: "success",
      });
      setAmount("");
      setConcept("");
      setReceiptUrl("");
      setQuickExpenseOpen(false);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineExpense();
        return;
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo registrar el egreso.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={quickExpenseOpen}
      onClose={() => !saving && setQuickExpenseOpen(false)}
      title="Registrar Gasto / Egreso"
      subtitle="Descuenta automáticamente del Balance Neto en Caja del campamento"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Monto del Egreso (ARS) *
            </label>
            <div className="relative">
              <DollarSign className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej. 45000"
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Fecha *
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
            Concepto / Detalle *
          </label>
          <div className="relative">
            <Receipt className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              required
              minLength={2}
              maxLength={255}
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Compra carne y verduras mayorista"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Categoría *
            </label>
            <div className="relative">
              <Tag className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Método de Pago *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(["EFECTIVO", "TRANSFERENCIA"] as MetodoPago[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`h-11 rounded-xl border text-xs font-bold transition ${
                    paymentMethod === method
                      ? "border-terracotta-500 bg-terracotta-500 text-white"
                      : "border-stone-200 bg-surface-subtle text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                  }`}
                >
                  {method === "EFECTIVO" ? "Efectivo" : "Transferencia"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
            Comprobante / URL Factura (opcional)
          </label>
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              maxLength={500}
              value={receiptUrl}
              onChange={(e) => setReceiptUrl(e.target.value)}
              placeholder="Ej. N° factura o link de foto del ticket"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setQuickExpenseOpen(false)}
            className="h-11 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || !activeEventId}
            className="h-11 rounded-xl bg-terracotta-500 px-5 text-xs font-bold text-white transition hover:bg-terracotta-600 disabled:opacity-60"
          >
            {saving ? "Guardando..." : "Registrar Egreso"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
