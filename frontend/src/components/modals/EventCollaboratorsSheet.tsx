import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  Crown,
  Mail,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { saacApi } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { RoleName } from "@/types/saac";

const EVENT_ROLE_OPTIONS: Array<{ value: RoleName; label: string }> = [
  { value: "Admin", label: "Administrador del Campamento" },
  { value: "Tesorero", label: "Coordinador Financiero / Tesorero" },
  { value: "Profe", label: "Profe / Líder" },
  { value: "Cocina", label: "Cocina y Comedor" },
  { value: "Medico", label: "Médico / Enfermería" },
  { value: "EncargadoPieza", label: "Encargado de Piezas" },
];

export function EventCollaboratorsSheet() {
  const { activeEventId, collaboratorsOpen, setCollaboratorsOpen } =
    useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [email, setEmail] = useState("");
  const [rol, setRol] = useState<RoleName>("Profe");
  const [submitting, setSubmitting] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["event-collaborators", activeEventId],
    queryFn: () => saacApi.listEventCollaborators(activeEventId!),
    enabled: Boolean(collaboratorsOpen && activeEventId),
    retry: false,
  });

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId || !email.trim()) return;
    setSubmitting(true);
    try {
      const inv = await saacApi.inviteCollaborator(
        activeEventId,
        email.trim(),
        rol
      );
      await queryClient.invalidateQueries({
        queryKey: ["event-collaborators", activeEventId],
      });
      setEmail("");
      showSnackbar({
        message:
          inv.estado === "ACCEPTED"
            ? `${inv.email} sumado al equipo como ${inv.rol}.`
            : `Invitación enviada para ${inv.email} (se activará al iniciar sesión).`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo invitar al colaborador.",
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeCollaborator = async (userId: number, nombre: string) => {
    if (!activeEventId) return;
    try {
      await saacApi.revokeCollaborator(activeEventId, userId);
      await queryClient.invalidateQueries({
        queryKey: ["event-collaborators", activeEventId],
      });
      showSnackbar({
        message: `Acceso revocado para ${nombre}.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo revocar el acceso.",
        tone: "error",
      });
    }
  };

  const handleRevokeInvitation = async (invId: number, invEmail: string) => {
    if (!activeEventId) return;
    try {
      await saacApi.revokeInvitation(activeEventId, invId);
      await queryClient.invalidateQueries({
        queryKey: ["event-collaborators", activeEventId],
      });
      showSnackbar({
        message: `Invitación cancelada para ${invEmail}.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo cancelar la invitación.",
        tone: "error",
      });
    }
  };

  return (
    <BottomSheet
      open={collaboratorsOpen}
      onClose={() => setCollaboratorsOpen(false)}
      title="Gestionar Equipo del Campamento"
      subtitle="Invitá colaboradores por correo y controlá sus permisos en este evento"
    >
      <div className="space-y-5">
        {/* Invite Form */}
        <form
          onSubmit={handleInvite}
          className="space-y-3 rounded-2xl border border-stone-200 bg-surface-subtle p-4 dark:border-stone-800 dark:bg-surface-darkSubtle"
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-stone-800 dark:text-stone-200">
            <UserPlus className="h-4 w-4 text-pine-600 dark:text-pine-400" />
            Sumar colaborador
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-7">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light pl-9 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
              />
            </div>
            <select
              value={rol}
              onChange={(e) => setRol(e.target.value as RoleName)}
              aria-label="Rol del colaborador"
              className="h-10 rounded-xl border border-stone-200 bg-surface-light px-3 text-xs font-semibold text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100 sm:col-span-5"
            >
              {EVENT_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !activeEventId}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {submitting ? "Enviando..." : "Invitar al Equipo"}
            </button>
          </div>
        </form>

        {/* Permission error notice */}
        {error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            {error instanceof Error
              ? error.message
              : "Solo el creador o administrador del campamento puede ver esta sección."}
          </div>
        )}

        {/* Active Collaborators */}
        <div className="space-y-2">
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <Users className="h-3.5 w-3.5" />
            Miembros con acceso ({data?.colaboradores.length ?? 0})
          </h4>
          {isLoading ? (
            <p className="py-4 text-center text-xs text-stone-400">
              Cargando equipo...
            </p>
          ) : (data?.colaboradores.length ?? 0) === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-400 dark:border-stone-800">
              Todavía no hay colaboradores adicionales asignados.
            </p>
          ) : (
            <div className="space-y-2">
              {data!.colaboradores.map((collab) => (
                <div
                  key={collab.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2.5 dark:border-stone-800 dark:bg-surface-darkSubtle"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {collab.avatar_url ? (
                      <img
                        src={collab.avatar_url}
                        alt={collab.nombre_completo}
                        className="h-8 w-8 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine-100 text-xs font-bold text-pine-800 dark:bg-pine-900/60 dark:text-pine-200">
                        {collab.nombre_completo.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-xs font-bold text-stone-900 dark:text-stone-100">
                        <span className="truncate">{collab.nombre_completo}</span>
                        {collab.es_creador && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                            <Crown className="h-2.5 w-2.5" /> Creador
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                        {collab.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge
                      label={collab.rol}
                      variant={collab.rol === "Admin" ? "pine" : "neutral"}
                    />
                    {!collab.es_creador && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRevokeCollaborator(
                            collab.user_id,
                            collab.nombre_completo
                          )
                        }
                        title="Revocar acceso"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Invitations */}
        {(data?.invitaciones_pendientes.length ?? 0) > 0 && (
          <div className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <Clock className="h-3.5 w-3.5" />
              Invitaciones pendientes ({data!.invitaciones_pendientes.length})
            </h4>
            <div className="space-y-2">
              {data!.invitaciones_pendientes.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-stone-300 bg-surface-subtle/60 px-3.5 py-2.5 dark:border-stone-700 dark:bg-surface-darkSubtle/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-stone-800 dark:text-stone-200">
                      {inv.email}
                    </p>
                    <p className="flex items-center gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                      <Shield className="h-3 w-3" /> Rol asignado: {inv.rol}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeInvitation(inv.id, inv.email)}
                    className="rounded-lg border border-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-red-50 hover:text-red-700 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-red-950/60"
                  >
                    Cancelar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
