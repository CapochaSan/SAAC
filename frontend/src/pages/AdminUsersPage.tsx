import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit3,
  KeyRound,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge, type BadgeVariant } from "@/components/ui/StatusBadge";
import { saacApi } from "@/lib/api";
import { canManageUsers, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { RoleName, UserDTO } from "@/types/saac";

interface RoleCatalogItem {
  value: RoleName;
  title: string;
  badgeVariant: BadgeVariant;
  description: string;
  permissions: string[];
}

const ROLE_CATALOG: RoleCatalogItem[] = [
  {
    value: "Admin",
    title: "Administrador General",
    badgeVariant: "pine",
    description:
      "Acceso total al sistema, auditorías, tarifas, importación, integración SAMI y gestión de usuarios.",
    permissions: [
      "Campamentos y configuración",
      "Campamentistas e importación",
      "Finanzas y egresos",
      "Salud, logística y usuarios",
    ],
  },
  {
    value: "Tesorero",
    title: "Tesorero / Finanzas",
    badgeVariant: "warning",
    description:
      "Acceso exclusivo a finanzas, pagos, ventas comunitarias y fondo de ofrendas (sin datos clínicos).",
    permissions: [
      "Cobros e ingresos",
      "Egresos y rendición",
      "Cuentas corrientes",
      "Reportes financieros",
    ],
  },
  {
    value: "Profe",
    title: "Líder / Profe",
    badgeVariant: "terracotta",
    description:
      "Acceso a fichas personales, armado de equipos, dormitorios, colectivo y planilla del seguro.",
    permissions: [
      "Campamentistas y asistencia",
      "Grupos y habitaciones",
      "Colectivo y seguro",
      "Fichas médicas y cuentas",
    ],
  },
  {
    value: "EncargadoPieza",
    title: "Encargado de Pieza",
    badgeVariant: "neutral",
    description:
      "Gestión operativa de habitaciones segregadas por sexo y logística de traslado.",
    permissions: [
      "Habitaciones y equipos",
      "Check-in de colectivo",
      "Planilla del seguro",
    ],
  },
  {
    value: "Cocina",
    title: "Cocina",
    badgeVariant: "danger",
    description:
      "Acceso exclusivo a fichas médicas, alergias alimentarias y reporte de menús especiales (sin finanzas).",
    permissions: [
      "Restricciones alimentarias",
      "Alergias y menús especiales",
      "Reporte consolidado de cocina",
    ],
  },
  {
    value: "Medico",
    title: "Médico",
    badgeVariant: "danger",
    description:
      "Consulta y edición de fichas médicas, grupo sanguíneo, alergias y condiciones de salud (sin finanzas).",
    permissions: [
      "Lectura y edición médica",
      "Grupo sanguíneo y obra social",
      "Alergias y observaciones",
    ],
  },
];

function getRoleMeta(role: RoleName): RoleCatalogItem {
  return (
    ROLE_CATALOG.find((item) => item.value === role) ?? {
      value: role,
      title: role,
      badgeVariant: "neutral",
      description: "",
      permissions: [],
    }
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "US";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

type AdminTab = "usuarios" | "accesos" | "roles";

export function AdminUsersPage() {
  const { user: currentUser, roles: myRoles } = useAuthStore();
  const isAdmin = canManageUsers(myRoles);
  const { activeEventId, setCollaboratorsOpen } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<AdminTab>("usuarios");

  // Filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");

  // Create / Edit User Sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserDTO | null>(null);
  const [nombreCompleto, setNombreCompleto] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<RoleName[]>(["Profe"]);
  const [savingUser, setSavingUser] = useState(false);

  // Confirm Deactivate / Activate Sheet
  const [toggleTarget, setToggleTarget] = useState<UserDTO | null>(null);
  const [toggling, setToggling] = useState(false);

  // Reset Password Sheet
  const [resetTarget, setResetTarget] = useState<UserDTO | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  const { data: usersData, isLoading } = useQuery({
    queryKey: ["admin-users", roleFilter, statusFilter, debouncedSearch],
    enabled: isAdmin,
    queryFn: () =>
      saacApi.listUsers({
        role: roleFilter || undefined,
        activo: statusFilter || undefined,
        search: debouncedSearch || undefined,
      }),
  });

  const users = useMemo(() => usersData?.items ?? [], [usersData]);
  const [openMenuUserId, setOpenMenuUserId] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    setPage(1);
  }, [roleFilter, statusFilter, debouncedSearch, pageSize]);

  const totalUsers = users.length;
  const totalPages = Math.max(1, Math.ceil(totalUsers / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalUsers === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(totalUsers, startIdx + pageSize);
  const paginatedUsers = useMemo(
    () => users.slice(startIdx, endIdx),
    [users, startIdx, endIdx]
  );

  const openCreateModal = () => {
    setEditingUser(null);
    setNombreCompleto("");
    setEmail("");
    setUsername("");
    setPassword("");
    setSelectedRoles(["Profe"]);
    setSheetOpen(true);
  };

  const openEditModal = (u: UserDTO) => {
    setEditingUser(u);
    setNombreCompleto(u.nombre_completo);
    setEmail(u.email);
    setUsername(u.username);
    setPassword("");
    setSelectedRoles(u.roles.map((r) => r.nombre));
    setSheetOpen(true);
  };

  const toggleRoleSelection = (role: RoleName) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        if (prev.length === 1) return prev;
        return prev.filter((r) => r !== role);
      }
      return [...prev, role];
    });
  };

  const handleSaveUser = async (event: FormEvent) => {
    event.preventDefault();
    if (selectedRoles.length === 0) {
      showSnackbar({
        message: "Asigná al menos un rol al usuario.",
        tone: "warning",
      });
      return;
    }

    setSavingUser(true);
    try {
      if (editingUser) {
        await saacApi.updateUser(editingUser.id, {
          nombre_completo: nombreCompleto.trim(),
          email: email.trim(),
          roles: selectedRoles,
        });
        showSnackbar({
          message: `Usuario "${nombreCompleto.trim()}" actualizado.`,
          tone: "success",
        });
      } else {
        await saacApi.createUser({
          nombre_completo: nombreCompleto.trim(),
          email: email.trim(),
          username: username.trim() || undefined,
          password,
          roles: selectedRoles,
          activo: true,
        });
        showSnackbar({
          message: `Usuario "${nombreCompleto.trim()}" creado correctamente.`,
          tone: "success",
        });
      }
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      setSheetOpen(false);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error guardando los datos del usuario.",
        tone: "error",
      });
    } finally {
      setSavingUser(false);
    }
  };

  const confirmToggleActive = async () => {
    if (!toggleTarget) return;
    const nextActivo = !toggleTarget.activo;
    setToggling(true);
    try {
      await saacApi.updateUser(toggleTarget.id, { activo: nextActivo });
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      showSnackbar({
        message: nextActivo
          ? `Acceso activado para ${toggleTarget.nombre_completo}.`
          : `Acceso desactivado para ${toggleTarget.nombre_completo}.`,
        tone: nextActivo ? "success" : "warning",
      });
      setToggleTarget(null);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo cambiar el estado del usuario.",
        tone: "error",
      });
    } finally {
      setToggling(false);
    }
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetTarget || newPassword.length < 8) return;
    setResetting(true);
    try {
      await saacApi.resetUserPassword(resetTarget.id, newPassword);
      showSnackbar({
        message: `Contraseña blanqueada para ${resetTarget.nombre_completo}.`,
        tone: "success",
      });
      setNewPassword("");
      setResetTarget(null);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo restablecer la contraseña.",
        tone: "error",
      });
    } finally {
      setResetting(false);
    }
  };

  if (!isAdmin) {
    return (
      <Card className="p-8 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-red-500" />
        <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
          Acceso restringido a Administrador General
        </h2>
        <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
          Esta sección es exclusiva para gestión de usuarios y permisos RBAC.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            <ShieldCheck className="h-5 w-5 text-pine-600 dark:text-pine-400" />
            Equipo, Usuarios y Roles
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Gestión de cuentas, accesos al campamento y matriz de permisos
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
        >
          <UserPlus className="h-4 w-4" />
          Nuevo Usuario
        </button>
      </div>

      {/* SAMI-style Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-stone-200 bg-surface-subtle p-1 dark:border-stone-800 dark:bg-surface-darkSubtle">
        {(
          [
            { id: "usuarios", label: "Usuarios Activos" },
            { id: "accesos", label: "Invitaciones / Accesos" },
            { id: "roles", label: "Roles y Permisos" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-xs font-bold transition sm:flex-none",
              activeTab === tab.id
                ? "bg-surface-light text-stone-900 shadow-sm dark:bg-surface-dark dark:text-stone-100"
                : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Usuarios Activos */}
      {activeTab === "usuarios" && (
        <div className="space-y-4">
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={search}
              onChange={setSearch}
              onDebouncedChange={setDebouncedSearch}
              placeholder="Buscar usuario por nombre, email o username..."
              className="sm:max-w-sm"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filtrar por rol"
                className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
              >
                <option value="">Todos los roles</option>
                {ROLE_CATALOG.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.title}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filtrar por estado"
                className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
              >
                <option value="">Todos los estados</option>
                <option value="true">Activos</option>
                <option value="false">Inactivos</option>
              </select>
            </div>
          </Card>

          <Card padded={false} className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-surface-darkSubtle dark:text-stone-400">
                  <tr>
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-3 py-3">Roles</th>
                    <th className="px-3 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-stone-400"
                      >
                        Cargando usuarios...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-stone-400"
                      >
                        No se encontraron usuarios con esos filtros.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.map((u) => {
                      const isSelf = currentUser?.id === u.id;
                      return (
                        <tr
                          key={u.id}
                          className="hover:bg-surface-subtle/50 dark:hover:bg-surface-darkSubtle/50"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {u.avatar_url ? (
                                <img
                                  src={u.avatar_url}
                                  alt={u.nombre_completo}
                                  className="h-9 w-9 shrink-0 rounded-full object-cover"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pine-600 text-xs font-bold text-white">
                                  {getInitials(u.nombre_completo)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-stone-900 dark:text-stone-100">
                                  {u.nombre_completo}
                                  {isSelf && (
                                    <span className="ml-1.5 text-[10px] font-semibold text-pine-600 dark:text-pine-400">
                                      (Vos)
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-stone-500">
                                  {u.email} · @{u.username}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              {u.roles.map((r) => {
                                const meta = getRoleMeta(r.nombre);
                                return (
                                  <StatusBadge
                                    key={r.id}
                                    label={meta.title}
                                    variant={meta.badgeVariant}
                                  />
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge
                              label={u.activo ? "Activo" : "Inactivo"}
                              variant={u.activo ? "pine" : "neutral"}
                            />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="relative inline-block text-left">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenMenuUserId((prev) =>
                                    prev === u.id ? null : u.id
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 transition hover:border-pine-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                              >
                                Gestionar
                                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                              </button>
                              {openMenuUserId === u.id && (
                                <div className="absolute right-0 z-30 mt-1 w-48 rounded-xl border border-stone-200 bg-white p-1 text-left shadow-lg dark:border-stone-700 dark:bg-stone-900">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuUserId(null);
                                      openEditModal(u);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800"
                                  >
                                    <Edit3 className="h-3.5 w-3.5 text-pine-600" />
                                    Editar / Cambiar Rol
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuUserId(null);
                                      setResetTarget(u);
                                      setNewPassword("");
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-amber-700 transition hover:bg-stone-100 dark:text-amber-300 dark:hover:bg-stone-800"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" />
                                    Resetear Clave
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSelf}
                                    onClick={() => {
                                      setOpenMenuUserId(null);
                                      setToggleTarget(u);
                                    }}
                                    className={cn(
                                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40",
                                      u.activo
                                        ? "text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40"
                                        : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                    )}
                                  >
                                    {u.activo ? (
                                      <>
                                        <UserX className="h-3.5 w-3.5" />
                                        Desactivar cuenta
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="h-3.5 w-3.5" />
                                        Activar cuenta
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {totalUsers > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 px-4 py-3 text-xs dark:border-stone-800">
                <div className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
                  <span>
                    Mostrando <strong>{startIdx + 1}</strong>–
                    <strong>{endIdx}</strong> de <strong>{totalUsers}</strong>{" "}
                    usuarios
                  </span>
                  <select
                    aria-label="Usuarios por página"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                  >
                    {[10, 15, 25, 50].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} / pág
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Anterior
                  </button>
                  <span className="tabular-nums text-stone-500">
                    Pág. {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                  >
                    Siguiente
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Tab 2: Invitaciones / Accesos */}
      {activeTab === "accesos" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="flex flex-col justify-between gap-4 p-5">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
                <UserPlus className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                Alta Rápida de Usuario
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Creá una cuenta con email, contraseña temporal y uno o más
                roles RBAC asignados inmediatamente.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-10 w-fit items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700"
            >
              <UserPlus className="h-4 w-4" />
              Crear Usuario con Roles
            </button>
          </Card>

          <Card className="flex flex-col justify-between gap-4 p-5">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-stone-100">
                <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
                Invitaciones por Campamento
              </h3>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Invitá colaboradores existentes o por correo específicamente
                para el campamento activo con un rol acotado.
              </p>
            </div>
            <button
              type="button"
              disabled={!activeEventId}
              onClick={() => setCollaboratorsOpen(true)}
              className="inline-flex h-10 w-fit items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-4 text-xs font-bold text-stone-800 transition hover:border-pine-500 disabled:opacity-50 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
            >
              <Users className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              {activeEventId
                ? "Gestionar Equipo del Campamento"
                : "Seleccioná un campamento primero"}
            </button>
          </Card>
        </div>
      )}

      {/* Tab 3: Roles y Permisos */}
      {activeTab === "roles" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ROLE_CATALOG.map((role) => (
            <Card key={role.value} className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge label={role.title} variant={role.badgeVariant} />
                <span className="text-[11px] font-semibold text-stone-400">
                  {role.value}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                {role.description}
              </p>
              <ul className="space-y-1.5 border-t border-stone-200/70 pt-3 dark:border-stone-800">
                {role.permissions.map((perm) => (
                  <li
                    key={perm}
                    className="flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0 text-pine-600 dark:text-pine-400" />
                    {perm}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit User BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingUser ? "Editar Usuario y Roles" : "Crear Nuevo Usuario"}
        subtitle="Asigná uno o más roles para definir a qué secciones accede este usuario"
        maxWidthClass="md:max-w-2xl"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Nombre Completo
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={nombreCompleto}
                onChange={(e) => setNombreCompleto(e.target.value)}
                placeholder="Ej. María Dolores Lefebvre"
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="usuario@saac.org"
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
              />
            </div>
          </div>

          {!editingUser && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Usuario (opcional)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Si se deja vacío se genera del email"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Contraseña Inicial (mín. 8 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
              <ShieldCheck className="h-4 w-4 text-pine-600" />
              Roles y Matriz de Permisos (Multi-rol)
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ROLE_CATALOG.map((roleItem) => {
                const checked = selectedRoles.includes(roleItem.value);
                return (
                  <button
                    key={roleItem.value}
                    type="button"
                    onClick={() => toggleRoleSelection(roleItem.value)}
                    className={cn(
                      "flex flex-col items-start rounded-xl border p-3 text-left transition",
                      checked
                        ? "border-pine-600 bg-pine-50/70 dark:border-pine-500 dark:bg-pine-900/35"
                        : "border-stone-200 bg-surface-subtle/50 hover:border-stone-300 dark:border-stone-800 dark:bg-surface-darkSubtle"
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <StatusBadge
                        label={roleItem.title}
                        variant={roleItem.badgeVariant}
                      />
                      <span
                        className={cn(
                          "h-4 w-4 rounded-full border",
                          checked
                            ? "border-pine-600 bg-pine-600"
                            : "border-stone-300 dark:border-stone-600"
                        )}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                      {roleItem.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingUser}
              className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-60"
            >
              {savingUser
                ? "Guardando..."
                : editingUser
                  ? "Guardar Cambios"
                  : "Crear Usuario"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Confirm Deactivate / Activate BottomSheet */}
      <BottomSheet
        open={toggleTarget !== null}
        onClose={() => !toggling && setToggleTarget(null)}
        title={
          toggleTarget?.activo
            ? "Desactivar Acceso de Usuario"
            : "Reactivar Acceso de Usuario"
        }
        subtitle={toggleTarget?.email}
      >
        {toggleTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {toggleTarget.activo
                  ? `¿Seguro que querés desactivar el acceso de ${toggleTarget.nombre_completo}? No podrá iniciar sesión hasta que lo reactives.`
                  : `¿Querés reactivar el acceso de ${toggleTarget.nombre_completo}?`}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setToggleTarget(null)}
                className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={toggling}
                onClick={() => void confirmToggleActive()}
                className={cn(
                  "h-10 rounded-xl px-4 text-xs font-bold text-white disabled:opacity-60",
                  toggleTarget.activo
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-pine-600 hover:bg-pine-700"
                )}
              >
                {toggling
                  ? "Actualizando..."
                  : toggleTarget.activo
                    ? "Confirmar Desactivación"
                    : "Confirmar Activación"}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Quick Password Reset BottomSheet */}
      <BottomSheet
        open={resetTarget !== null}
        onClose={() => setResetTarget(null)}
        title="Blanqueo de Contraseña"
        subtitle={
          resetTarget
            ? `Usuario: ${resetTarget.nombre_completo} (${resetTarget.email})`
            : ""
        }
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Nueva Contraseña (mín. 8 caracteres)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Ingresá la nueva contraseña temporal"
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={resetting}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {resetting ? "Actualizando..." : "Confirmar Blanqueo"}
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
