import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  DollarSign,
  MapPin,
  Save,
  Tent,
  Trash2,
  Users,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatARS, formatDateAR } from "@/lib/format";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { EventDTO } from "@/types/saac";

function isEventArchived(ev: EventDTO): boolean {
  return ev.status === "ARCHIVED" || !ev.activo;
}

export function EventSettingsPage() {
  const {
    activeEventId,
    setActiveEventId,
    setActiveSection,
    setCollaboratorsOpen,
    setShowArchivedEvents,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const { data: events = [] } = useEventsQuery(true);
  const currentEvent = events.find((e) => e.id === activeEventId) ?? null;
  const archivedEvents = events.filter(isEventArchived);

  const [nombre, setNombre] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [costoBase, setCostoBase] = useState("");
  const [costoProfe, setCostoProfe] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  // Danger Zone delete confirmation state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!currentEvent) return;
    setNombre(currentEvent.nombre);
    setUbicacion(currentEvent.ubicacion ?? "");
    setFechaInicio(currentEvent.fecha_inicio);
    setFechaFin(currentEvent.fecha_fin);
    setCostoBase(String(currentEvent.costo_base ?? ""));
    setCostoProfe(
      currentEvent.costo_profe != null ? String(currentEvent.costo_profe) : ""
    );
  }, [currentEvent]);

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentEvent) return;
    setSaving(true);
    try {
      await saacApi.updateEvent(currentEvent.id, {
        nombre: nombre.trim(),
        ubicacion: ubicacion.trim(),
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        costo_base: Number(costoBase || 0).toFixed(2),
        costo_profe: costoProfe.trim()
          ? Number(costoProfe).toFixed(2)
          : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      showSnackbar({
        message: "Configuración del campamento actualizada.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudieron guardar los cambios.",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (ev: EventDTO) => {
    const nextStatus = isEventArchived(ev) ? "ACTIVE" : "ARCHIVED";
    setTogglingStatus(true);
    try {
      await saacApi.updateEventStatus(ev.id, nextStatus);
      await queryClient.invalidateQueries({ queryKey: ["events"] });

      if (nextStatus === "ARCHIVED") {
        setShowArchivedEvents(false);
        const nextActive = events.find(
          (other) => other.id !== ev.id && !isEventArchived(other)
        );
        if (ev.id === activeEventId) {
          setActiveEventId(nextActive ? nextActive.id : null);
        }
        showSnackbar({
          message: `"${ev.nombre}" fue archivado y movido a Campamentos Históricos.`,
          tone: "info",
        });
      } else {
        setActiveEventId(ev.id);
        showSnackbar({
          message: `"${ev.nombre}" fue reactivado correctamente.`,
          tone: "success",
        });
      }
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo cambiar el estado del campamento.",
        tone: "error",
      });
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleConfirmDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentEvent) return;
    if (confirmName.trim() !== currentEvent.nombre.trim()) return;

    setDeleting(true);
    try {
      await saacApi.deleteEvent(currentEvent.id);
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      setDeleteModalOpen(false);
      setConfirmName("");
      const remaining = events.find(
        (ev) => ev.id !== currentEvent.id && !isEventArchived(ev)
      );
      setActiveEventId(remaining ? remaining.id : null);
      setActiveSection("dashboard");
      showSnackbar({
        message: `Campamento "${currentEvent.nombre}" eliminado permanentemente.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo eliminar el campamento.",
        tone: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const archived = currentEvent ? isEventArchived(currentEvent) : false;
  const exactNameMatch =
    currentEvent !== null && confirmName.trim() === currentEvent.nombre.trim();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveSection("dashboard")}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-surface-light text-stone-600 transition hover:text-stone-900 dark:border-stone-800 dark:bg-surface-dark dark:text-stone-300"
            aria-label="Volver al inicio"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                Configuración del Campamento
              </h2>
              {currentEvent && (
                <StatusBadge
                  label={archived ? "Archivado" : "Activo"}
                  variant={archived ? "neutral" : "pine"}
                />
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Edición de datos generales, histórico de archivados y eliminación
              segura
            </p>
          </div>
        </div>

        {currentEvent && (
          <button
            type="button"
            onClick={() => setCollaboratorsOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
            Gestionar Equipo
          </button>
        )}
      </div>

      {!currentEvent ? (
        <Card className="py-10 text-center text-sm text-stone-500">
          Seleccioná un campamento en la barra superior o creá uno nuevo para
          editar su configuración.
        </Card>
      ) : (
        <>
          {/* General Edit Form */}
          <Card className="p-5">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
              <Tent className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              Datos Generales del Campamento
            </h3>

            <form onSubmit={handleSaveGeneral} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Nombre del Campamento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={150}
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle px-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                  />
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
                      className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                      className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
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
                      className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Tarifa Base Acampante (ARS) *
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
                      className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Tarifa Profe (opcional)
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
                      className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Guardando..." : "Guardar Cambios"}
                </button>
              </div>
            </form>
          </Card>

          {/* Archive / Restore Card */}
          <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
                {archived ? (
                  <ArchiveRestore className="h-4 w-4 text-pine-600" />
                ) : (
                  <Archive className="h-4 w-4 text-amber-600" />
                )}
                {archived
                  ? "Restaurar Campamento a Activos"
                  : "Archivar Campamento"}
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                {archived
                  ? "Este campamento se encuentra en el archivo histórico. Podés reactivarlo en cualquier momento."
                  : "Oculta el campamento del selector principal del inicio y lo mueve a la sección de Campamentos Históricos sin borrar datos."}
              </p>
            </div>
            <button
              type="button"
              disabled={togglingStatus}
              onClick={() => handleToggleArchive(currentEvent)}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition disabled:opacity-60 ${
                archived
                  ? "bg-pine-600 text-white hover:bg-pine-700"
                  : "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              }`}
            >
              {archived ? (
                <>
                  <ArchiveRestore className="h-4 w-4" />
                  Reactivar Campamento
                </>
              ) : (
                <>
                  <Archive className="h-4 w-4" />
                  Archivar Campamento
                </>
              )}
            </button>
          </Card>

          {/* Danger Zone: Permanent Delete with Exact Name Confirmation */}
          <Card className="border-red-200 p-5 dark:border-red-900/70">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-red-700 dark:text-red-400">
                  <AlertTriangle className="h-4 w-4" />
                  Zona de Peligro · Eliminar Campamento
                </h3>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Esta acción elimina permanentemente el campamento junto con
                  sus inscripciones, movimientos financieros, egresos y grupos.
                  No se puede deshacer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmName("");
                  setDeleteModalOpen(true);
                }}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white transition hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Eliminar Campamento
              </button>
            </div>
          </Card>
        </>
      )}

      {/* Historical / Archived Camps Section */}
      <Card className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
          <Archive className="h-4 w-4 text-stone-500" />
          Campamentos Históricos / Archivados ({archivedEvents.length})
        </h3>

        {archivedEvents.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-200 py-5 text-center text-xs text-stone-400 dark:border-stone-800">
            No tenés campamentos archivados todavía.
          </p>
        ) : (
          <div className="space-y-2.5">
            {archivedEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-surface-subtle p-3.5 dark:border-stone-800 dark:bg-surface-darkSubtle sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                    {ev.nombre} ({ev.año})
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {formatDateAR(ev.fecha_inicio)} al {formatDateAR(ev.fecha_fin)}
                    {ev.ubicacion ? ` · ${ev.ubicacion}` : ""} · Base{" "}
                    {formatARS(ev.costo_base)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowArchivedEvents(true);
                      setActiveEventId(ev.id);
                    }}
                    className="rounded-xl border border-stone-200 bg-surface-light px-3 py-1.5 text-xs font-semibold text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200"
                  >
                    Consultar
                  </button>
                  <button
                    type="button"
                    disabled={togglingStatus}
                    onClick={() => handleToggleArchive(ev)}
                    className="inline-flex items-center gap-1 rounded-xl bg-pine-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-pine-700"
                  >
                    <ArchiveRestore className="h-3.5 w-3.5" />
                    Reactivar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Mandatory Exact-Name Delete Confirmation Modal */}
      <BottomSheet
        open={deleteModalOpen && Boolean(currentEvent)}
        onClose={() => !deleting && setDeleteModalOpen(false)}
        title="Confirmar Eliminación Permanente"
        subtitle="Para proteger los datos del campamento, escribí su nombre exacto"
      >
        {currentEvent && (
          <form onSubmit={handleConfirmDelete} className="space-y-4">
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
              Estás por eliminar permanentemente{" "}
              <strong className="font-extrabold">{currentEvent.nombre}</strong>.
              Se borrarán todas las inscripciones, cobranzas, egresos y grupos
              asociados a este evento.
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Escribí exactamente:{" "}
                <span className="select-all rounded bg-stone-200 px-1.5 py-0.5 font-mono text-stone-900 dark:bg-stone-800 dark:text-stone-100">
                  {currentEvent.nombre}
                </span>
              </label>
              <input
                type="text"
                required
                autoComplete="off"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder={currentEvent.nombre}
                className="h-11 w-full rounded-xl border border-red-300 bg-surface-light px-3 text-sm text-stone-900 focus:border-red-500 focus:outline-none dark:border-red-800 dark:bg-surface-darkSubtle dark:text-stone-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="h-11 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!exactNameMatch || deleting}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-red-600 px-5 text-xs font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? "Eliminando..." : "Eliminar Definitivamente"}
              </button>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
