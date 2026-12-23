import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Pencil, Plus, Trash2 } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { saacApi } from "@/lib/api";
import { formatARS, formatDateAR } from "@/lib/format";
import { useSnackbarStore } from "@/store/useSnackbarStore";

interface CamperInstallmentSectionProps {
  eventId: number;
  inscripcionId: number;
  canEdit: boolean;
}

export function CamperInstallmentSection({
  eventId,
  inscripcionId,
  canEdit,
}: CamperInstallmentSectionProps) {
  const queryClient = useQueryClient();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [editingPlan, setEditingPlan] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [customMode, setCustomMode] = useState(false);
  const [customRows, setCustomRows] = useState<
    Array<{ nombre: string; monto: string; fecha_vencimiento: string }>
  >([]);
  const [saving, setSaving] = useState(false);

  const { data: planData } = useQuery({
    queryKey: ["inscription-installment-plan", inscripcionId],
    enabled: Boolean(inscripcionId),
    queryFn: () => saacApi.getInscriptionInstallmentPlan(inscripcionId),
  });

  const { data: templates = [] } = useQuery({
    queryKey: ["installment-templates", eventId],
    enabled: Boolean(eventId && canEdit),
    queryFn: () => saacApi.listInstallmentTemplates(eventId),
  });

  const openEditor = () => {
    setSelectedTemplateId(
      planData?.template_id ? String(planData.template_id) : ""
    );
    setCustomMode(planData?.mode === "CUSTOM");
    setCustomRows(
      planData?.cuotas.length
        ? planData.cuotas.map((c) => ({
            nombre: c.nombre,
            monto: String(c.monto),
            fecha_vencimiento: c.fecha_vencimiento,
          }))
        : [
            {
              nombre: "Cuota 1",
              monto: "",
              fecha_vencimiento: new Date().toISOString().slice(0, 10),
            },
          ]
    );
    setEditingPlan(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (customMode) {
        const validRows = customRows.filter(
          (r) => r.nombre.trim() && Number(r.monto) > 0 && r.fecha_vencimiento
        );
        if (validRows.length === 0) {
          showSnackbar({
            message: "Agregá al menos una cuota válida.",
            tone: "warning",
          });
          setSaving(false);
          return;
        }
        await saacApi.assignInscriptionInstallmentPlan(inscripcionId, {
          custom_cuotas: validRows.map((r, idx) => ({
            nombre: r.nombre.trim(),
            monto: Number(r.monto).toFixed(2),
            fecha_vencimiento: r.fecha_vencimiento,
            orden: idx + 1,
          })),
        });
      } else {
        await saacApi.assignInscriptionInstallmentPlan(inscripcionId, {
          template_id: selectedTemplateId ? Number(selectedTemplateId) : null,
        });
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["inscription-installment-plan", inscripcionId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["installment-status", inscripcionId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["installments-overview", eventId],
        }),
      ]);
      setEditingPlan(false);
      showSnackbar({
        message: "Plan de cuotas actualizado para el participante.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar el plan de cuotas.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const cuotas = planData?.cuotas ?? [];

  return (
    <div className="space-y-2.5 rounded-2xl border border-stone-200/80 p-3.5 dark:border-stone-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" />
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Plan de Cuotas
          </h4>
          {planData?.template_nombre && (
            <StatusBadge label={planData.template_nombre} variant="pine" />
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => (editingPlan ? setEditingPlan(false) : openEditor())}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-pine-700 hover:underline dark:text-pine-300"
          >
            <Pencil className="h-3 w-3" />
            {editingPlan ? "Cancelar" : "Asignar / Personalizar"}
          </button>
        )}
      </div>

      {editingPlan && (
        <div className="space-y-3 rounded-xl border border-stone-200 bg-surface-subtle/60 p-3 text-xs dark:border-stone-700 dark:bg-surface-darkSubtle">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCustomMode(false)}
              className={`flex-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                !customMode
                  ? "bg-pine-600 text-white"
                  : "border border-stone-200 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
              }`}
            >
              Plantilla estándar
            </button>
            <button
              type="button"
              onClick={() => setCustomMode(true)}
              className={`flex-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                customMode
                  ? "bg-pine-600 text-white"
                  : "border border-stone-200 bg-white text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
              }`}
            >
              Plan personalizado
            </button>
          </div>

          {!customMode ? (
            <select
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
              className="h-9 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
            >
              <option value="">Sin plan de cuotas</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} ({t.cuotas.length} cuota
                  {t.cuotas.length === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2">
              {customRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={row.nombre}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, nombre: e.target.value } : r
                        )
                      )
                    }
                    placeholder="Cuota"
                    className="col-span-5 h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={row.monto}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, monto: e.target.value } : r
                        )
                      )
                    }
                    placeholder="ARS"
                    className="col-span-3 h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                  <input
                    type="date"
                    value={row.fecha_vencimiento}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? { ...r, fecha_vencimiento: e.target.value }
                            : r
                        )
                      )
                    }
                    className="ios-date-input col-span-3 rounded-lg border border-stone-200 bg-white px-2 text-xs dark:border-stone-700 dark:bg-stone-900"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCustomRows((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 flex h-8 items-center justify-center text-stone-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setCustomRows((prev) => [
                    ...prev,
                    {
                      nombre: `Cuota ${prev.length + 1}`,
                      monto: "",
                      fecha_vencimiento: new Date().toISOString().slice(0, 10),
                    },
                  ])
                }
                className="inline-flex items-center gap-1 text-[11px] font-bold text-pine-700 hover:underline dark:text-pine-300"
              >
                <Plus className="h-3 w-3" />
                Agregar cuota
              </button>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="h-8 rounded-lg bg-pine-600 px-3 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-50"
            >
              {saving ? "Guardando..." : "Guardar plan"}
            </button>
          </div>
        </div>
      )}

      {cuotas.length === 0 ? (
        <p className="text-xs text-stone-400">
          Sin plan de cuotas asignado. Podés registrar pagos libres o asignar una
          plantilla estándar / plan personalizado.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {cuotas.map((st) => (
            <div
              key={st.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/70 bg-surface-subtle/50 px-3 py-2 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
            >
              <div>
                <p className="font-bold text-stone-900 dark:text-stone-100">
                  {st.nombre}
                </p>
                <p className="text-[11px] text-stone-500">
                  {formatARS(st.pagado)} / {formatARS(st.monto)} · Vence{" "}
                  {formatDateAR(st.fecha_vencimiento)}
                </p>
              </div>
              <StatusBadge
                label={
                  st.estado === "PAGADA"
                    ? "Pagada"
                    : st.estado === "PARCIAL"
                    ? "Parcial"
                    : st.estado === "VENCIDA"
                    ? "Vencida"
                    : "Pendiente"
                }
                variant={
                  st.estado === "PAGADA"
                    ? "pine"
                    : st.estado === "PARCIAL"
                    ? "terracotta"
                    : st.estado === "VENCIDA"
                    ? "danger"
                    : "neutral"
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
