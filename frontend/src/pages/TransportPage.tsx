import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  Bus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { ActionBottomSheet } from "@/components/mobile/ActionBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { PageCardsSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventEnrollmentsQuery } from "@/hooks/useSaacQueries";
import { ApiError, saacApi } from "@/lib/api";
import { formatDNI } from "@/lib/format";
import { formatWhatsAppUrl } from "@/utils/phone";
import { canManageSubgroups, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  TransportVehicleDTO,
  TransportVehicleTramo,
  TransportVehicleType,
} from "@/types/saac";

type TransportTab = "vehiculos" | "asignacion" | "pase";

const VEHICLE_TYPES: Array<{ value: TransportVehicleType; label: string }> = [
  { value: "COLECTIVO", label: "Colectivo" },
  { value: "TRAFIC", label: "Trafic" },
  { value: "COMBI", label: "Combi" },
  { value: "AUTO", label: "Auto" },
  { value: "OTRO", label: "Otro" },
];

const VEHICLE_TYPE_LABELS: Record<TransportVehicleType, string> = {
  COLECTIVO: "Colectivo",
  TRAFIC: "Trafic",
  COMBI: "Combi",
  AUTO: "Auto",
  OTRO: "Otro",
};

function buildWhatsAppHref(tel: string): string {
  return formatWhatsAppUrl(tel) ?? "#";
}

export function TransportPage() {
  const roles = useEffectiveRoles();
  const canEdit = canManageSubgroups(roles);
  const { activeEventId } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<TransportTab>("vehiculos");
  const [selectedTramo, setSelectedTramo] = useState<"IDA" | "VUELTA">("IDA");
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(
    null
  );
  const [search, setSearch] = useState("");

  // Create / Edit Vehicle Modal
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] =
    useState<TransportVehicleDTO | null>(null);
  const [vNombre, setVNombre] = useState("");
  const [vTipo, setVTipo] = useState<TransportVehicleType>("COLECTIVO");
  const [vCapacidad, setVCapacidad] = useState("45");
  const [vPatente, setVPatente] = useState("");
  const [vObs, setVObs] = useState("");
  const [vRespNombre, setVRespNombre] = useState("");
  const [vRespTel, setVRespTel] = useState("");
  const [vTramo, setVTramo] = useState<TransportVehicleTramo>("AMBOS");
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehPage, setVehPage] = useState(1);
  const [assignPage, setAssignPage] = useState(1);
  const [pasePage, setPasePage] = useState(1);
  const TRANSPORT_PAGE_SIZE = 10;
  const [openDownloadId, setOpenDownloadId] = useState<number | null>(null);
  const [downloadingVehicleId, setDownloadingVehicleId] = useState<
    number | null
  >(null);
  const [expandedVehicleId, setExpandedVehicleId] = useState<number | null>(
    null
  );
  const [mobileDownloadVehicle, setMobileDownloadVehicle] =
    useState<TransportVehicleDTO | null>(null);
  const [mobileActionsVehicle, setMobileActionsVehicle] =
    useState<TransportVehicleDTO | null>(null);

  // Move confirmation state when camper is already in another vehicle
  const [moveConfirm, setMoveConfirm] = useState<{
    inscripcionId: number;
    nombre: string;
    message: string;
  } | null>(null);

  const { data: vehicles = [], isLoading: loadingVehicles } = useQuery({
    queryKey: ["transport-vehicles", activeEventId],
    enabled: Boolean(activeEventId),
    queryFn: () => saacApi.listTransportVehicles(activeEventId!),
  });

  const { data: enrollments = [] } = useEventEnrollmentsQuery(activeEventId);
  const activeEnrollments = useMemo(
    () => enrollments.filter((e) => e.estado_inscripcion !== "Cancelada"),
    [enrollments]
  );

  const currentVehicle = useMemo(() => {
    const eligible = vehicles.filter(
      (v) => v.tramo === "AMBOS" || v.tramo === selectedTramo
    );
    if (selectedVehicleId) {
      const found = eligible.find((v) => v.id === selectedVehicleId);
      if (found) return found;
    }
    return eligible[0] ?? null;
  }, [vehicles, selectedVehicleId, selectedTramo]);

  // Map inscripcion_id -> vehicle info for selectedTramo
  const assignmentByInscription = useMemo(() => {
    const map = new Map<
      number,
      { vehicleId: number; vehicleName: string; subio: boolean }
    >();
    for (const v of vehicles) {
      for (const p of v.pasajeros) {
        if (p.tramo === selectedTramo) {
          map.set(p.inscripcion_id, {
            vehicleId: v.id,
            vehicleName: v.nombre,
            subio: p.subio,
          });
        }
      }
    }
    return map;
  }, [vehicles, selectedTramo]);

  const refreshVehicles = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["transport-vehicles", activeEventId],
    });
  };

  const openCreateVehicle = () => {
    setEditingVehicle(null);
    setVNombre("");
    setVTipo("COLECTIVO");
    setVCapacidad("45");
    setVPatente("");
    setVRespNombre("");
    setVRespTel("");
    setVObs("");
    setVTramo("AMBOS");
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v: TransportVehicleDTO) => {
    setEditingVehicle(v);
    setVNombre(v.nombre);
    setVTipo(v.tipo);
    setVCapacidad(String(v.capacidad_asientos));
    setVPatente(v.patente_opcional ?? "");
    setVRespNombre(v.responsable_nombre ?? "");
    setVRespTel(v.responsable_telefono ?? "");
    setVObs(v.observaciones ?? "");
    setVTramo(v.tramo);
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId) return;
    setSavingVehicle(true);
    try {
      const payload = {
        nombre: vNombre.trim(),
        tipo: vTipo,
        capacidad_asientos: Number(vCapacidad) || 1,
        patente_opcional: vPatente.trim() || undefined,
        responsable_nombre: vRespNombre.trim() || undefined,
        responsable_telefono: vRespTel.trim() || undefined,
        observaciones: vObs.trim() || undefined,
        tramo: vTramo,
      };
      if (editingVehicle) {
        await saacApi.updateTransportVehicle(
          activeEventId,
          editingVehicle.id,
          payload
        );
        showSnackbar({
          message: `Vehículo "${payload.nombre}" actualizado.`,
          tone: "success",
        });
      } else {
        const created = await saacApi.createTransportVehicle(
          activeEventId,
          payload
        );
        setSelectedVehicleId(created.id);
        showSnackbar({
          message: `Vehículo "${payload.nombre}" creado.`,
          tone: "success",
        });
      }
      await refreshVehicles();
      setVehicleModalOpen(false);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo guardar el vehículo.",
        tone: "error",
      });
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleDeleteVehicle = async (v: TransportVehicleDTO) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteTransportVehicle(activeEventId, v.id);
      await refreshVehicles();
      showSnackbar({
        message: `Vehículo "${v.nombre}" eliminado.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo eliminar el vehículo.",
        tone: "error",
      });
    }
  };

  const handleAssignPassenger = async (
    inscripcionId: number,
    nombre: string,
    mover = false
  ) => {
    if (!activeEventId || !currentVehicle) return;
    try {
      await saacApi.assignTransportPassenger(activeEventId, currentVehicle.id, {
        inscripcion_id: inscripcionId,
        tramo: selectedTramo,
        mover,
      });
      await refreshVehicles();
      setMoveConfirm(null);
      showSnackbar({
        message: `${nombre} asignado a "${currentVehicle.nombre}" (${selectedTramo}).`,
        tone: "success",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setMoveConfirm({
          inscripcionId,
          nombre,
          message: err.message,
        });
        return;
      }
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo asignar pasajero.",
        tone: "error",
      });
    }
  };

  const handleRemovePassenger = async (
    vehicleId: number,
    inscripcionId: number
  ) => {
    if (!activeEventId) return;
    try {
      await saacApi.removeTransportPassenger(
        activeEventId,
        vehicleId,
        inscripcionId,
        selectedTramo
      );
      await refreshVehicles();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo quitar el pasajero.",
        tone: "error",
      });
    }
  };

  const handleToggleCheckIn = async (
    vehicleId: number,
    inscripcionId: number,
    nextSubio: boolean
  ) => {
    if (!activeEventId) return;
    const queryKey = ["transport-vehicles", activeEventId];
    const previous = queryClient.getQueryData<TransportVehicleDTO[]>(queryKey);

    queryClient.setQueryData<TransportVehicleDTO[]>(queryKey, (old) =>
      (old ?? []).map((veh) =>
        veh.id !== vehicleId
          ? veh
          : {
              ...veh,
              pasajeros: veh.pasajeros.map((p) =>
                p.inscripcion_id === inscripcionId && p.tramo === selectedTramo
                  ? { ...p, subio: nextSubio }
                  : p
              ),
            }
      )
    );

    try {
      await saacApi.toggleTransportPassengerCheckIn(
        activeEventId,
        vehicleId,
        inscripcionId,
        { tramo: selectedTramo, subio: nextSubio }
      );
      await refreshVehicles();
    } catch (err) {
      if (previous !== undefined) {
        queryClient.setQueryData(queryKey, previous);
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar el pase de lista.",
        tone: "error",
      });
    }
  };

  const handleDownloadVehicleReport = async (
    v: TransportVehicleDTO,
    format: "pdf" | "xlsx"
  ) => {
    if (!activeEventId) return;
    setOpenDownloadId(null);
    setDownloadingVehicleId(v.id);
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: "transport",
        format,
        vehicle_ids: [v.id],
        tramo: v.tramo,
      });
      showSnackbar({
        message: `Lista de "${v.nombre}" (${format.toUpperCase()}) descargada.`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo descargar la lista del vehículo.",
        tone: "error",
      });
    } finally {
      setDownloadingVehicleId(null);
    }
  };

  const filteredEnrollments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeEnrollments;
    return activeEnrollments.filter((e) => {
      const n = (e.persona?.nombre_completo ?? "").toLowerCase();
      const d = (e.persona?.dni ?? "").toLowerCase();
      return n.includes(q) || d.includes(q);
    });
  }, [activeEnrollments, search]);

  const checkInPassengers = useMemo(() => {
    if (!currentVehicle) return [];
    const q = search.trim().toLowerCase();
    return currentVehicle.pasajeros.filter((p) => {
      if (p.tramo !== selectedTramo) return false;
      if (!q) return true;
      return (
        p.nombre_completo.toLowerCase().includes(q) ||
        p.dni.toLowerCase().includes(q)
      );
    });
  }, [currentVehicle, selectedTramo, search]);

  if (!activeEventId) {
    return (
      <Card className="p-8 text-center text-sm text-stone-500">
        Seleccioná un campamento para gestionar sus vehículos de transporte.
      </Card>
    );
  }

  return (
    <div>
      <SwipeableTabPager
        ariaLabel="Secciones de transporte"
        activeTabId={activeTab}
        onTabChange={setActiveTab}
        headerSlot={
          <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
            <MobilePageHeader
              title="Transporte"
              count={vehicles.length}
              primaryAction={
                canEdit
                  ? {
                      label: "Nuevo",
                      icon: Plus,
                      onClick: openCreateVehicle,
                    }
                  : undefined
              }
            />

            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
              <div>
                <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                  <Bus className="h-5 w-5 text-pine-600 dark:text-pine-400" />
                  Transporte
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Gestión multi-vehículo (colectivos, trafics, combis y autos),
                  asignación por tramo y pase de lista
                </p>
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={openCreateVehicle}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
                >
                  <Plus className="h-4 w-4" />
                  Nuevo Transporte
                </button>
              )}
            </div>
          </div>
        }
        tabs={[
          {
            id: "vehiculos",
            label: "Resumen",
            count: vehicles.length,
            render: () => (
        <div className="space-y-4">
          {loadingVehicles ? (
            <PageCardsSkeleton cards={4} />
          ) : vehicles.length === 0 ? (
            <Card className="space-y-3 py-10 text-center">
              <Bus className="mx-auto h-8 w-8 text-stone-400" />
              <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                Todavía no hay vehículos cargados en este campamento
              </p>
              <p className="text-xs text-stone-500">
                Creá un colectivo, trafic, combi o auto para comenzar a asignar
                pasajeros.
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={openCreateVehicle}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar primer vehículo
                </button>
              )}
            </Card>
          ) : (() => {
            const totalVehPages = Math.max(
              1,
              Math.ceil(vehicles.length / TRANSPORT_PAGE_SIZE)
            );
            const safeVehPage = Math.min(vehPage, totalVehPages);
            const vehStart = (safeVehPage - 1) * TRANSPORT_PAGE_SIZE;
            const paginatedVehicles = vehicles.slice(
              vehStart,
              vehStart + TRANSPORT_PAGE_SIZE
            );

            return (
            <>
            {/* Mobile compact expandable accordion (< md) */}
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] md:hidden">
              {paginatedVehicles.map((v) => {
                const cap = Math.max(1, v.capacidad_asientos);
                const occIda = v.ocupados_ida;
                const occVuelta = v.ocupados_vuelta;
                const pctIda = Math.min(100, Math.round((occIda / cap) * 100));
                const pctVuelta = Math.min(
                  100,
                  Math.round((occVuelta / cap) * 100)
                );
                const maxPct =
                  v.tramo === "AMBOS"
                    ? Math.max(pctIda, pctVuelta)
                    : v.tramo === "IDA"
                      ? pctIda
                      : pctVuelta;
                const isExpanded = expandedVehicleId === v.id;
                const metaResumen =
                  v.tramo === "AMBOS"
                    ? `IDA ${occIda}/${v.capacidad_asientos} · VTA ${occVuelta}/${v.capacidad_asientos}`
                    : v.tramo === "IDA"
                      ? `IDA ${occIda}/${v.capacidad_asientos} asientos`
                      : `VUELTA ${occVuelta}/${v.capacidad_asientos} asientos`;
                const telClean = v.responsable_telefono?.trim() ?? "";

                return (
                  <div key={v.id}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedVehicleId((prev) =>
                          prev === v.id ? null : v.id
                        )
                      }
                      className="min-h-[72px] w-full px-3.5 py-3 text-left transition active:bg-black/[0.02]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span className="truncate text-[15px] font-semibold text-[var(--text)]">
                            {v.nombre}
                          </span>
                          <span className="shrink-0 rounded-md bg-pine-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-pine-700 dark:bg-pine-950/50 dark:text-pine-300">
                            {VEHICLE_TYPE_LABELS[v.tipo] ?? v.tipo}
                          </span>
                          <span className="shrink-0 rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-muted)]">
                            {v.tramo}
                          </span>
                        </div>
                        <ChevronDown
                          className={cn(
                            "h-[18px] w-[18px] shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                            isExpanded && "rotate-180"
                          )}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[12px] tabular-nums text-[var(--text-muted)]">
                          <span className="shrink-0">{metaResumen}</span>
                          {v.responsable_nombre && (
                            <span className="truncate text-right">
                              Resp: {v.responsable_nombre}
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              maxPct >= 100
                                ? "bg-terracotta-500"
                                : "bg-pine-600 dark:bg-pine-400"
                            )}
                            style={{ width: `${maxPct}%` }}
                          />
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="space-y-3 border-t border-[var(--border)] bg-[var(--background)]/40 px-3.5 pb-3.5 pt-2.5">
                        {(v.tramo === "AMBOS" || v.tramo === "IDA") && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[12px] font-semibold">
                              <span className="text-[var(--text-muted)]">
                                Ocupación IDA
                              </span>
                              <span className="tabular-nums text-[var(--text)]">
                                {occIda} / {v.capacidad_asientos} asientos
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-pine-600 transition-all"
                                style={{ width: `${pctIda}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {(v.tramo === "AMBOS" || v.tramo === "VUELTA") && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[12px] font-semibold">
                              <span className="text-[var(--text-muted)]">
                                Ocupación VUELTA
                              </span>
                              <span className="tabular-nums text-[var(--text)]">
                                {occVuelta} / {v.capacidad_asientos} asientos
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                              <div
                                className="h-full rounded-full bg-pine-500 transition-all"
                                style={{ width: `${pctVuelta}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {(v.patente_opcional || v.observaciones) && (
                          <p className="text-[12px] text-[var(--text-muted)]">
                            {v.patente_opcional
                              ? `Patente: ${v.patente_opcional}`
                              : ""}
                            {v.patente_opcional && v.observaciones ? " · " : ""}
                            {v.observaciones ?? ""}
                          </p>
                        )}

                        {(v.responsable_nombre || telClean) && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                                Responsable
                              </p>
                              <p className="truncate text-[13px] font-semibold text-[var(--text)]">
                                {v.responsable_nombre || "Asignado"}
                              </p>
                              {telClean && (
                                <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
                                  {telClean}
                                </p>
                              )}
                            </div>
                            {telClean && (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <a
                                  href={`tel:${telClean}`}
                                  aria-label={`Llamar a ${v.responsable_nombre || "responsable"}`}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-300"
                                >
                                  <Phone className="h-4 w-4" strokeWidth={1.75} />
                                </a>
                                <a
                                  href={buildWhatsAppHref(telClean)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`WhatsApp a ${v.responsable_nombre || "responsable"}`}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-pine-50 text-pine-700 dark:bg-pine-950/50 dark:text-pine-300"
                                >
                                  <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVehicleId(v.id);
                              setActiveTab("asignacion");
                            }}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-pine-600 px-3 text-[13px] font-semibold text-white"
                          >
                            Asignar pasajeros
                          </button>
                          <button
                            type="button"
                            disabled={downloadingVehicleId === v.id}
                            onClick={() => setMobileDownloadVehicle(v)}
                            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--text)] disabled:opacity-60"
                          >
                            <Download className="h-4 w-4" strokeWidth={1.75} />
                            <span>
                              {downloadingVehicleId === v.id
                                ? "..."
                                : "Descargar"}
                            </span>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setMobileActionsVehicle(v)}
                              aria-label={`Más opciones para ${v.nombre}`}
                              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                            >
                              <MoreHorizontal className="h-4 w-4" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop cards (>= md): intact */}
            <div className="hidden grid-cols-1 gap-4 md:grid md:grid-cols-2">
              {paginatedVehicles.map((v) => {
                const occIda = v.ocupados_ida;
                const occVuelta = v.ocupados_vuelta;
                const pctIda = Math.min(
                  100,
                  Math.round((occIda / Math.max(1, v.capacidad_asientos)) * 100)
                );
                const pctVuelta = Math.min(
                  100,
                  Math.round(
                    (occVuelta / Math.max(1, v.capacidad_asientos)) * 100
                  )
                );

                return (
                  <Card key={v.id} className="space-y-3.5 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                            {v.nombre}
                          </h3>
                          <StatusBadge label={v.tipo} variant="pine" />
                          <StatusBadge label={v.tramo} variant="neutral" />
                        </div>
                        {(v.patente_opcional || v.observaciones) && (
                          <p className="mt-1 text-[11px] text-stone-500">
                            {v.patente_opcional
                              ? `Patente: ${v.patente_opcional}`
                              : ""}
                            {v.patente_opcional && v.observaciones ? " · " : ""}
                            {v.observaciones ?? ""}
                          </p>
                        )}
                        {(v.responsable_nombre || v.responsable_telefono) && (
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-stone-600 dark:text-stone-400">
                            <span>
                              Resp:{" "}
                              <strong>
                                {v.responsable_nombre || "Asignado"}
                              </strong>
                            </span>
                            {v.responsable_telefono && (
                              <a
                                href={`tel:${v.responsable_telefono}`}
                                className="inline-flex items-center gap-1 font-semibold text-pine-700 hover:underline dark:text-pine-300"
                              >
                                <Phone className="h-3 w-3" />
                                {v.responsable_telefono}
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditVehicle(v)}
                            title="Editar vehículo"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:border-pine-500 dark:border-stone-700 dark:text-stone-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteVehicle(v)}
                            title="Eliminar vehículo"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-400 hover:border-red-300 hover:text-red-600 dark:border-stone-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {(v.tramo === "AMBOS" || v.tramo === "IDA") && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-stone-500">Ocupación IDA</span>
                          <span className="tabular-nums text-stone-900 dark:text-stone-100">
                            {occIda} / {v.capacidad_asientos} asientos
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle dark:bg-surface-darkSubtle">
                          <div
                            className="h-full rounded-full bg-pine-600 transition-all"
                            style={{ width: `${pctIda}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {(v.tramo === "AMBOS" || v.tramo === "VUELTA") && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-stone-500">
                            Ocupación VUELTA
                          </span>
                          <span className="tabular-nums text-stone-900 dark:text-stone-100">
                            {occVuelta} / {v.capacidad_asientos} asientos
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle dark:bg-surface-darkSubtle">
                          <div
                            className="h-full rounded-full bg-pine-500 transition-all"
                            style={{ width: `${pctVuelta}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVehicleId(v.id);
                          setActiveTab("asignacion");
                        }}
                        className="text-xs font-bold text-pine-600 hover:underline dark:text-pine-400"
                      >
                        Asignar pasajeros →
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          disabled={downloadingVehicleId === v.id}
                          onClick={() =>
                            setOpenDownloadId((prev) =>
                              prev === v.id ? null : v.id
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 text-[11px] font-semibold text-stone-700 hover:bg-surface-subtle disabled:opacity-60 dark:border-stone-700 dark:text-stone-200"
                        >
                          <Download className="h-3.5 w-3.5" />
                          {downloadingVehicleId === v.id
                            ? "Generando..."
                            : "Descargar lista"}
                          <ChevronDown className="h-3 w-3 opacity-70" />
                        </button>
                        {openDownloadId === v.id && (
                          <div className="absolute right-0 bottom-9 z-20 w-44 rounded-xl border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-900">
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadVehicleReport(v, "pdf")
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                            >
                              <FileText className="h-3.5 w-3.5 text-red-600" />
                              Descargar PDF
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadVehicleReport(v, "xlsx")
                              }
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                            >
                              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                              Descargar Excel (.xlsx)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
            {vehicles.length > TRANSPORT_PAGE_SIZE && (
              <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs md:rounded-2xl md:px-4 md:py-2.5">
                <span className="tabular-nums text-[var(--text-muted)]">
                  {vehStart + 1}–
                  {Math.min(vehicles.length, vehStart + TRANSPORT_PAGE_SIZE)} de{" "}
                  {vehicles.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeVehPage <= 1}
                    onClick={() => setVehPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-11 min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold text-[var(--text)] disabled:opacity-40 md:h-8 md:min-h-0 md:px-2.5"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={safeVehPage >= totalVehPages}
                    onClick={() => setVehPage((p) => p + 1)}
                    className="inline-flex h-11 min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold text-[var(--text)] disabled:opacity-40 md:h-8 md:min-h-0 md:px-2.5"
                  >
                    Siguiente
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            )}
            </>
            );
          })()}
        </div>
            ),
          },
          {
            id: "asignacion",
            label: "Asignación",
            render: () => (
        <div className="space-y-4">
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-700 dark:bg-surface-darkSubtle">
                {(["IDA", "VUELTA"] as const).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => setSelectedTramo(tr)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-bold transition",
                      selectedTramo === tr
                        ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                        : "text-stone-500"
                    )}
                  >
                    {tr}
                  </button>
                ))}
              </div>

              <select
                value={currentVehicle?.id ?? ""}
                onChange={(e) =>
                  setSelectedVehicleId(
                    e.target.value ? Number(e.target.value) : null
                  )
                }
                aria-label="Seleccionar vehículo destino"
                className="h-10 rounded-xl border border-stone-200 bg-surface-light px-3 text-xs font-bold text-stone-800 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              >
                {vehicles
                  .filter(
                    (v) => v.tramo === "AMBOS" || v.tramo === selectedTramo
                  )
                  .map((v) => {
                    const occ =
                      selectedTramo === "IDA"
                        ? v.ocupados_ida
                        : v.ocupados_vuelta;
                    return (
                      <option key={v.id} value={v.id}>
                        {v.nombre} ({occ}/{v.capacidad_asientos})
                      </option>
                    );
                  })}
              </select>
            </div>

            <div className="relative min-w-[220px] sm:max-w-xs sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar participante..."
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-9 pr-3 text-xs dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </Card>

          {!currentVehicle ? (
            <Card className="py-8 text-center text-xs text-stone-500">
              Creá primero un vehículo habilitado para {selectedTramo} en la
              pestaña Resumen / Vehículos.
            </Card>
          ) : (
            <Card padded={false} className="overflow-hidden">
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {filteredEnrollments
                  .slice(
                    (Math.min(
                      assignPage,
                      Math.max(
                        1,
                        Math.ceil(
                          filteredEnrollments.length / TRANSPORT_PAGE_SIZE
                        )
                      )
                    ) -
                      1) *
                      TRANSPORT_PAGE_SIZE,
                    Math.min(
                      assignPage,
                      Math.max(
                        1,
                        Math.ceil(
                          filteredEnrollments.length / TRANSPORT_PAGE_SIZE
                        )
                      )
                    ) * TRANSPORT_PAGE_SIZE
                  )
                  .map((enr) => {
                  const currentAssig = assignmentByInscription.get(enr.id);
                  const isInCurrent =
                    currentAssig?.vehicleId === currentVehicle.id;
                  const isInOther =
                    currentAssig && currentAssig.vehicleId !== currentVehicle.id;

                  return (
                    <div
                      key={enr.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-stone-900 dark:text-stone-100">
                          {enr.persona?.nombre_completo ??
                            `Inscripción #${enr.id}`}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          DNI {formatDNI(enr.persona?.dni ?? "")} ·{" "}
                          {enr.rol_evento}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isInCurrent ? (
                          <>
                            <StatusBadge
                              label={`En ${currentVehicle.nombre}`}
                              variant="pine"
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRemovePassenger(
                                    currentVehicle.id,
                                    enr.id
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 text-[11px] font-semibold text-stone-600 hover:border-red-300 hover:text-red-600 dark:border-stone-700 dark:text-stone-300"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                Quitar
                              </button>
                            )}
                          </>
                        ) : isInOther ? (
                          <>
                            <StatusBadge
                              label={`En ${currentAssig.vehicleName}`}
                              variant="warning"
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAssignPassenger(
                                    enr.id,
                                    enr.persona?.nombre_completo ??
                                      `#${enr.id}`,
                                    false
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                                Mover aquí
                              </button>
                            )}
                          </>
                        ) : (
                          canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleAssignPassenger(
                                  enr.id,
                                  enr.persona?.nombre_completo ?? `#${enr.id}`,
                                  false
                                )
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-pine-600 px-3 text-[11px] font-bold text-white hover:bg-pine-700"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Asignar
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {filteredEnrollments.length > TRANSPORT_PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-stone-200 px-4 py-2.5 text-xs dark:border-stone-800">
                  <span className="text-stone-500">
                    Pág. {assignPage} /{" "}
                    {Math.ceil(
                      filteredEnrollments.length / TRANSPORT_PAGE_SIZE
                    )}{" "}
                    ({filteredEnrollments.length} participantes)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={assignPage <= 1}
                      onClick={() => setAssignPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold disabled:opacity-40 dark:border-stone-700"
                    >
                      Ant.
                    </button>
                    <button
                      type="button"
                      disabled={
                        assignPage >=
                        Math.ceil(
                          filteredEnrollments.length / TRANSPORT_PAGE_SIZE
                        )
                      }
                      onClick={() => setAssignPage((p) => p + 1)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold disabled:opacity-40 dark:border-stone-700"
                    >
                      Sig.
                    </button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
            ),
          },
          {
            id: "pase",
            label: "Pase de Lista",
            render: () => (
        <div className="space-y-4">
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-700 dark:bg-surface-darkSubtle">
                {(["IDA", "VUELTA"] as const).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => setSelectedTramo(tr)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-bold transition",
                      selectedTramo === tr
                        ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                        : "text-stone-500"
                    )}
                  >
                    {tr}
                  </button>
                ))}
              </div>

              <select
                value={currentVehicle?.id ?? ""}
                onChange={(e) =>
                  setSelectedVehicleId(
                    e.target.value ? Number(e.target.value) : null
                  )
                }
                aria-label="Seleccionar vehículo para pase de lista"
                className="h-10 rounded-xl border border-stone-200 bg-surface-light px-3 text-xs font-bold text-stone-800 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
              >
                {vehicles
                  .filter(
                    (v) => v.tramo === "AMBOS" || v.tramo === selectedTramo
                  )
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.nombre}
                    </option>
                  ))}
              </select>
            </div>

            <div className="relative min-w-[220px] sm:max-w-xs sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar en este vehículo..."
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-9 pr-3 text-xs dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </Card>

          {!currentVehicle || checkInPassengers.length === 0 ? (
            <Card className="py-8 text-center text-xs text-stone-500">
              No hay pasajeros asignados a este vehículo en el tramo{" "}
              {selectedTramo}.
            </Card>
          ) : (
            <Card padded={false} className="overflow-hidden">
              <div className="divide-y divide-stone-100 dark:divide-stone-800">
                {checkInPassengers
                  .slice(
                    (Math.min(
                      pasePage,
                      Math.max(
                        1,
                        Math.ceil(
                          checkInPassengers.length / TRANSPORT_PAGE_SIZE
                        )
                      )
                    ) -
                      1) *
                      TRANSPORT_PAGE_SIZE,
                    Math.min(
                      pasePage,
                      Math.max(
                        1,
                        Math.ceil(
                          checkInPassengers.length / TRANSPORT_PAGE_SIZE
                        )
                      )
                    ) * TRANSPORT_PAGE_SIZE
                  )
                  .map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-stone-900 dark:text-stone-100">
                        {p.nombre_completo}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        DNI {formatDNI(p.dni)} · {p.rol_evento}
                        {p.tutor_telefono ? ` · Tel: ${p.tutor_telefono}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        void handleToggleCheckIn(
                          currentVehicle.id,
                          p.inscripcion_id,
                          !p.subio
                        )
                      }
                      className={cn(
                        "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition",
                        p.subio
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "border-stone-200 bg-surface-subtle text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {p.subio ? "Subió" : "No subió"}
                    </button>
                  </div>
                ))}
              </div>
              {checkInPassengers.length > TRANSPORT_PAGE_SIZE && (
                <div className="flex items-center justify-between border-t border-stone-200 px-4 py-2.5 text-xs dark:border-stone-800">
                  <span className="text-stone-500">
                    Pág. {pasePage} /{" "}
                    {Math.ceil(checkInPassengers.length / TRANSPORT_PAGE_SIZE)}{" "}
                    ({checkInPassengers.length} pasajeros)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pasePage <= 1}
                      onClick={() => setPasePage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold disabled:opacity-40 dark:border-stone-700"
                    >
                      Ant.
                    </button>
                    <button
                      type="button"
                      disabled={
                        pasePage >=
                        Math.ceil(
                          checkInPassengers.length / TRANSPORT_PAGE_SIZE
                        )
                      }
                      onClick={() => setPasePage((p) => p + 1)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold disabled:opacity-40 dark:border-stone-700"
                    >
                      Sig.
                    </button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>
            ),
          },
        ]}
      />

      {/* Create / Edit Vehicle Modal */}
      <BottomSheet
        open={vehicleModalOpen}
        onClose={() => !savingVehicle && setVehicleModalOpen(false)}
        title={editingVehicle ? "Editar Transporte" : "Nuevo Transporte"}
        subtitle="Configurá el vehículo, su capacidad de asientos y el tramo habilitado"
      >
        <form onSubmit={handleSaveVehicle} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Nombre del Vehículo *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={vNombre}
              onChange={(e) => setVNombre(e.target.value)}
              placeholder='Ej. "Colectivo 1 - Chevallier" o "Trafic Blanca"'
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Tipo
              </label>
              <select
                value={vTipo}
                onChange={(e) => setVTipo(e.target.value as TransportVehicleType)}
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Capacidad de Asientos *
              </label>
              <input
                type="number"
                required
                min={1}
                max={200}
                value={vCapacidad}
                onChange={(e) => setVCapacidad(e.target.value)}
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Tramo
              </label>
              <select
                value={vTramo}
                onChange={(e) =>
                  setVTramo(e.target.value as TransportVehicleTramo)
                }
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              >
                <option value="AMBOS">IDA y VUELTA</option>
                <option value="IDA">Solo IDA</option>
                <option value="VUELTA">Solo VUELTA</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Patente (opcional)
              </label>
              <input
                type="text"
                value={vPatente}
                onChange={(e) => setVPatente(e.target.value)}
                placeholder="Ej. AE123BC"
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          <div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Responsable del vehículo (opcional)
                </label>
                <input
                  type="text"
                  value={vRespNombre}
                  onChange={(e) => setVRespNombre(e.target.value)}
                  placeholder="Ej. Profe Marcos"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Teléfono del responsable (opcional)
                </label>
                <input
                  type="tel"
                  value={vRespTel}
                  onChange={(e) => setVRespTel(e.target.value)}
                  placeholder="Ej. +5493572..."
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Observaciones (opcional)
            </label>
            <input
              type="text"
              value={vObs}
              onChange={(e) => setVObs(e.target.value)}
              placeholder="Ej. Sale desde la iglesia a las 07:30"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setVehicleModalOpen(false)}
              className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingVehicle}
              className="h-10 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-60"
            >
              {savingVehicle
                ? "Guardando..."
                : editingVehicle
                  ? "Guardar Cambios"
                  : "Crear Transporte"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Move Passenger Confirmation Modal */}
      <BottomSheet
        open={moveConfirm !== null}
        onClose={() => setMoveConfirm(null)}
        title="Mover Pasajero de Vehículo"
        subtitle={moveConfirm?.nombre}
      >
        {moveConfirm && currentVehicle && (
          <div className="space-y-4">
            <p className="text-xs text-stone-700 dark:text-stone-300">
              {moveConfirm.message}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveConfirm(null)}
                className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleAssignPassenger(
                    moveConfirm.inscripcionId,
                    moveConfirm.nombre,
                    true
                  )
                }
                className="h-10 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700"
              >
                Mover a {currentVehicle.nombre}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <ActionBottomSheet
        open={mobileDownloadVehicle !== null}
        onClose={() => setMobileDownloadVehicle(null)}
        title="Descargar lista"
        subtitle={mobileDownloadVehicle?.nombre}
        actions={
          mobileDownloadVehicle
            ? [
                {
                  id: "dl-pdf",
                  label: "Descargar PDF",
                  description: "Planilla lista para imprimir",
                  icon: FileText,
                  tone: "pine",
                  onClick: () =>
                    void handleDownloadVehicleReport(
                      mobileDownloadVehicle,
                      "pdf"
                    ),
                },
                {
                  id: "dl-xlsx",
                  label: "Descargar Excel (.xlsx)",
                  description: "Planilla editable de pasajeros",
                  icon: FileSpreadsheet,
                  onClick: () =>
                    void handleDownloadVehicleReport(
                      mobileDownloadVehicle,
                      "xlsx"
                    ),
                },
              ]
            : []
        }
      />

      <ActionBottomSheet
        open={mobileActionsVehicle !== null}
        onClose={() => setMobileActionsVehicle(null)}
        title={mobileActionsVehicle?.nombre ?? "Opciones del vehículo"}
        actions={
          mobileActionsVehicle
            ? [
                {
                  id: "edit-veh",
                  label: "Editar vehículo",
                  icon: Pencil,
                  onClick: () => openEditVehicle(mobileActionsVehicle),
                },
                {
                  id: "del-veh",
                  label: "Eliminar vehículo",
                  icon: Trash2,
                  tone: "danger",
                  onClick: () => void handleDeleteVehicle(mobileActionsVehicle),
                },
              ]
            : []
        }
      />
    </div>
  );
}
