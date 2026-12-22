import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Download,
  Pencil,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import { EnviarASamiModal } from "@/components/modals/EnviarASamiModal";
import { ImportarDesdeSamiModal } from "@/components/modals/ImportarDesdeSamiModal";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { PaymentStatusBadge, StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventEnrollmentsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
} from "@/lib/db";
import { formatDateAR, formatDNI } from "@/lib/format";
import { canManageSubgroups, canManageUsers, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  EnrollmentDTO,
  RolEvento,
  Sexo,
  TransportRosterDTO,
} from "@/types/saac";

const ROLE_OPTIONS: RolEvento[] = [
  "Acampante",
  "Profe",
  "Cocina",
  "Recreacion",
  "Predicador",
  "Niño",
  "Tesorero",
  "EncargadoPieza",
  "Organizador",
];

function calcAge(birthISO?: string | null): number | null {
  if (!birthISO) return null;
  const dob = new Date(birthISO + "T00:00:00");
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

export function CampersPage() {
  const effectiveRoles = useEffectiveRoles();
  const canEdit = canManageSubgroups(effectiveRoles);
  const canManageSami = canManageUsers(effectiveRoles);
  const {
    activeEventId,
    isOnline,
    setQuickEnrollOpen,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const { data: enrollments = [], isLoading } =
    useEventEnrollmentsQuery(activeEventId);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<string>("ALL");

  // Edit BottomSheet state
  const [editing, setEditing] = useState<EnrollmentDTO | null>(null);
  const [editNombre, setEditNombre] = useState("");
  const [editDni, setEditDni] = useState("");
  const [editFechaNac, setEditFechaNac] = useState("");
  const [editSexo, setEditSexo] = useState<Sexo>("F");
  const [editDireccion, setEditDireccion] = useState("");
  const [editTutorNombre, setEditTutorNombre] = useState("");
  const [editTutorTel, setEditTutorTel] = useState("");
  const [editRol, setEditRol] = useState<RolEvento>("Acampante");
  const [editIda, setEditIda] = useState(true);
  const [editVuelta, setEditVuelta] = useState(true);
  const [editNoAsiste, setEditNoAsiste] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<EnrollmentDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [samiModalOpen, setSamiModalOpen] = useState(false);
  const [sendSamiModalOpen, setSendSamiModalOpen] = useState(false);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["pending-balances"] }),
      queryClient.invalidateQueries({ queryKey: ["transport"] }),
      queryClient.invalidateQueries({ queryKey: ["insurance"] }),
      queryClient.invalidateQueries({ queryKey: ["subgroups"] }),
      queryClient.invalidateQueries({ queryKey: ["medical-records"] }),
    ]);
  };

  const openEditSheet = (enr: EnrollmentDTO) => {
    setEditing(enr);
    setEditNombre(enr.persona?.nombre_completo ?? "");
    setEditDni(enr.persona?.dni ?? "");
    setEditFechaNac(enr.persona?.fecha_nacimiento ?? "");
    setEditSexo(enr.persona?.sexo ?? "F");
    setEditDireccion(enr.persona?.direccion ?? "");
    setEditTutorNombre(enr.persona?.tutor_nombre ?? "");
    setEditTutorTel(enr.persona?.tutor_telefono ?? "");
    setEditRol(enr.rol_evento);
    setEditIda(enr.va_colectivo_ida);
    setEditVuelta(enr.va_colectivo_vuelta);
    setEditNoAsiste(enr.estado_inscripcion === "Cancelada");
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    const updateData = {
      nombre_completo: editNombre.trim(),
      dni: editDni.trim(),
      fecha_nacimiento: editFechaNac || undefined,
      sexo: editSexo,
      direccion: editDireccion.trim(),
      tutor_nombre: editTutorNombre.trim(),
      tutor_telefono: editTutorTel.trim(),
      rol_evento: editRol,
      va_colectivo_ida: editIda,
      va_colectivo_vuelta: editVuelta,
      estado_inscripcion: (editNoAsiste ? "Cancelada" : "Pendiente") as
        | "Cancelada"
        | "Pendiente",
    };

    const queueOfflineEdit = async () => {
      if (!activeEventId) return;
      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId,
        type: "ENROLLMENT_UPDATE",
        payload: { enrollment_id: editing.id, data: updateData },
        label: `Editar datos: ${updateData.nombre_completo}`,
        queued_at: new Date().toISOString(),
      });
      const key = cacheKeys.enrollments(activeEventId);
      const snap = await offlineDb.enrollments.get(key);
      if (snap) {
        const nextList = snap.data.map((item) =>
          item.id === editing.id
            ? {
                ...item,
                rol_evento: editRol,
                va_colectivo_ida: editIda,
                va_colectivo_vuelta: editVuelta,
                estado_inscripcion: updateData.estado_inscripcion,
                persona: item.persona
                  ? {
                      ...item.persona,
                      nombre_completo: updateData.nombre_completo,
                      dni: updateData.dni,
                      fecha_nacimiento:
                        updateData.fecha_nacimiento ??
                        item.persona.fecha_nacimiento,
                      sexo: editSexo,
                      direccion: updateData.direccion,
                      tutor_nombre: updateData.tutor_nombre,
                      tutor_telefono: updateData.tutor_telefono,
                    }
                  : item.persona,
              }
            : item
        );
        await offlineDb.enrollments.put({
          ...snap,
          updated_at: new Date().toISOString(),
          data: nextList,
        });
        queryClient.setQueryData(["enrollments", activeEventId], nextList);
      }

      // Keep cached Transport roster immediately synchronized too
      const transportKey = cacheKeys.transport(activeEventId);
      const transportSnap = await offlineDb.transportRosters.get(transportKey);
      if (transportSnap) {
        const nextParticipants = transportSnap.data.participantes.map((item) =>
          item.inscripcion_id === editing.id
            ? {
                ...item,
                nombre_completo: updateData.nombre_completo,
                dni: updateData.dni,
                rol_evento: editRol,
                tutor_nombre: updateData.tutor_nombre,
                tutor_telefono: updateData.tutor_telefono,
                viaja_ida: editIda,
                viaja_vuelta: editVuelta,
                check_in_ida: editIda && !editNoAsiste ? item.check_in_ida : false,
                check_in_vuelta:
                  editVuelta && !editNoAsiste ? item.check_in_vuelta : false,
              }
            : item
        );
        const nextRoster: TransportRosterDTO = {
          ...transportSnap.data,
          total_viaja_ida: nextParticipants.filter((p) => p.viaja_ida).length,
          total_viaja_vuelta: nextParticipants.filter((p) => p.viaja_vuelta)
            .length,
          total_check_in_ida: nextParticipants.filter((p) => p.check_in_ida)
            .length,
          total_check_in_vuelta: nextParticipants.filter(
            (p) => p.check_in_vuelta
          ).length,
          participantes: nextParticipants,
        };
        await offlineDb.transportRosters.put({
          ...transportSnap,
          updated_at: new Date().toISOString(),
          data: nextRoster,
        });
        queryClient.setQueryData(["transport", activeEventId], nextRoster);
      }

      setPendingMutationsCount(await getTotalPendingMutationsCount());
      setEditing(null);
      showSnackbar({
        message: `Cambios de ${updateData.nombre_completo} guardados sin conexión (se sincronizarán al volver la señal).`,
        tone: "warning",
      });
    };

    try {
      if (!isOnline) {
        await queueOfflineEdit();
        return;
      }
      await saacApi.updateEnrollment(editing.id, updateData);
      await invalidateAll();
      setEditing(null);
      showSnackbar({
        message: `Datos de ${editNombre.trim()} actualizados.`,
        tone: "success",
      });
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineEdit();
        return;
      }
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

  const handleToggleAttendance = async (enr: EnrollmentDTO) => {
    const isCurrentlyAbsent = enr.estado_inscripcion === "Cancelada";
    const nextAsiste = isCurrentlyAbsent;

    const queueOfflineAttendance = async () => {
      if (!activeEventId) return;
      await offlineDb.pendingOfflineActions.add({
        evento_id: activeEventId,
        type: "ENROLLMENT_ATTENDANCE",
        payload: { enrollment_id: enr.id, asiste: nextAsiste },
        label: `Asistencia: ${enr.persona?.nombre_completo ?? `#${enr.id}`}`,
        queued_at: new Date().toISOString(),
      });
      const key = cacheKeys.enrollments(activeEventId);
      const snap = await offlineDb.enrollments.get(key);
      if (snap) {
        const nextList = snap.data.map((item) =>
          item.id === enr.id
            ? {
                ...item,
                estado_inscripcion: nextAsiste
                  ? ("Pendiente" as const)
                  : ("Cancelada" as const),
              }
            : item
        );
        await offlineDb.enrollments.put({
          ...snap,
          updated_at: new Date().toISOString(),
          data: nextList,
        });
        queryClient.setQueryData(["enrollments", activeEventId], nextList);
      }

      // Keep cached Transport roster synchronized when marking "No asiste"
      const transportKey = cacheKeys.transport(activeEventId);
      const transportSnap = await offlineDb.transportRosters.get(transportKey);
      if (transportSnap && !nextAsiste) {
        const nextParticipants = transportSnap.data.participantes.map((item) =>
          item.inscripcion_id === enr.id
            ? {
                ...item,
                check_in_ida: false,
                check_in_vuelta: false,
              }
            : item
        );
        const nextRoster: TransportRosterDTO = {
          ...transportSnap.data,
          total_check_in_ida: nextParticipants.filter((p) => p.check_in_ida)
            .length,
          total_check_in_vuelta: nextParticipants.filter(
            (p) => p.check_in_vuelta
          ).length,
          participantes: nextParticipants,
        };
        await offlineDb.transportRosters.put({
          ...transportSnap,
          updated_at: new Date().toISOString(),
          data: nextRoster,
        });
        queryClient.setQueryData(["transport", activeEventId], nextRoster);
      }

      setPendingMutationsCount(await getTotalPendingMutationsCount());
      showSnackbar({
        message: `${enr.persona?.nombre_completo ?? "Participante"} actualizado sin conexión (se sincronizará al volver la señal).`,
        tone: "warning",
      });
    };

    try {
      if (!isOnline) {
        await queueOfflineAttendance();
        return;
      }
      await saacApi.toggleEnrollmentAttendance(enr.id, nextAsiste);
      await invalidateAll();
      showSnackbar({
        message: nextAsiste
          ? `${enr.persona?.nombre_completo ?? "Participante"} marcado como Activo.`
          : `${enr.persona?.nombre_completo ?? "Participante"} marcado como "No asiste".`,
        tone: "info",
      });
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineAttendance();
        return;
      }
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar la asistencia.",
        tone: "error",
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await saacApi.deleteEnrollment(deleteTarget.id);
      await invalidateAll();
      showSnackbar({
        message: `${deleteTarget.persona?.nombre_completo ?? "Participante"} eliminado del campamento.`,
        tone: "info",
      });
      setDeleteTarget(null);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo eliminar el registro.",
        tone: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return enrollments.filter((enr) => {
      if (filter === "NO_ASISTE") {
        if (enr.estado_inscripcion !== "Cancelada") return false;
      } else if (filter === "ACTIVOS") {
        if (enr.estado_inscripcion === "Cancelada") return false;
      } else if (filter !== "ALL") {
        if (enr.rol_evento !== filter) return false;
      }
      if (!q) return true;
      const name = (enr.persona?.nombre_completo ?? "").toLowerCase();
      const dni = (enr.persona?.dni ?? "").toLowerCase();
      return name.includes(q) || dni.includes(q);
    });
  }, [debouncedSearch, enrollments, filter]);

  const totalAbsent = enrollments.filter(
    (e) => e.estado_inscripcion === "Cancelada"
  ).length;
  const totalActive = enrollments.length - totalAbsent;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            <Users className="h-5 w-5 text-pine-600 dark:text-pine-400" />
            Campamentistas
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Padrón completo del campamento: editá datos, marcá "No asiste" o
            gestioná bajas
          </p>
        </div>

        {(canEdit || canManageSami) && (
          <div className="flex flex-wrap items-center gap-2">
            {canManageSami && (
              <>
                <button
                  type="button"
                  disabled={!activeEventId}
                  onClick={() => setSamiModalOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  <Download className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                  Importar desde SAMI
                </button>
                <button
                  type="button"
                  disabled={!activeEventId}
                  onClick={() => setSendSamiModalOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  <Send className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" />
                  Sincronizar con SAMI
                </button>
              </>
            )}
            {canEdit && (
              <button
                type="button"
                disabled={!activeEventId}
                onClick={() => setQuickEnrollOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                Inscribir Persona
              </button>
            )}
          </div>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <p className="text-[11px] font-semibold text-stone-500">
            Total Registrados
          </p>
          <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
            {enrollments.length}
          </p>
        </Card>
        <Card className="border-emerald-200/80 dark:border-emerald-900/60">
          <p className="text-[11px] font-semibold text-stone-500">Asisten</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {totalActive}
          </p>
        </Card>
        <Card className="border-red-200/80 dark:border-red-900/60">
          <p className="text-[11px] font-semibold text-stone-500">No asisten</p>
          <p className="mt-1 text-xl font-extrabold text-red-600 dark:text-red-400">
            {totalAbsent}
          </p>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <Card className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <SearchInput
          value={search}
          onChange={setSearch}
          onDebouncedChange={setDebouncedSearch}
          placeholder="Buscar persona por nombre o DNI..."
          className="lg:max-w-xs"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: "Todos" },
            { id: "ACTIVOS", label: "Asisten" },
            { id: "Acampante", label: "Acampantes" },
            { id: "Profe", label: "Profes" },
            { id: "Cocina", label: "Cocina" },
            { id: "NO_ASISTE", label: `No asiste (${totalAbsent})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-bold transition",
                filter === opt.id
                  ? opt.id === "NO_ASISTE"
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-pine-600 bg-pine-600 text-white"
                  : "border-stone-200 bg-surface-subtle text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Roster Cards */}
      <div className="space-y-2.5">
        {isLoading ? (
          <Card className="py-10 text-center text-xs text-stone-400">
            Cargando campamentistas...
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="py-10 text-center text-sm text-stone-500">
            No se encontraron personas para los filtros seleccionados.
          </Card>
        ) : (
          filtered.map((enr) => {
            const isAbsent = enr.estado_inscripcion === "Cancelada";
            const age = calcAge(enr.persona?.fecha_nacimiento);
            return (
              <Card
                key={enr.id}
                className={cn(
                  "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
                  isAbsent && "opacity-75 border-red-200/80 dark:border-red-900/60"
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        "truncate text-sm font-bold text-stone-900 dark:text-stone-100",
                        isAbsent && "line-through text-stone-500"
                      )}
                    >
                      {enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`}
                    </p>
                    <StatusBadge label={enr.rol_evento} variant="neutral" />
                    {enr.persona?.sexo && (
                      <StatusBadge
                        label={enr.persona.sexo}
                        variant={enr.persona.sexo === "F" ? "terracotta" : "pine"}
                      />
                    )}
                    {isAbsent ? (
                      <StatusBadge label="No asiste" variant="danger" />
                    ) : (
                      <PaymentStatusBadge status={enr.estado_pago} />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    DNI {formatDNI(enr.persona?.dni ?? "")}
                    {age !== null ? ` · ${age} años` : ""}
                    {enr.persona?.fecha_nacimiento
                      ? ` (${formatDateAR(enr.persona.fecha_nacimiento)})`
                      : ""}
                    {enr.persona?.tutor_telefono
                      ? ` · Tel: ${enr.persona.tutor_telefono}`
                      : ""}
                  </p>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSheet(enr)}
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-bold text-stone-700 transition hover:border-pine-500 hover:text-stone-900 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleAttendance(enr)}
                      className={cn(
                        "inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition",
                        isAbsent
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                          : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                      )}
                    >
                      {isAbsent ? (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          Reactivar
                        </>
                      ) : (
                        <>
                          <UserX className="h-3.5 w-3.5" />
                          No asiste
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(enr)}
                      title="Eliminar del campamento"
                      aria-label="Eliminar del campamento"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 text-stone-400 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-stone-700 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>

      {/* Edit Camper Sheet */}
      <BottomSheet
        open={editing !== null}
        onClose={() => !saving && setEditing(null)}
        title="Editar Campamentista"
        subtitle="Modificá datos personales, contacto de emergencia, rol o asistencia"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Apellido y Nombre *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={editNombre}
              onChange={(e) => setEditNombre(e.target.value)}
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                DNI *
              </label>
              <input
                type="text"
                required
                minLength={6}
                value={editDni}
                onChange={(e) => setEditDni(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Fecha de Nacimiento *
              </label>
              <input
                type="date"
                required
                value={editFechaNac}
                onChange={(e) => setEditFechaNac(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Sexo
              </label>
              <select
                value={editSexo}
                onChange={(e) => setEditSexo(e.target.value as Sexo)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              >
                <option value="F">Femenino (F)</option>
                <option value="M">Masculino (M)</option>
                <option value="O">Otro (O)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Rol en el Evento
              </label>
              <select
                value={editRol}
                onChange={(e) => setEditRol(e.target.value as RolEvento)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Domicilio
            </label>
            <input
              type="text"
              value={editDireccion}
              onChange={(e) => setEditDireccion(e.target.value)}
              placeholder="Dirección y localidad"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Padre / Madre / Tutor
              </label>
              <input
                type="text"
                value={editTutorNombre}
                onChange={(e) => setEditTutorNombre(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Teléfono de Emergencia
              </label>
              <input
                type="tel"
                value={editTutorTel}
                onChange={(e) => setEditTutorTel(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 rounded-xl border border-stone-200 bg-surface-subtle px-3.5 py-2.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={editIda}
                onChange={(e) => setEditIda(e.target.checked)}
                className="h-4 w-4 accent-pine-600"
              />
              Colectivo IDA
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={editVuelta}
                onChange={(e) => setEditVuelta(e.target.checked)}
                className="h-4 w-4 accent-pine-600"
              />
              Colectivo VUELTA
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-400">
              <input
                type="checkbox"
                checked={editNoAsiste}
                onChange={(e) => setEditNoAsiste(e.target.checked)}
                className="h-4 w-4 accent-red-600"
              />
              Marcar como "No asiste"
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="h-11 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-11 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
            >
              {saving ? "Guardando..." : "Guardar Cambios"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Delete Confirmation Modal */}
      <BottomSheet
        open={deleteTarget !== null}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Eliminar del Campamento"
        subtitle="Esta acción quitará la inscripción y sus movimientos de este evento"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-stone-700 dark:text-stone-300">
              ¿Seguro que querés eliminar a{" "}
              <strong>{deleteTarget.persona?.nombre_completo}</strong> (DNI{" "}
              {deleteTarget.persona?.dni}) de este campamento?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? "Eliminando..." : "Eliminar"}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <ImportarDesdeSamiModal
        open={samiModalOpen}
        onClose={() => setSamiModalOpen(false)}
        eventId={activeEventId}
      />

      <EnviarASamiModal
        open={sendSamiModalOpen}
        onClose={() => setSendSamiModalOpen(false)}
        eventId={activeEventId}
      />
    </div>
  );
}
