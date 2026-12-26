import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Copy,
  DollarSign,
  Download,
  FileSpreadsheet,
  Globe,
  Link2,
  MapPin,
  Save,
  Send,
  Tent,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { EnviarASamiModal } from "@/components/modals/EnviarASamiModal";
import { ImportarDesdeSamiModal } from "@/components/modals/ImportarDesdeSamiModal";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { formatARS, formatDateAR } from "@/lib/format";
import { canManageUsers, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { EventDTO, ExcelImportReportDTO } from "@/types/saac";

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
  const effectiveRoles = useEffectiveRoles();
  const canManageSami = canManageUsers(effectiveRoles);

  const { data: events = [] } = useEventsQuery(true);
  const currentEvent = events.find((e) => e.id === activeEventId) ?? null;
  const archivedEvents = events.filter(isEventArchived);

  const [nombre, setNombre] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [ubicacionUrl, setUbicacionUrl] = useState("");
  const [coordenadas, setCoordenadas] = useState("");
  const [esGeneralIglesia, setEsGeneralIglesia] = useState(true);
  const [ministerioId, setMinisterioId] = useState("");
  const [ministerioNombre, setMinisterioNombre] = useState("");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [horaInicio, setHoraInicio] = useState("09:00");
  const [horaFin, setHoraFin] = useState("18:00");
  const [sincronizarAgendaSami, setSincronizarAgendaSami] = useState(false);
  const [syncingAgenda, setSyncingAgenda] = useState(false);
  const [agendaSyncWarning, setAgendaSyncWarning] = useState<string | null>(null);
  const [costoBase, setCostoBase] = useState("");
  const [costoProfe, setCostoProfe] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const { data: samiCandidatesMeta } = useQuery({
    queryKey: ["sami-ministerios", currentEvent?.id],
    enabled: Boolean(currentEvent?.id && canManageSami),
    queryFn: () => saacApi.listSamiCandidates(currentEvent!.id, {}),
    staleTime: 5 * 60 * 1000,
  });
  const samiMinisterios = samiCandidatesMeta?.filtrosDisponibles?.ministerios ?? [];

  // Danger Zone delete confirmation state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [samiModalOpen, setSamiModalOpen] = useState(false);
  const [sendSamiModalOpen, setSendSamiModalOpen] = useState(false);
  const [registeringParticipations, setRegisteringParticipations] =
    useState(false);
  const [settingsTab, setSettingsTab] = useState<
    "general" | "importacion" | "peligro"
  >("general");
  const [openSections, setOpenSections] = useState<
    Record<"identidad" | "ambito" | "ubicacion" | "tarifas", boolean>
  >({
    identidad: true,
    ambito: false,
    ubicacion: false,
    tarifas: false,
  });
  const toggleSection = (
    key: "identidad" | "ambito" | "ubicacion" | "tarifas"
  ) => setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleRegisterSamiParticipations = async () => {
    if (!currentEvent || registeringParticipations) return;
    setRegisteringParticipations(true);
    try {
      const res = await saacApi.registerSamiParticipations(currentEvent.id);
      const totalRegistrados = res.registrados + res.yaRegistrados;
      showSnackbar({
        message: `Se registró la participación de ${totalRegistrados} personas en SAMI (${res.omitidosSinVinculo} omitidas por no estar vinculadas)`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo registrar la participación en SAMI.",
        tone: "error",
      });
    } finally {
      setRegisteringParticipations(false);
    }
  };

  // Excel Dropzone Import state (Phase 9)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedExcelFile, setSelectedExcelFile] = useState<File | null>(null);
  const [importingExcel, setImportingExcel] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importReport, setImportReport] =
    useState<ExcelImportReportDTO | null>(null);

  const handleSelectExcelFile = (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith(".xlsx") &&
      !lower.endsWith(".xlsm") &&
      !lower.endsWith(".csv")
    ) {
      showSnackbar({
        message: "Formato no soportado. Subí un archivo .xlsx o .csv.",
        tone: "error",
      });
      return;
    }
    setSelectedExcelFile(file);
  };

  const handleRunExcelImport = async () => {
    if (!currentEvent || !selectedExcelFile) return;
    setImportingExcel(true);
    setImportProgress(12);
    const timer = window.setInterval(() => {
      setImportProgress((prev) => (prev < 88 ? prev + 9 : prev));
    }, 450);

    try {
      const report = await saacApi.importEventExcel(
        currentEvent.id,
        selectedExcelFile
      );
      window.clearInterval(timer);
      setImportProgress(100);
      setImportReport(report);
      setSelectedExcelFile(null);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-balances"] }),
        queryClient.invalidateQueries({ queryKey: ["medical-records"] }),
        queryClient.invalidateQueries({ queryKey: ["kitchen-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["subgroups"] }),
        queryClient.invalidateQueries({ queryKey: ["transport"] }),
        queryClient.invalidateQueries({ queryKey: ["insurance"] }),
      ]);

      showSnackbar({
        message: `Importación completada: ${report.inscripciones_creadas + report.inscripciones_actualizadas} inscripciones procesadas.`,
        tone: "success",
      });
    } catch (err) {
      window.clearInterval(timer);
      setImportProgress(0);
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo procesar la planilla Excel.",
        tone: "error",
      });
    } finally {
      setImportingExcel(false);
    }
  };

  useEffect(() => {
    if (!currentEvent) return;
    setNombre(currentEvent.nombre);
    setUbicacion(currentEvent.ubicacion ?? "");
    setUbicacionUrl(currentEvent.ubicacion_url ?? "");
    setCoordenadas(currentEvent.coordenadas ?? "");
    setEsGeneralIglesia(currentEvent.es_general_iglesia ?? true);
    setMinisterioId(currentEvent.ministerio_id ?? "");
    setMinisterioNombre(currentEvent.ministerio_nombre ?? "");
    setFechaInicio(currentEvent.fecha_inicio);
    setFechaFin(currentEvent.fecha_fin);
    setHoraInicio(currentEvent.hora_inicio || "09:00");
    setHoraFin(currentEvent.hora_fin || "18:00");
    setSincronizarAgendaSami(Boolean(currentEvent.sincronizar_agenda_sami));
    setCostoBase(String(currentEvent.costo_base ?? ""));
    setCostoProfe(
      currentEvent.costo_profe != null ? String(currentEvent.costo_profe) : ""
    );
  }, [currentEvent]);

  const handleRetryAgendaSync = async () => {
    if (!currentEvent || syncingAgenda) return;
    setSyncingAgenda(true);
    setAgendaSyncWarning(null);
    try {
      const res = await saacApi.syncEventAgendaToSami(currentEvent.id);
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      if (res.synced) {
        showSnackbar({ message: res.message, tone: "success" });
      } else {
        setAgendaSyncWarning(res.message);
        showSnackbar({ message: res.message, tone: "warning" });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo sincronizar la Agenda con SAMI.";
      setAgendaSyncWarning(msg);
      showSnackbar({ message: msg, tone: "warning" });
    } finally {
      setSyncingAgenda(false);
    }
  };

  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentEvent) return;
    setSaving(true);
    setAgendaSyncWarning(null);
    try {
      const updated = await saacApi.updateEvent(currentEvent.id, {
        nombre: nombre.trim(),
        ubicacion: ubicacion.trim(),
        ubicacion_url: ubicacionUrl.trim() || null,
        coordenadas: coordenadas.trim() || null,
        es_general_iglesia: esGeneralIglesia,
        ministerio_id: esGeneralIglesia ? null : ministerioId.trim() || null,
        ministerio_nombre: esGeneralIglesia
          ? null
          : ministerioNombre.trim() || null,
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        hora_inicio: horaInicio,
        hora_fin: horaFin,
        sincronizar_agenda_sami: sincronizarAgendaSami,
        costo_base: Number(costoBase || 0).toFixed(2),
        costo_profe: costoProfe.trim()
          ? Number(costoProfe).toFixed(2)
          : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      if (sincronizarAgendaSami && !updated.sami_agenda_event_id) {
        const msg =
          "Cambios guardados en SAAC, pero no pudimos confirmar la publicación en la Agenda de SAMI. Podés reintentar.";
        setAgendaSyncWarning(msg);
        showSnackbar({ message: msg, tone: "warning" });
      } else {
        showSnackbar({
          message: sincronizarAgendaSami
            ? "Configuración guardada y sincronizada con la Agenda de SAMI."
            : "Configuración del campamento actualizada.",
          tone: "success",
        });
      }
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

  const handleCopyWhatsAppInfo = async () => {
    if (!currentEvent) return;
    const mapsLink =
      ubicacionUrl.trim() ||
      (coordenadas.trim()
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            coordenadas.trim()
          )}`
        : "");
    const ambito = esGeneralIglesia
      ? "Campamento General · Iglesia Río de Vida (Río II)"
      : `Ministerio: ${ministerioNombre || "Iglesia Río de Vida (Río II)"}`;
    const lines = [
      `*${nombre || currentEvent.nombre}*`,
      ambito,
      `Fechas: ${formatDateAR(fechaInicio)} al ${formatDateAR(fechaFin)}`,
      ubicacion ? `Lugar: ${ubicacion}` : "",
      mapsLink ? `Cómo llegar: ${mapsLink}` : "",
      costoBase ? `Tarifa Acampante: ${formatARS(Number(costoBase))}` : "",
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showSnackbar({
        message: "Info del campamento copiada para WhatsApp.",
        tone: "success",
      });
    } catch {
      showSnackbar({
        message: "No se pudo copiar al portapapeles.",
        tone: "error",
      });
    }
  };

  const settingsHeader = (
    <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
      <MobilePageHeader
        title="Config. Campamento"
        overflowTitle="Acciones del campamento"
        overflowActions={
          currentEvent
            ? [
                {
                  id: "cfg-team",
                  label: "Gestionar Equipo",
                  description: "Invitar o editar colaboradores",
                  icon: Users,
                  tone: "pine",
                  onClick: () => setCollaboratorsOpen(true),
                },
                {
                  id: "cfg-wa",
                  label: "Copiar info para WhatsApp",
                  description: "Fechas, predio, Maps y tarifa",
                  icon: Copy,
                  onClick: () => void handleCopyWhatsAppInfo(),
                },
              ]
            : undefined
        }
      />

      <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveSection("dashboard")}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-surface-light text-stone-600 transition hover:text-stone-900 dark:border-stone-800 dark:bg-surface-dark dark:text-stone-300"
            aria-label="Volver al inicio"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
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
          <div className="flex flex-wrap items-center gap-2">
            {canManageSami && (
              <>
                <button
                  type="button"
                  onClick={() => setSamiModalOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
                >
                  <Download className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Importar desde SAMI
                </button>
                <button
                  type="button"
                  onClick={() => setSendSamiModalOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
                >
                  <Send className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Sincronizar con SAMI
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setCollaboratorsOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
            >
              <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
              Gestionar Equipo
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const archivedEventsCard = (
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
                <div className="flex shrink-0 items-center gap-2">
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
  );

  return (
    <div>
      {!currentEvent ? (
        <div className="space-y-4">
          {settingsHeader}
          <Card className="py-10 text-center text-sm text-stone-500">
            Seleccioná un campamento en la barra superior o creá uno nuevo para
            editar su configuración.
          </Card>
          {archivedEventsCard}
        </div>
      ) : (
        <SwipeableTabPager
          ariaLabel="Secciones de configuración del campamento"
          activeTabId={settingsTab}
          onTabChange={setSettingsTab}
          headerSlot={settingsHeader}
          tabs={[
            {
              id: "general",
              label: "General",
              render: () => {
                const ambitoSummary = esGeneralIglesia
                  ? "Retiro General"
                  : ministerioNombre.trim() || "Ministerio";
                const ubicacionSummary = ubicacion.trim() || "Sin predio";
                const tarifasSummary = costoBase
                  ? formatARS(Number(costoBase))
                  : "Sin definir";

                return (
              <>
                {/* Mobile 4-accordion layout (< md) */}
                <form
                  onSubmit={handleSaveGeneral}
                  className="space-y-2.5 md:hidden"
                >
                  {/* Accordion 1: Identidad y Fechas (abierto por defecto) */}
                  <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <button
                      type="button"
                      aria-expanded={openSections.identidad}
                      onClick={() => toggleSection("identidad")}
                      className="flex min-h-[52px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Tent className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                        <span className="truncate text-[14px] font-semibold text-[var(--text)]">
                          Identidad y Fechas
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                          openSections.identidad && "rotate-180"
                        )}
                        strokeWidth={1.75}
                      />
                    </button>

                    {openSections.identidad && (
                      <div className="space-y-3 border-t border-[var(--border)] p-3.5">
                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Nombre del Campamento *
                          </label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={150}
                            value={nombre}
                            onChange={(e) => setNombre(e.target.value)}
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none"
                          />
                        </div>

                        <DateRangePicker
                          startDate={fechaInicio}
                          endDate={fechaFin}
                          startTime={horaInicio}
                          endTime={horaFin}
                          onChange={({ startDate, endDate, startTime, endTime }) => {
                            setFechaInicio(startDate);
                            setFechaFin(endDate);
                            setHoraInicio(startTime);
                            setHoraFin(endTime);
                          }}
                        />

                        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3">
                          <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={sincronizarAgendaSami}
                              onChange={(e) => setSincronizarAgendaSami(e.target.checked)}
                              className="mt-1 h-4 w-4 shrink-0 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
                            />
                            <span className="min-w-0 flex-1 text-xs">
                              <span className="block font-semibold text-[var(--text)]">
                                Publicar en la Agenda de SAMI como Actividad Especial
                              </span>
                              <span className="mt-0.5 block text-[var(--text-muted)]">
                                Destino:{" "}
                                {esGeneralIglesia
                                  ? "Iglesia General"
                                  : ministerioNombre || ministerioId || "Ministerio seleccionado"}
                              </span>
                            </span>
                          </label>
                          {currentEvent?.sami_agenda_event_id && sincronizarAgendaSami ? (
                            <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                              Publicado en la Agenda de SAMI.
                            </p>
                          ) : null}
                          {agendaSyncWarning ? (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                              <span>{agendaSyncWarning}</span>
                              <button
                                type="button"
                                disabled={syncingAgenda}
                                onClick={() => void handleRetryAgendaSync()}
                                className="inline-flex min-h-[36px] items-center rounded-lg border border-amber-400 bg-white px-2.5 font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                              >
                                {syncingAgenda ? "Reintentando..." : "Reintentar"}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Accordion 2: Ámbito y Equipo */}
                  <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <button
                      type="button"
                      aria-expanded={openSections.ambito}
                      onClick={() => toggleSection("ambito")}
                      className="flex min-h-[52px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Users className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                        <span className="truncate text-[14px] font-semibold text-[var(--text)]">
                          Ámbito y Equipo
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="max-w-[130px] truncate text-[12px] text-[var(--text-muted)]">
                          {ambitoSummary}
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                            openSections.ambito && "rotate-180"
                          )}
                          strokeWidth={1.75}
                        />
                      </span>
                    </button>

                    {openSections.ambito && (
                      <div className="space-y-3 border-t border-[var(--border)] p-3.5">
                        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[14px] font-medium text-[var(--text)]">
                          <input
                            type="checkbox"
                            checked={esGeneralIglesia}
                            onChange={(e) =>
                              setEsGeneralIglesia(e.target.checked)
                            }
                            className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
                          />
                          Retiro General de la Iglesia
                        </label>

                        {!esGeneralIglesia && (
                          <div className="space-y-3">
                            <div className="min-w-0">
                              <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                                Ministerio (desde SAMI o manual)
                              </label>
                              {samiMinisterios.length > 0 ? (
                                <select
                                  value={ministerioId}
                                  onChange={(e) => {
                                    const selectedId = e.target.value;
                                    setMinisterioId(selectedId);
                                    const found = samiMinisterios.find(
                                      (m) => m.id === selectedId
                                    );
                                    if (found)
                                      setMinisterioNombre(found.nombre);
                                  }}
                                  className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] text-[var(--text)]"
                                >
                                  <option value="">
                                    Seleccionar ministerio...
                                  </option>
                                  {samiMinisterios.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.nombre}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={ministerioNombre}
                                  onChange={(e) =>
                                    setMinisterioNombre(e.target.value)
                                  }
                                  placeholder="Ej. Adolescentes, Jóvenes..."
                                  className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] text-[var(--text)]"
                                />
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => setCollaboratorsOpen(true)}
                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-semibold text-pine-700 dark:text-pine-300"
                            >
                              <Users className="h-4 w-4" strokeWidth={1.75} />
                              Vincular líderes al equipo
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Accordion 3: Ubicación y WhatsApp */}
                  <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <button
                      type="button"
                      aria-expanded={openSections.ubicacion}
                      onClick={() => toggleSection("ubicacion")}
                      className="flex min-h-[52px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                        <span className="truncate text-[14px] font-semibold text-[var(--text)]">
                          Ubicación y WhatsApp
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="max-w-[120px] truncate text-[12px] text-[var(--text-muted)]">
                          {ubicacionSummary}
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                            openSections.ubicacion && "rotate-180"
                          )}
                          strokeWidth={1.75}
                        />
                      </span>
                    </button>

                    {openSections.ubicacion && (
                      <div className="space-y-3 border-t border-[var(--border)] p-3.5">
                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Ubicación / Predio
                          </label>
                          <input
                            type="text"
                            maxLength={255}
                            value={ubicacion}
                            onChange={(e) => setUbicacion(e.target.value)}
                            placeholder="Ej. Predio El Bosque, Córdoba"
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] text-[var(--text)]"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Link de Google Maps (opcional)
                          </label>
                          <input
                            type="url"
                            maxLength={500}
                            value={ubicacionUrl}
                            onChange={(e) => setUbicacionUrl(e.target.value)}
                            placeholder="https://maps.google.com/..."
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] text-[var(--text)]"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Coordenadas GPS (opcional)
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={coordenadas}
                            onChange={(e) => setCoordenadas(e.target.value)}
                            placeholder="-31.6512, -63.8991"
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] tabular-nums text-[var(--text)]"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyWhatsAppInfo()}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-[13px] font-semibold text-[var(--text)]"
                        >
                          <Copy className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                          Copiar info para WhatsApp
                        </button>
                      </div>
                    )}
                  </section>

                  {/* Accordion 4: Tarifas Base */}
                  <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <button
                      type="button"
                      aria-expanded={openSections.tarifas}
                      onClick={() => toggleSection("tarifas")}
                      className="flex min-h-[52px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <DollarSign className="h-4 w-4 shrink-0 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                        <span className="truncate text-[14px] font-semibold text-[var(--text)]">
                          Tarifas Base
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
                          {tarifasSummary}
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                            openSections.tarifas && "rotate-180"
                          )}
                          strokeWidth={1.75}
                        />
                      </span>
                    </button>

                    {openSections.tarifas && (
                      <div className="space-y-3 border-t border-[var(--border)] p-3.5">
                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Tarifa Base Acampante (ARS) *
                          </label>
                          <input
                            type="number"
                            required
                            min="0"
                            step="0.01"
                            value={costoBase}
                            onChange={(e) => setCostoBase(e.target.value)}
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] tabular-nums text-[var(--text)]"
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                            Tarifa Profe (opcional)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={costoProfe}
                            onChange={(e) => setCostoProfe(e.target.value)}
                            placeholder="Por defecto 50%"
                            className="h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[16px] tabular-nums text-[var(--text)]"
                          />
                        </div>
                      </div>
                    )}
                  </section>

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-pine-600 px-5 text-[14px] font-semibold text-white transition hover:bg-pine-700 disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" strokeWidth={1.75} />
                    {saving ? "Guardando..." : "Guardar Cambios"}
                  </button>
                </form>

                {/* Desktop form (>= md): intact */}
                <Card className="hidden overflow-hidden p-5 md:block">
            <form onSubmit={handleSaveGeneral} className="space-y-5">
              {/* Section 1: Identidad y Fechas */}
              <section className="space-y-3">
                <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  <Tent className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Identidad y Fechas
                </h3>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                    Nombre del Campamento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={150}
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                  />
                </div>

                <DateRangePicker
                  startDate={fechaInicio}
                  endDate={fechaFin}
                  startTime={horaInicio}
                  endTime={horaFin}
                  onChange={({ startDate, endDate, startTime, endTime }) => {
                    setFechaInicio(startDate);
                    setFechaFin(endDate);
                    setHoraInicio(startTime);
                    setHoraFin(endTime);
                  }}
                />

                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={sincronizarAgendaSami}
                        onChange={(e) => setSincronizarAgendaSami(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
                      />
                      <span className="text-xs">
                        <span className="block font-semibold text-[var(--text)]">
                          Publicar en la Agenda de SAMI como Actividad Especial
                        </span>
                        <span className="block text-[var(--text-muted)]">
                          Destino:{" "}
                          {esGeneralIglesia
                            ? "Iglesia General"
                            : ministerioNombre || ministerioId || "Ministerio seleccionado"}
                        </span>
                      </span>
                    </label>
                    {currentEvent?.sami_agenda_event_id && sincronizarAgendaSami ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Sincronizado
                      </span>
                    ) : sincronizarAgendaSami ? (
                      <button
                        type="button"
                        disabled={syncingAgenda}
                        onClick={() => void handleRetryAgendaSync()}
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] hover:border-[var(--primary)]"
                      >
                        {syncingAgenda ? "Sincronizando..." : "Sincronizar ahora"}
                      </button>
                    ) : null}
                  </div>
                  {agendaSyncWarning ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <span>{agendaSyncWarning}</span>
                      <button
                        type="button"
                        disabled={syncingAgenda}
                        onClick={() => void handleRetryAgendaSync()}
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-100"
                      >
                        {syncingAgenda ? "Reintentando..." : "Reintentar"}
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/70 p-3.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">
                        Ámbito del Campamento
                      </p>
                      <p className="text-[12px] text-[var(--text-muted)]">
                        Definí si es un retiro general de la iglesia o de un ministerio.
                      </p>
                    </div>
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text)] sm:min-h-0">
                      <input
                        type="checkbox"
                        checked={esGeneralIglesia}
                        onChange={(e) => setEsGeneralIglesia(e.target.checked)}
                        className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
                      />
                      Retiro General de la Iglesia
                    </label>
                  </div>

                  {!esGeneralIglesia && (
                    <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">
                          Ministerio (desde SAMI o manual)
                        </label>
                        {samiMinisterios.length > 0 ? (
                          <select
                            value={ministerioId}
                            onChange={(e) => {
                              const selectedId = e.target.value;
                              setMinisterioId(selectedId);
                              const found = samiMinisterios.find(
                                (m) => m.id === selectedId
                              );
                              if (found) setMinisterioNombre(found.nombre);
                            }}
                            className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] md:h-10 md:rounded-xl md:text-xs"
                          >
                            <option value="">Seleccionar ministerio...</option>
                            {samiMinisterios.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nombre}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={ministerioNombre}
                            onChange={(e) => setMinisterioNombre(e.target.value)}
                            placeholder="Ej. Adolescentes, Jóvenes, Varones..."
                            className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] text-[var(--text)] md:h-10 md:rounded-xl md:text-xs"
                          />
                        )}
                      </div>
                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => setCollaboratorsOpen(true)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-pine-700 transition hover:border-pine-500 dark:text-pine-300 md:min-h-0 md:h-10 md:w-auto md:rounded-xl"
                        >
                          <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Vincular líderes al equipo
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 2: Ubicación y WhatsApp */}
              <section className="space-y-3 border-t border-[var(--border)] pt-5">
                <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  <MapPin className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Ubicación y WhatsApp
                </h3>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                    Ubicación / Predio
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                    <input
                      type="text"
                      maxLength={255}
                      value={ubicacion}
                      onChange={(e) => setUbicacion(e.target.value)}
                      placeholder="Ej. Predio El Bosque, Córdoba"
                      className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] pl-10 pr-3 text-[15px] text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                    />
                  </div>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                      Link de Google Maps (opcional)
                    </label>
                    <div className="relative">
                      <Link2 className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                      <input
                        type="url"
                        maxLength={500}
                        value={ubicacionUrl}
                        onChange={(e) => setUbicacionUrl(e.target.value)}
                        placeholder="https://maps.google.com/..."
                        className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] pl-10 pr-3 text-[15px] text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                      Coordenadas GPS (opcional)
                    </label>
                    <div className="relative">
                      <Globe className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                      <input
                        type="text"
                        maxLength={100}
                        value={coordenadas}
                        onChange={(e) => setCoordenadas(e.target.value)}
                        placeholder="-31.6512, -63.8991"
                        className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] pl-10 pr-3 text-[15px] tabular-nums text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyWhatsAppInfo()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500 md:w-auto md:rounded-xl"
                >
                  <Copy className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Copiar info para WhatsApp
                </button>
              </section>

              {/* Section 3: Tarifas base */}
              <section className="space-y-3 border-t border-[var(--border)] pt-5">
                <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  <DollarSign className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Tarifas base
                </h3>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                      Tarifa Base Acampante (ARS) *
                    </label>
                    <div className="relative">
                      <DollarSign className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        value={costoBase}
                        onChange={(e) => setCostoBase(e.target.value)}
                        className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] pl-10 pr-3 text-[15px] tabular-nums text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
                      Tarifa Profe (opcional)
                    </label>
                    <div className="relative">
                      <DollarSign className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={costoProfe}
                        onChange={(e) => setCostoProfe(e.target.value)}
                        placeholder="Por defecto 50%"
                        className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] pl-10 pr-3 text-[15px] tabular-nums text-[var(--text)] focus:border-pine-500 focus:bg-[var(--surface)] focus:outline-none md:rounded-xl md:text-sm"
                      />
                    </div>
                  </div>
                </div>
              </section>

              <div className="flex justify-end border-t border-[var(--border)] pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-pine-600 px-5 text-sm font-semibold text-white transition hover:bg-pine-700 disabled:opacity-60 md:min-h-[44px] md:w-auto md:text-xs md:font-bold"
                >
                  <Save className="h-4 w-4" strokeWidth={1.75} />
                  {saving ? "Guardando..." : "Guardar Cambios"}
                </button>
              </div>
            </form>
                </Card>
              </>
                );
              },
            },
            {
              id: "importacion",
              label: "Importación y Sync",
              render: () => (
          <div className="space-y-4">
          {canManageSami && (
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-300">
                    <Download className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--text)]">
                      Importar desde SAMI
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      Traé participantes desde la base de la iglesia con filtros por edad, sexo y ministerio.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSamiModalOpen(true)}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500 sm:w-auto md:rounded-xl"
                >
                  <Download className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Importar desde SAMI
                </button>
              </div>

              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-300">
                    <Send className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--text)]">
                      Sincronizar con SAMI
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      Vinculá existentes para completar DNI o creá visitantes nuevos sin duplicados.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSendSamiModalOpen(true)}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500 sm:w-auto md:rounded-xl"
                >
                  <Send className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Sincronizar con SAMI
                </button>
              </div>

              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-300">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--text)]">
                      Registrar participación en SAMI
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      Guardá en el historial de cada persona vinculada su participación en este campamento.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={registeringParticipations}
                  onClick={handleRegisterSamiParticipations}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500 disabled:opacity-60 sm:w-auto md:rounded-xl"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  {registeringParticipations
                    ? "Registrando..."
                    : "Registrar participación"}
                </button>
              </div>

              <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-300">
                    <Users className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <div>
                    <h3 className="text-[14px] font-semibold text-[var(--text)]">
                      Gestionar Equipo
                    </h3>
                    <p className="text-[12px] text-[var(--text-muted)]">
                      Administrá quiénes tienen acceso operativo a este campamento.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCollaboratorsOpen(true)}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-xs font-semibold text-[var(--text)] transition hover:border-pine-500 sm:w-auto md:rounded-xl"
                >
                  <Users className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Gestionar Equipo
                </button>
              </div>
            </div>
          )}

          <Card className="p-4 md:p-5">
            <div className="mb-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                <FileSpreadsheet className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                Importar Datos desde Excel (.xlsx / .csv)
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                Deduplica por DNI e importa automáticamente Padrón/Seguro,
                Cuentas Corrientes, Colectivo, Equipos y Fichas Médicas.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] ?? null;
                handleSelectExcelFile(dropped);
              }}
              onClick={() => !importingExcel && fileInputRef.current?.click()}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition",
                dragActive
                  ? "border-pine-600 bg-pine-50/70 dark:border-pine-400 dark:bg-pine-950/40"
                  : "border-stone-300 bg-surface-subtle/60 hover:border-pine-500/70 dark:border-stone-700 dark:bg-surface-darkSubtle/60"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xlsm,.csv"
                className="hidden"
                onChange={(e) =>
                  handleSelectExcelFile(e.target.files?.[0] ?? null)
                }
              />
              <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-pine-100 text-pine-700 dark:bg-pine-900/60 dark:text-pine-300">
                <Upload className="h-6 w-6" />
              </div>
              {selectedExcelFile ? (
                <>
                  <p className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                    {selectedExcelFile.name}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {(selectedExcelFile.size / 1024).toFixed(1)} KB · Listo para
                    importar en "{currentEvent.nombre}"
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
                    Arrastrá y soltá tu planilla Excel aquí
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    o hacé clic para elegir un archivo .xlsx / .csv desde tu
                    dispositivo
                  </p>
                </>
              )}
            </div>

            {importingExcel && (
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-pine-700 dark:text-pine-300">
                  <span>Procesando hojas, deduplicando DNIs y sincronizando cuentas...</span>
                  <span>{importProgress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                  <div
                    style={{ width: `${importProgress}%` }}
                    className="h-full rounded-full bg-pine-600 transition-all duration-300"
                  />
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {selectedExcelFile && !importingExcel && (
                <button
                  type="button"
                  onClick={() => setSelectedExcelFile(null)}
                  className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-600 dark:border-stone-700 dark:text-stone-300"
                >
                  Quitar archivo
                </button>
              )}
              <button
                type="button"
                disabled={!selectedExcelFile || importingExcel}
                onClick={handleRunExcelImport}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                {importingExcel ? "Importando planilla..." : "Iniciar Importación"}
              </button>
            </div>
          </Card>
          </div>
              ),
            },
            {
              id: "peligro",
              label: "Zona de Peligro",
              tone: "terracotta" as const,
              render: () => (
          <div className="space-y-4">
          {/* Archive / Restore Card */}
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5">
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
          <Card className="border-red-500/30 bg-red-500/[0.03] p-4 md:p-5">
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
          {archivedEventsCard}
          </div>
              ),
            },
          ]}
        />
      )}

      {/* Permanent Delete Confirmation BottomSheet */}

      {/* Excel Import Summary Modal */}
      <BottomSheet
        open={importReport !== null}
        onClose={() => setImportReport(null)}
        title="Resumen de Importación Excel"
        subtitle={
          importReport
            ? `Campamento destino: ${importReport.evento_nombre}`
            : undefined
        }
      >
        {importReport && (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>
                Importación completada exitosamente sin duplicados de DNI.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Acampantes / Personas
                </p>
                <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {importReport.personas_creadas +
                    importReport.personas_actualizadas}
                </p>
                <p className="text-[10px] text-stone-400">
                  {importReport.personas_creadas} nuevas ·{" "}
                  {importReport.personas_actualizadas} act.
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Pagos / Finanzas
                </p>
                <p className="mt-1 text-lg font-extrabold text-pine-700 dark:text-pine-300">
                  {importReport.registros_financieros_cargados}
                </p>
                <p className="text-[10px] text-stone-400">
                  Entregas, ventas y ofrendas
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Fichas Médicas
                </p>
                <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {importReport.fichas_medicas_actualizadas}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Equipos Asignados
                </p>
                <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {importReport.asignaciones_grupos_cargadas}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Colectivo Ida/Vuelta
                </p>
                <p className="mt-1 text-lg font-extrabold text-stone-900 dark:text-stone-100">
                  {importReport.registros_transporte_cargados}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
                <p className="text-[11px] font-semibold text-stone-500">
                  Advertencias
                </p>
                <p className="mt-1 text-lg font-extrabold text-amber-700 dark:text-amber-400">
                  {importReport.errores.length}
                </p>
              </div>
            </div>

            {importReport.errores.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                <p className="mb-1.5 font-bold">
                  Observaciones detectadas en la planilla:
                </p>
                <ul className="list-disc space-y-1 pl-4">
                  {importReport.errores.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setImportReport(null)}
                className="h-10 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white hover:bg-pine-700"
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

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

      <ImportarDesdeSamiModal
        open={samiModalOpen}
        onClose={() => setSamiModalOpen(false)}
        eventId={currentEvent?.id ?? null}
        eventName={currentEvent?.nombre}
      />

      <EnviarASamiModal
        open={sendSamiModalOpen}
        onClose={() => setSendSamiModalOpen(false)}
        eventId={currentEvent?.id ?? null}
        eventName={currentEvent?.nombre}
      />
    </div>
  );
}
