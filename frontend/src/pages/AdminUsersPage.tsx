import { useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  ShieldCheck,
  Upload,
  UserPlus,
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
import type {
  ExcelImportReportDTO,
  RoleName,
  UserDTO,
} from "@/types/saac";

interface RoleCatalogItem {
  value: RoleName;
  title: string;
  badgeVariant: BadgeVariant;
  description: string;
}

const ROLE_CATALOG: RoleCatalogItem[] = [
  {
    value: "Admin",
    title: "Administrador General",
    badgeVariant: "pine",
    description:
      "Acceso total al sistema, auditorías, tarifas, importación Excel y gestión de usuarios.",
  },
  {
    value: "Tesorero",
    title: "Coordinador Financiero",
    badgeVariant: "warning",
    description:
      "Acceso exclusivo a finanzas, pagos, ventas comunitarias y fondo de ofrendas (sin datos clínicos).",
  },
  {
    value: "Profe",
    title: "Profesor / Staff Logístico",
    badgeVariant: "terracotta",
    description:
      "Acceso a fichas personales, armado de equipos, dormitorios, colectivo y planilla del seguro.",
  },
  {
    value: "EncargadoPieza",
    title: "Encargado de Pieza",
    badgeVariant: "neutral",
    description:
      "Gestión operativa de habitaciones segregadas por sexo y logística de traslado.",
  },
  {
    value: "Cocina",
    title: "Cocina",
    badgeVariant: "danger",
    description:
      "Acceso exclusivo a fichas médicas, alergias alimentarias y reporte de menús especiales (sin finanzas).",
  },
  {
    value: "Medico",
    title: "Médico",
    badgeVariant: "danger",
    description:
      "Consulta y edición de fichas médicas, grupo sanguíneo, alergias y condiciones de salud (sin finanzas).",
  },
];

function getRoleMeta(role: RoleName): RoleCatalogItem {
  return (
    ROLE_CATALOG.find((item) => item.value === role) ?? {
      value: role,
      title: role,
      badgeVariant: "neutral",
      description: "",
    }
  );
}

export function AdminUsersPage() {
  const { user: currentUser, roles: myRoles } = useAuthStore();
  const isAdmin = canManageUsers(myRoles);
  const { activeEventId, setActiveEventId } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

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

  // Reset Password Sheet
  const [resetTarget, setResetTarget] = useState<UserDTO | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  // Excel / CSV Import
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] =
    useState<ExcelImportReportDTO | null>(null);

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
        if (prev.length === 1) return prev; // Require at least 1 role
        return prev.filter((r) => r !== role);
      }
      return [...prev, role];
    });
  };

  const handleSaveUser = async (event: FormEvent) => {
    event.preventDefault();
    if (selectedRoles.length === 0) {
      showSnackbar({
        message: "Asigná al menos un rol RBAC al usuario.",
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

  const handleToggleActive = async (target: UserDTO) => {
    const nextActivo = !target.activo;
    try {
      await saacApi.updateUser(target.id, { activo: nextActivo });
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      showSnackbar({
        message: nextActivo
          ? `Acceso activado para ${target.nombre_completo}.`
          : `Acceso desactivado para ${target.nombre_completo}.`,
        tone: nextActivo ? "success" : "warning",
        onUndo: async () => {
          await saacApi.updateUser(target.id, { activo: target.activo });
          await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
        },
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo cambiar el estado del usuario.",
        tone: "error",
      });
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
            : "Error al resetear la contraseña.",
        tone: "error",
      });
    } finally {
      setResetting(false);
    }
  };

  const handleImportExcel = async () => {
    if (!selectedFile) return;
    setImporting(true);
    setImportReport(null);
    try {
      const report = await saacApi.importExcel(selectedFile, activeEventId);
      setImportReport(report);
      if (report.evento_id && report.evento_id !== activeEventId) {
        setActiveEventId(report.evento_id);
      }
      await queryClient.invalidateQueries();
      showSnackbar({
        message: `Importación completada: ${report.personas_creadas} creadas, ${report.personas_actualizadas} actualizadas y ${report.registros_financieros_cargados} movimientos.`,
        tone: "success",
      });
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error importando el archivo Excel/CSV.",
        tone: "error",
      });
    } finally {
      setImporting(false);
    }
  };

  if (!isAdmin) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
          Acceso restringido a Administrador General
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Solo el rol Admin puede administrar usuarios, roles RBAC e importar
          planillas masivas.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            Administración: Usuarios RBAC e Importador Excel
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Gestión de cuentas, matriz de permisos y carga masiva de planillas
            oficiales (.xlsx / .csv)
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
        >
          <UserPlus className="h-4 w-4" />
          Nuevo Usuario
        </button>
      </div>

      {/* Excel / CSV Mass Import Panel */}
      <Card className="border-pine-200 dark:border-pine-900/70">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine-50 text-pine-700 dark:bg-pine-900/50 dark:text-pine-200">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Importación Masiva desde Excel / CSV (Campa Ados 2026)
              </h3>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Deduplica por DNI, carga Planilla del Seguro, Finanzas (Entregó,
                Ventas, Ofrendas), Colectivo Ida/Vuelta, Equipos con Capitanes y
                Fichas Médicas en un solo paso.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xlsm,.csv"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="max-w-[230px] text-xs text-stone-600 file:mr-2 file:rounded-xl file:border-0 file:bg-surface-subtle file:px-3 file:py-2 file:text-xs file:font-bold file:text-stone-800 hover:file:bg-stone-200 dark:text-stone-300 dark:file:bg-surface-darkSubtle dark:file:text-stone-100"
            />
            <button
              type="button"
              disabled={!selectedFile || importing}
              onClick={handleImportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {importing ? "Importando..." : "Importar Planilla"}
            </button>
          </div>
        </div>

        {importReport && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/40">
            <div className="mb-2 flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              Importación finalizada para {importReport.evento_nombre}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Creadas
                </span>
                <p className="font-extrabold">{importReport.personas_creadas}</p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Actualizadas
                </span>
                <p className="font-extrabold">
                  {importReport.personas_actualizadas}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Inscripciones
                </span>
                <p className="font-extrabold">
                  {importReport.inscripciones_creadas +
                    importReport.inscripciones_actualizadas}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Mov. Financieros
                </span>
                <p className="font-extrabold">
                  {importReport.registros_financieros_cargados}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Equipos
                </span>
                <p className="font-extrabold">
                  {importReport.asignaciones_grupos_cargadas}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Colectivo
                </span>
                <p className="font-extrabold">
                  {importReport.registros_transporte_cargados}
                </p>
              </div>
              <div>
                <span className="text-[10px] uppercase text-stone-500">
                  Fichas Médicas
                </span>
                <p className="font-extrabold">
                  {importReport.fichas_medicas_actualizadas}
                </p>
              </div>
            </div>
            {importReport.errores.length > 0 && (
              <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                <strong>Observaciones ({importReport.errores.length}):</strong>{" "}
                {importReport.errores.slice(0, 4).join(" | ")}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Filters Bar */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            className="h-9 rounded-xl border border-stone-200 bg-surface-subtle px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
          >
            <option value="">Todos los estados</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
          </select>
        </div>
      </Card>

      {/* Interactive Users Table */}
      <Card padded={false} className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-surface-darkSubtle dark:text-stone-400">
              <tr>
                <th className="px-4 py-3">Usuario</th>
                <th className="px-4 py-3">Roles RBAC</th>
                <th className="px-4 py-3">Estado</th>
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
                users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-surface-subtle/50 dark:hover:bg-surface-darkSubtle/50"
                    >
                      <td className="px-4 py-3">
                        <p className="font-bold text-stone-900 dark:text-stone-100">
                          {u.nombre_completo}
                          {isSelf && (
                            <span className="ml-1.5 text-[10px] font-semibold text-pine-600">
                              (Vos)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {u.email} · @{u.username}
                        </p>
                      </td>
                      <td className="px-4 py-3">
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
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleToggleActive(u)}
                          className={cn(
                            "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-60",
                            u.activo
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "border-stone-300 bg-stone-100 text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400"
                          )}
                        >
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full",
                              u.activo ? "bg-emerald-500" : "bg-stone-400"
                            )}
                          />
                          {u.activo ? "Activo" : "Inactivo"}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:border-pine-500 dark:border-stone-700 dark:text-stone-200"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setNewPassword("");
                            }}
                            title="Blanquear contraseña"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 hover:border-amber-500 dark:border-stone-700 dark:text-amber-300"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Clave
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Create / Edit User BottomSheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editingUser ? "Editar Usuario y Roles" : "Crear Nuevo Usuario"}
        subtitle="Asigná uno o más perfiles operacionales con permisos segmentados (RBAC)"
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

          {/* Role Picker with Permission Matrix Descriptions */}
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
