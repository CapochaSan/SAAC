import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, DollarSign, MapPin, Tent } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { saacApi } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function CreateEventSheet() {
  const {
    createEventOpen,
    setCreateEventOpen,
    setActiveEventId,
    setOnboardingDismissed,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [nombre, setNombre] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [fechaInicio, setFechaInicio] = useState(todayISO);
  const [fechaFin, setFechaFin] = useState(() => addDaysISO(3));
  const [costoBase, setCostoBase] = useState("100000");
  const [costoProfe, setCostoProfe] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleClose = () => {
    if (!submitting) {
      setCreateEventOpen(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return;
    setSubmitting(true);
    try {
      const created = await saacApi.createEvent({
        nombre: nombre.trim(),
        ubicacion: ubicacion.trim() || undefined,
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        costo_base: Number(costoBase || 0).toFixed(2),
        costo_profe: costoProfe.trim()
          ? Number(costoProfe).toFixed(2)
          : undefined,
        activo: true,
      });

      await queryClient.invalidateQueries({ queryKey: ["events"] });
      setActiveEventId(created.id);
      setOnboardingDismissed(true);
      setCreateEventOpen(false);

      setNombre("");
      setUbicacion("");
      setCostoProfe("");

      showSnackbar({
        message: `Campamento "${created.nombre}" creado. Sos el Administrador del evento.`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo crear el campamento.",
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={createEventOpen}
      onClose={handleClose}
      title="Crear Nuevo Campamento"
      subtitle="Quedarás asignado automáticamente como Creador / Administrador"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
            Nombre del Campamento *
          </label>
          <div className="relative">
            <Tent className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              required
              minLength={3}
              maxLength={150}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Campa Adolescentes Invierno 2026"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
            Ubicación / Predio
          </label>
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
            <input
              type="text"
              maxLength={255}
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              placeholder="Ej. Predio El Bosque, Córdoba"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Fecha de Inicio *
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="date"
                required
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Fecha de Fin *
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="date"
                required
                min={fechaInicio}
                value={fechaFin}
                onChange={(e) => setFechaFin(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Arancel Base Acampante ($) *
            </label>
            <div className="relative">
              <DollarSign className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={costoBase}
                onChange={(e) => setCostoBase(e.target.value)}
                placeholder="100000"
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Arancel Profe (opcional)
            </label>
            <div className="relative">
              <DollarSign className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="number"
                min="0"
                step="0.01"
                value={costoProfe}
                onChange={(e) => setCostoProfe(e.target.value)}
                placeholder="Por defecto 50%"
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className="h-11 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-11 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            {submitting ? "Creando..." : "Crear Campamento"}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
