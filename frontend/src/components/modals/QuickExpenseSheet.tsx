import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, DollarSign, Link2, Receipt, Tag } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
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
  const { activeEventId, quickExpenseOpen, setQuickExpenseOpen } =
    useAppStore();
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
    try {
      await saacApi.createExpense(activeEventId, {
        amount: numericAmount.toFixed(2),
        concept: concept.trim(),
        category,
        payment_method: paymentMethod,
        date: expenseDate,
        receipt_url: receiptUrl.trim() || undefined,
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
