import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import {
  ActiveFilterChips,
  FilterBottomSheet,
  FilterTriggerButton,
  type ActiveFilterChip,
} from "@/components/mobile/FilterBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { ResponsiveDataList } from "@/components/mobile/ResponsiveDataList";
import { CamperProfilePage } from "@/pages/CamperProfilePage";
import { EnviarASamiModal } from "@/components/modals/EnviarASamiModal";
import { ImportarDesdeSamiModal } from "@/components/modals/ImportarDesdeSamiModal";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { PageListSkeleton } from "@/components/ui/Skeleton";
import {
  PaymentStatusBadge,
  PaymentStatusDot,
  StatusBadge,
  StatusDot,
} from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useEventEnrollmentsQuery,
  usePendingBalancesQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
} from "@/lib/db";
import { formatARS, formatDateAR, formatDNI } from "@/lib/format";
import {
  canAccessFinance,
  canManageSubgroups,
  canManageUsers,
  canViewStatements,
  cn,
} from "@/lib/utils";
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

type ViewMode = "compact" | "cards";
type AttendanceFilter = "ALL" | "ASISTEN" | "NO_ASISTEN";
type PaymentFilter = "ALL" | "PAGO" | "PARCIAL" | "PENDIENTE";
type DocMedicalFilter = "ALL" | "CON_DNI" | "SIN_DNI" | "MEDICA_PENDIENTE";
type EditTab = "personales" | "pagos" | "logistica";

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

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

function hasRealDni(dni?: string | null): boolean {
  if (!dni) return false;
  const trimmed = dni.trim();
  if (!trimmed || trimmed.startsWith("SAMI-")) return false;
  return /^\d+$/.test(trimmed.replace(/\./g, ""));
}

export function CampersPage() {
  const effectiveRoles = useEffectiveRoles();
  const canEdit = canManageSubgroups(effectiveRoles);
  const canManageSami = canManageUsers(effectiveRoles);
  const {
    activeEventId,
    activeCamperId,
    setActiveCamperId,
    isOnline,
    setQuickEnrollOpen,
    openQuickPayment,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const { data: enrollments = [], isLoading } =
    useEventEnrollmentsQuery(activeEventId);
  const canViewDebt =
    canAccessFinance(effectiveRoles) || canViewStatements(effectiveRoles);
  const { data: pendingBalances } = usePendingBalancesQuery(
    activeEventId,
    canViewDebt
  );
  const pendingDebtByInscriptionId = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of pendingBalances?.items ?? []) {
      map.set(item.inscripcion_id, String(item.saldo_faltante));
    }
    return map;
  }, [pendingBalances?.items]);

  // Search & filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [attendanceFilter, setAttendanceFilter] =
    useState<AttendanceFilter>("ALL");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("ALL");
  const [sexoFilter, setSexoFilter] = useState<"" | "M" | "F">("");
  const [edadMin, setEdadMin] = useState("");
  const [edadMax, setEdadMax] = useState("");
  const [docMedicalFilter, setDocMedicalFilter] =
    useState<DocMedicalFilter>("ALL");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // View & pagination
  const [viewMode, setViewMode] = useState<ViewMode>("compact");
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Edit BottomSheet state
  const [editing, setEditing] = useState<EnrollmentDTO | null>(null);
  const [editTab, setEditTab] = useState<EditTab>("personales");
  const [editApellido, setEditApellido] = useState("");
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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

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
    setEditTab("personales");
    const rawFull = enr.persona?.nombre_completo ?? "";
    const existingAp = enr.persona?.apellido ?? "";
    const existingNom = enr.persona?.nombre ?? "";
    if (existingAp || existingNom) {
      setEditApellido(existingAp);
      setEditNombre(existingNom);
    } else if (rawFull.includes(",")) {
      const [ap, ...rest] = rawFull.split(",");
      setEditApellido(ap.trim());
      setEditNombre(rest.join(" ").trim());
    } else {
      const tokens = rawFull.trim().split(/\s+/).filter(Boolean);
      setEditApellido(tokens[0] ?? "");
      setEditNombre(tokens.slice(1).join(" "));
    }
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
    const combinedFullName =
      `${editApellido.trim()} ${editNombre.trim()}`.trim();
    const updateData = {
      apellido: editApellido.trim(),
      nombre: editNombre.trim(),
      nombre_completo: combinedFullName,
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
        label: `Edición: ${updateData.nombre_completo}`,
        queued_at: new Date().toISOString(),
      });
      const key = cacheKeys.enrollments(activeEventId);
      const snap = await offlineDb.enrollments.get(key);
      if (snap) {
        const nextList = snap.data.map((item) =>
          item.id === editing.id
            ? {
                ...item,
                rol_evento: updateData.rol_evento,
                va_colectivo_ida: updateData.va_colectivo_ida,
                va_colectivo_vuelta: updateData.va_colectivo_vuelta,
                estado_inscripcion: updateData.estado_inscripcion,
                persona: item.persona
                  ? {
                      ...item.persona,
                      apellido: updateData.apellido,
                      nombre: updateData.nombre,
                      nombre_completo: updateData.nombre_completo,
                      dni: updateData.dni,
                      fecha_nacimiento:
                        updateData.fecha_nacimiento ??
                        item.persona.fecha_nacimiento,
                      sexo: updateData.sexo,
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

      const transportKey = cacheKeys.transport(activeEventId);
      const transportSnap = await offlineDb.transportRosters.get(transportKey);
      if (transportSnap) {
        const nextParticipants = transportSnap.data.participantes.map((item) =>
          item.inscripcion_id === editing.id
            ? {
                ...item,
                nombre_completo: updateData.nombre_completo,
                dni: updateData.dni,
                rol_evento: updateData.rol_evento,
                viaja_ida: updateData.va_colectivo_ida,
                viaja_vuelta: updateData.va_colectivo_vuelta,
                tutor_nombre: updateData.tutor_nombre,
                tutor_telefono: updateData.tutor_telefono,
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
        message: `Datos de ${combinedFullName} actualizados.`,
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
        message: nextAsiste
          ? `${enr.persona?.nombre_completo} reactivado sin conexión.`
          : `${enr.persona?.nombre_completo} marcado como "No asiste" sin conexión.`,
        tone: "warning",
      });
    };

    try {
      if (!isOnline) {
        await queueOfflineAttendance();
        return;
      }
      const queryKey = ["enrollments", activeEventId];
      const prevEnrollments = queryClient.getQueryData<EnrollmentDTO[]>(queryKey);
      queryClient.setQueryData<EnrollmentDTO[]>(queryKey, (old) =>
        (old ?? []).map((item) =>
          item.id === enr.id
            ? {
                ...item,
                estado_inscripcion: nextAsiste
                  ? ("Pendiente" as const)
                  : ("Cancelada" as const),
              }
            : item
        )
      );
      try {
        await saacApi.toggleEnrollmentAttendance(enr.id, nextAsiste);
        await invalidateAll();
        showSnackbar({
          message: nextAsiste
            ? `${enr.persona?.nombre_completo} reactivado como asistente.`
            : `${enr.persona?.nombre_completo} marcado como "No asiste".`,
          tone: "info",
        });
      } catch (onlineErr) {
        if (prevEnrollments !== undefined && !isLikelyNetworkError(onlineErr)) {
          queryClient.setQueryData(queryKey, prevEnrollments);
        }
        throw onlineErr;
      }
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

  const hasActiveFilters = Boolean(
    search.trim() ||
      roleFilter !== "ALL" ||
      attendanceFilter !== "ALL" ||
      paymentFilter !== "ALL" ||
      sexoFilter !== "" ||
      edadMin.trim() ||
      edadMax.trim() ||
      docMedicalFilter !== "ALL"
  );

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setRoleFilter("ALL");
    setAttendanceFilter("ALL");
    setPaymentFilter("ALL");
    setSexoFilter("");
    setEdadMin("");
    setEdadMax("");
    setDocMedicalFilter("ALL");
    setCurrentPage(1);
  };

  const filtered = useMemo(() => {
    const q = normalizeText(debouncedSearch);
    const qDigits = debouncedSearch.replace(/\D/g, "");
    const minAge = edadMin.trim() !== "" ? Number(edadMin) : null;
    const maxAge = edadMax.trim() !== "" ? Number(edadMax) : null;

    return enrollments.filter((enr) => {
      if (roleFilter !== "ALL" && enr.rol_evento !== roleFilter) return false;

      const isAbsent = enr.estado_inscripcion === "Cancelada";
      if (attendanceFilter === "ASISTEN" && isAbsent) return false;
      if (attendanceFilter === "NO_ASISTEN" && !isAbsent) return false;

      if (paymentFilter !== "ALL") {
        const st = enr.estado_pago;
        const isPaid =
          st === "COMPLETAMENTE_PAGO" || st === "Pagado" || st === "Becado";
        const isPartial = st === "PARCIALMENTE_PAGO" || st === "Parcial";
        if (paymentFilter === "PAGO" && !isPaid) return false;
        if (paymentFilter === "PARCIAL" && !isPartial) return false;
        if (paymentFilter === "PENDIENTE" && (isPaid || isPartial)) return false;
      }

      if (sexoFilter && enr.persona?.sexo !== sexoFilter) return false;

      if (minAge !== null || maxAge !== null) {
        const age = calcAge(enr.persona?.fecha_nacimiento);
        if (age === null) return false;
        if (minAge !== null && !Number.isNaN(minAge) && age < minAge) {
          return false;
        }
        if (maxAge !== null && !Number.isNaN(maxAge) && age > maxAge) {
          return false;
        }
      }

      if (docMedicalFilter === "CON_DNI" && !hasRealDni(enr.persona?.dni)) {
        return false;
      }
      if (docMedicalFilter === "SIN_DNI" && hasRealDni(enr.persona?.dni)) {
        return false;
      }
      if (
        docMedicalFilter === "MEDICA_PENDIENTE" &&
        Boolean(enr.obra_social || enr.grupo_sanguineo)
      ) {
        return false;
      }

      if (!q) return true;
      const nameNorm = normalizeText(enr.persona?.nombre_completo ?? "");
      const dniNorm = (enr.persona?.dni ?? "").toLowerCase();
      const telNorm = (enr.persona?.tutor_telefono ?? "").replace(/\D/g, "");
      return (
        nameNorm.includes(q) ||
        dniNorm.includes(q) ||
        (qDigits.length >= 3 &&
          (dniNorm.includes(qDigits) || telNorm.includes(qDigits)))
      );
    });
  }, [
    debouncedSearch,
    enrollments,
    roleFilter,
    attendanceFilter,
    paymentFilter,
    sexoFilter,
    edadMin,
    edadMax,
    docMedicalFilter,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    debouncedSearch,
    roleFilter,
    attendanceFilter,
    paymentFilter,
    sexoFilter,
    edadMin,
    edadMax,
    docMedicalFilter,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedItems = filtered.slice(startIdx, startIdx + pageSize);

  const totalAbsent = enrollments.filter(
    (e) => e.estado_inscripcion === "Cancelada"
  ).length;
  const totalActive = enrollments.length - totalAbsent;

  const activeFilterChips: ActiveFilterChip[] = [
    ...(roleFilter !== "ALL"
      ? [
          {
            id: "role",
            label: `Rol: ${roleFilter}`,
            onRemove: () => setRoleFilter("ALL"),
          },
        ]
      : []),
    ...(attendanceFilter !== "ALL"
      ? [
          {
            id: "att",
            label: attendanceFilter === "ASISTEN" ? "Asisten" : "No asisten",
            onRemove: () => setAttendanceFilter("ALL"),
          },
        ]
      : []),
    ...(paymentFilter !== "ALL"
      ? [
          {
            id: "pay",
            label:
              paymentFilter === "PAGO"
                ? "Pago: Completo"
                : paymentFilter === "PARCIAL"
                ? "Pago: Parcial"
                : "Pago: Pendiente",
            onRemove: () => setPaymentFilter("ALL"),
          },
        ]
      : []),
    ...(sexoFilter
      ? [
          {
            id: "sex",
            label: `Sexo: ${sexoFilter}`,
            onRemove: () => setSexoFilter(""),
          },
        ]
      : []),
    ...(edadMin.trim()
      ? [
          {
            id: "emin",
            label: `Edad ≥ ${edadMin}`,
            onRemove: () => setEdadMin(""),
          },
        ]
      : []),
    ...(edadMax.trim()
      ? [
          {
            id: "emax",
            label: `Edad ≤ ${edadMax}`,
            onRemove: () => setEdadMax(""),
          },
        ]
      : []),
    ...(docMedicalFilter !== "ALL"
      ? [
          {
            id: "doc",
            label:
              docMedicalFilter === "CON_DNI"
                ? "Con DNI"
                : docMedicalFilter === "SIN_DNI"
                ? "Sin DNI"
                : "Médica pendiente",
            onRemove: () => setDocMedicalFilter("ALL"),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4 md:space-y-5">
      {activeCamperId !== null && activeEventId !== null ? (
        <CamperProfilePage
          eventId={activeEventId}
          enrollmentId={activeCamperId}
          enrollment={enrollments.find((e) => e.id === activeCamperId) ?? null}
          isLoading={isLoading}
          onBack={() => setActiveCamperId(null)}
          onEditCamper={canEdit ? openEditSheet : undefined}
        />
      ) : (
        <>
      <MobilePageHeader
        title="Campamentistas"
        count={enrollments.length}
        primaryAction={
          canEdit
            ? {
                label: "Inscribir",
                icon: UserPlus,
                disabled: !activeEventId,
                onClick: () => setQuickEnrollOpen(true),
              }
            : undefined
        }
        overflowTitle="Integración SAMI"
        overflowActions={
          canManageSami
            ? [
                {
                  id: "sami-import",
                  label: "Importar desde SAMI",
                  description: "Traer participantes registrados en la iglesia",
                  icon: Download,
                  tone: "pine",
                  disabled: !activeEventId,
                  onClick: () => setSamiModalOpen(true),
                },
                {
                  id: "sami-sync",
                  label: "Sincronizar con SAMI",
                  description: "Vincular DNIs o crear visitantes nuevos",
                  icon: RefreshCw,
                  tone: "default",
                  disabled: !activeEventId,
                  onClick: () => setSendSamiModalOpen(true),
                },
              ]
            : []
        }
      />

      <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            <Users className="h-5 w-5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
            Campamentistas
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Padrón operativo del campamento con búsqueda inteligente, filtros y
            paginación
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
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-surface-subtle disabled:opacity-50 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200 dark:hover:bg-surface-darkSubtle"
                >
                  <Download className="h-4 w-4 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
                  Importar desde SAMI
                </button>
                <button
                  type="button"
                  disabled={!activeEventId}
                  onClick={() => setSendSamiModalOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-surface-subtle disabled:opacity-50 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200 dark:hover:bg-surface-darkSubtle"
                >
                  <Send className="h-3.5 w-3.5 text-pine-600 dark:text-pine-400" strokeWidth={1.75} />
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
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                Inscribir Persona
              </button>
            )}
          </div>
        )}
      </div>

      {/* Desktop KPI Row (hidden on mobile so first camper row is above the fold) */}
      <div className="hidden grid-cols-2 gap-3 sm:grid-cols-4 md:grid">
        <Card>
          <p className="text-[11px] font-semibold text-stone-500">
            Total Registrados
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-stone-900 dark:text-stone-100">
            {enrollments.length}
          </p>
        </Card>
        <Card className="border-emerald-200/80 dark:border-emerald-900/60">
          <p className="text-[11px] font-semibold text-stone-500">Asisten</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
            {totalActive}
          </p>
        </Card>
        <Card className="border-red-200/80 dark:border-red-900/60">
          <p className="text-[11px] font-semibold text-stone-500">No asisten</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-red-600 dark:text-red-400">
            {totalAbsent}
          </p>
        </Card>
        <Card className="border-pine-200/80 dark:border-pine-900/60">
          <p className="text-[11px] font-semibold text-stone-500">
            Filtro actual
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-pine-700 dark:text-pine-500">
            {filtered.length}
          </p>
        </Card>
      </div>

      {/* Mobile 1-row Search + FilterBottomSheet Trigger */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nombre o DNI..."
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-[15px] text-[var(--text)] outline-none focus:border-pine-500"
            />
          </div>
          <FilterTriggerButton
            activeCount={activeFilterChips.length}
            onClick={() => setMobileFiltersOpen(true)}
          />
        </div>

        <ActiveFilterChips
          chips={activeFilterChips}
          onClearAll={clearFilters}
        />

        <FilterBottomSheet
          open={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          title="Filtrar campamentistas"
          resultCount={filtered.length}
          onClear={clearFilters}
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Rol
            </label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos</option>
              <option value="Acampante">Acampantes</option>
              <option value="Profe">Profes</option>
              <option value="Cocina">Cocina</option>
              {ROLE_OPTIONS.filter(
                (r) => r !== "Acampante" && r !== "Profe" && r !== "Cocina"
              ).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Asistencia
            </label>
            <select
              value={attendanceFilter}
              onChange={(e) =>
                setAttendanceFilter(e.target.value as AttendanceFilter)
              }
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todas</option>
              <option value="ASISTEN">Asisten</option>
              <option value="NO_ASISTEN">No asisten</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Estado de pago
            </label>
            <select
              value={paymentFilter}
              onChange={(e) =>
                setPaymentFilter(e.target.value as PaymentFilter)
              }
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos</option>
              <option value="PAGO">Completamente Pago</option>
              <option value="PARCIAL">Parcialmente Pago</option>
              <option value="PENDIENTE">Pendiente / Sin pagos</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Sexo
            </label>
            <select
              value={sexoFilter}
              onChange={(e) => setSexoFilter(e.target.value as "" | "M" | "F")}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="">Todos</option>
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Edad mín.
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={edadMin}
                onChange={(e) => setEdadMin(e.target.value)}
                placeholder="Ej. 12"
                className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] tabular-nums text-[var(--text)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Edad máx.
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={edadMax}
                onChange={(e) => setEdadMax(e.target.value)}
                placeholder="Ej. 17"
                className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] tabular-nums text-[var(--text)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              DNI / Ficha médica
            </label>
            <select
              value={docMedicalFilter}
              onChange={(e) =>
                setDocMedicalFilter(e.target.value as DocMedicalFilter)
              }
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos</option>
              <option value="CON_DNI">Con DNI</option>
              <option value="SIN_DNI">Sin DNI</option>
              <option value="MEDICA_PENDIENTE">Ficha médica pendiente</option>
            </select>
          </div>
        </FilterBottomSheet>
      </div>

      {/* Desktop Search, Combinable Filters & View Switcher */}
      <Card className="hidden space-y-3 p-4 md:block">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, DNI o teléfono (sin tildes)..."
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-9 pr-3 text-xs text-stone-900 outline-none transition focus:border-pine-500 focus:bg-surface-light dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition",
                filtersOpen
                  ? "border-pine-500 bg-pine-50 text-pine-800 dark:border-pine-700 dark:bg-pine-950/40 dark:text-stone-100"
                  : "border-stone-200 bg-surface-light text-stone-700 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200"
              )}
            >
              <Filter className="h-3.5 w-3.5" />
              Filtros
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-600 transition hover:bg-surface-subtle dark:border-stone-700 dark:text-stone-300 dark:hover:bg-surface-darkSubtle"
              >
                <X className="h-3.5 w-3.5" />
                Limpiar filtros
              </button>
            )}

            <div className="flex items-center rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-700 dark:bg-surface-darkSubtle">
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                title="Vista lista compacta"
                aria-label="Vista lista compacta"
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition",
                  viewMode === "compact"
                    ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
                )}
              >
                <List className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Lista</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                title="Vista tarjetas"
                aria-label="Vista tarjetas"
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition",
                  viewMode === "cards"
                    ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Tarjetas</span>
              </button>
            </div>
          </div>
        </div>

        {filtersOpen && (
          <div className="grid grid-cols-2 gap-2 border-t border-stone-200/70 pt-3 dark:border-stone-800 sm:grid-cols-3 lg:grid-cols-7">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filtrar por rol"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            >
              <option value="ALL">Rol: Todos</option>
              <option value="Acampante">Acampantes</option>
              <option value="Profe">Profes</option>
              <option value="Cocina">Cocina</option>
              {ROLE_OPTIONS.filter(
                (r) => r !== "Acampante" && r !== "Profe" && r !== "Cocina"
              ).map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={attendanceFilter}
              onChange={(e) =>
                setAttendanceFilter(e.target.value as AttendanceFilter)
              }
              aria-label="Filtrar por asistencia"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            >
              <option value="ALL">Asistencia: Todas</option>
              <option value="ASISTEN">Asisten</option>
              <option value="NO_ASISTEN">No asisten</option>
            </select>

            <select
              value={paymentFilter}
              onChange={(e) =>
                setPaymentFilter(e.target.value as PaymentFilter)
              }
              aria-label="Filtrar por estado de pago"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            >
              <option value="ALL">Pago: Todos</option>
              <option value="PAGO">Completamente Pago</option>
              <option value="PARCIAL">Parcialmente Pago</option>
              <option value="PENDIENTE">Pendiente / Sin pagos</option>
            </select>

            <select
              value={sexoFilter}
              onChange={(e) => setSexoFilter(e.target.value as "" | "M" | "F")}
              aria-label="Filtrar por sexo"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            >
              <option value="">Sexo: Todos</option>
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
            </select>

            <input
              type="number"
              min={0}
              max={120}
              value={edadMin}
              onChange={(e) => setEdadMin(e.target.value)}
              placeholder="Edad mín."
              aria-label="Edad mínima"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-900 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />

            <input
              type="number"
              min={0}
              max={120}
              value={edadMax}
              onChange={(e) => setEdadMax(e.target.value)}
              placeholder="Edad máx."
              aria-label="Edad máxima"
              className="h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-900 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />

            <select
              value={docMedicalFilter}
              onChange={(e) =>
                setDocMedicalFilter(e.target.value as DocMedicalFilter)
              }
              aria-label="Filtrar por DNI o ficha médica"
              className="col-span-2 h-9 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-xs text-stone-800 outline-none focus:border-pine-500 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100 sm:col-span-1"
            >
              <option value="ALL">DNI / Médica: Todos</option>
              <option value="CON_DNI">Con DNI</option>
              <option value="SIN_DNI">Sin DNI</option>
              <option value="MEDICA_PENDIENTE">Ficha médica pendiente</option>
            </select>
          </div>
        )}
      </Card>

      {/* Roster Content */}
      {isLoading ? (
        <PageListSkeleton rows={8} withStats={false} />
      ) : (
        <ResponsiveDataList
          items={paginatedItems}
          keyExtractor={(enr) => enr.id}
          emptyState={
            <Card className="py-10 text-center text-sm text-[var(--text-muted)]">
              <p>No se encontraron personas para los filtros seleccionados.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-2 text-xs font-bold text-pine-600 hover:underline dark:text-pine-400"
                >
                  Limpiar filtros
                </button>
              )}
            </Card>
          }
          renderMobileRow={(enr) => {
            const isAbsent = enr.estado_inscripcion === "Cancelada";
            const age = calcAge(enr.persona?.fecha_nacimiento);
            const dniLabel = hasRealDni(enr.persona?.dni)
              ? `DNI ${formatDNI(enr.persona?.dni ?? "")}`
              : "Sin DNI";
            const parts = [
              dniLabel,
              age !== null ? `${age} años` : null,
              enr.rol_evento,
            ].filter(Boolean);
            return {
              title: enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`,
              titleStrike: isAbsent,
              muted: isAbsent,
              subtitle: parts.join(" · "),
              onClick: () => setActiveCamperId(enr.id),
              topRight: isAbsent ? (
                <StatusDot label="No asiste" tone="danger" />
              ) : (
                <PaymentStatusDot
                  status={enr.estado_pago}
                  debtAmount={
                    canViewDebt
                      ? pendingDebtByInscriptionId.get(enr.id)
                      : undefined
                  }
                />
              ),
            };
          }}
          renderDesktop={() =>
            viewMode === "compact" ? (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-400">
                <tr>
                  <th className="px-4 py-3">Participante</th>
                  <th className="px-3 py-3">DNI</th>
                  <th className="px-3 py-3">Edad / Sexo</th>
                  <th className="px-3 py-3">Rol</th>
                  <th className="px-3 py-3">Estado / Pago</th>
                  {canEdit && (
                    <th className="px-4 py-3 text-right">Acciones</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800/80">
                {paginatedItems.map((enr) => {
                  const isAbsent = enr.estado_inscripcion === "Cancelada";
                  const age = calcAge(enr.persona?.fecha_nacimiento);
                  return (
                    <tr
                      key={enr.id}
                      onClick={() => setActiveCamperId(enr.id)}
                      className={cn(
                        "cursor-pointer transition hover:bg-surface-subtle/60 dark:hover:bg-surface-darkSubtle/60",
                        isAbsent && "opacity-70"
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <p
                          className={cn(
                            "font-bold text-stone-900 dark:text-stone-100",
                            isAbsent && "line-through text-stone-500"
                          )}
                        >
                          {enr.persona?.nombre_completo ??
                            `Inscripción #${enr.id}`}
                        </p>
                        {enr.persona?.tutor_telefono && (
                          <p className="text-[11px] tabular-nums text-stone-500">
                            Tel: {enr.persona.tutor_telefono}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-stone-600 dark:text-stone-300">
                        {hasRealDni(enr.persona?.dni)
                          ? formatDNI(enr.persona?.dni ?? "")
                          : "Sin DNI"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-stone-600 dark:text-stone-300">
                        {age !== null ? `${age} años` : "—"}
                        {enr.persona?.sexo ? ` · ${enr.persona.sexo}` : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <StatusBadge label={enr.rol_evento} variant="neutral" />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {isAbsent ? (
                          <StatusBadge label="No asiste" variant="danger" />
                        ) : (
                          <PaymentStatusBadge status={enr.estado_pago} />
                        )}
                      </td>
                      {canEdit && (
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="whitespace-nowrap px-4 py-2.5 text-right"
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSheet(enr)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-surface-light px-2.5 text-[11px] font-bold text-stone-700 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-200"
                            >
                              <Pencil className="h-3 w-3" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleAttendance(enr)}
                              title={isAbsent ? "Reactivar" : "No asiste"}
                              className={cn(
                                "inline-flex h-8 w-8 items-center justify-center rounded-lg border transition",
                                isAbsent
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                              )}
                            >
                              {isAbsent ? (
                                <UserCheck className="h-3.5 w-3.5" />
                              ) : (
                                <UserX className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(enr)}
                              title="Eliminar del campamento"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-400 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-stone-700 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {paginatedItems.map((enr) => {
            const isAbsent = enr.estado_inscripcion === "Cancelada";
            const age = calcAge(enr.persona?.fecha_nacimiento);
            return (
              <Card
                key={enr.id}
                className={cn(
                  "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
                  isAbsent &&
                    "opacity-75 border-red-200/80 dark:border-red-900/60"
                )}
              >
                <div
                  className="min-w-0 cursor-pointer"
                  onClick={() => setActiveCamperId(enr.id)}
                >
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
                  <p className="mt-1 text-xs tabular-nums text-stone-500 dark:text-stone-400">
                    {hasRealDni(enr.persona?.dni)
                      ? `DNI ${formatDNI(enr.persona?.dni ?? "")}`
                      : "Sin DNI"}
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
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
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
          })}
        </div>
      )
          }
        />
      )}

      {/* Pagination Bar */}
      {filtered.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 md:px-4 md:py-3">
          <div className="flex items-center gap-3 text-xs tabular-nums text-[var(--text-muted)]">
            <span>
              <strong className="text-[var(--text)]">
                {startIdx + 1}–{Math.min(startIdx + pageSize, filtered.length)}
              </strong>{" "}
              de <strong className="text-[var(--text)]">{filtered.length}</strong>
            </span>
            <span className="hidden sm:inline-flex">
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Items por página"
                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--text)]"
              >
                {[10, 25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size} por página
                  </option>
                ))}
              </select>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Anterior
            </button>
            <span className="px-1.5 text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
            >
              Siguiente
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>
      )}
        </>
      )}

      {/* Tabbed Edit Camper Sheet */}
      <BottomSheet
        open={editing !== null}
        onClose={() => !saving && setEditing(null)}
        title="Editar Campamentista"
        subtitle={
          editing?.persona?.nombre_completo ??
          "Modificá datos personales, pagos o logística"
        }
        maxWidthClass="md:max-w-2xl"
      >
        <div className="mb-4 flex items-center gap-1 rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-800 dark:bg-surface-darkSubtle">
          {(
            [
              { id: "personales", label: "Datos Personales" },
              { id: "pagos", label: "Pagos / Cuenta" },
              { id: "logistica", label: "Logística / Médica" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setEditTab(t.id)}
              className={cn(
                "flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                editTab === t.id
                  ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                  : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          {editTab === "personales" && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Apellido *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={1}
                    value={editApellido}
                    onChange={(e) => setEditApellido(e.target.value)}
                    className="h-11 w-full min-w-0 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Nombre *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={1}
                    value={editNombre}
                    onChange={(e) => setEditNombre(e.target.value)}
                    className="h-11 w-full min-w-0 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                  />
                </div>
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
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                    Fecha de Nacimiento *
                  </label>
                  <input
                    type="date"
                    required
                    value={editFechaNac}
                    onChange={(e) => setEditFechaNac(e.target.value)}
                    className="ios-date-input h-11 rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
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
            </>
          )}

          {editTab === "pagos" && editing && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Rol en el Evento (define tarifa base/profe)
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

              <div className="rounded-xl border border-stone-200 bg-surface-subtle p-4 dark:border-stone-800 dark:bg-surface-darkSubtle">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Tarifa Asignada
                  </span>
                  <span className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                    {formatARS(editing.tarifa_asignada)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">
                    Estado de Pago
                  </span>
                  <PaymentStatusBadge status={editing.estado_pago} />
                </div>
                {editing.tarifa_override_motivo && (
                  <p className="mt-2 text-[11px] text-stone-500">
                    Motivo ajuste: {editing.tarifa_override_motivo}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const id = editing.id;
                  setEditing(null);
                  openQuickPayment(id);
                }}
                className="h-10 w-full rounded-xl border border-pine-600 text-xs font-bold text-pine-700 transition hover:bg-pine-50 dark:border-pine-500 dark:text-pine-500 dark:hover:bg-pine-950/40"
              >
                Registrar Pago / Ver Cuenta Corriente
              </button>
            </div>
          )}

          {editTab === "logistica" && editing && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-4 rounded-xl border border-stone-200 bg-surface-subtle px-3.5 py-3 dark:border-stone-800 dark:bg-surface-darkSubtle">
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

              <div className="space-y-2 rounded-xl border border-stone-200 bg-surface-subtle p-4 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle">
                <p className="font-bold text-stone-800 dark:text-stone-200">
                  Resumen de Ficha Médica
                </p>
                <p className="text-stone-600 dark:text-stone-400">
                  <strong>Obra Social:</strong>{" "}
                  {editing.obra_social || "Sin registrar"}
                </p>
                <p className="text-stone-600 dark:text-stone-400">
                  <strong>Grupo Sanguíneo:</strong>{" "}
                  {editing.grupo_sanguineo || "Sin registrar"}
                </p>
                <p className="text-stone-600 dark:text-stone-400">
                  <strong>Alergias / Condiciones:</strong>{" "}
                  {editing.alergias_condiciones || "Ninguna"}
                </p>
                <p className="text-stone-600 dark:text-stone-400">
                  <strong>Restricción Alimentaria:</strong>{" "}
                  {editing.restriccion_alimentaria || "Ninguna"}
                </p>
              </div>
            </div>
          )}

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
