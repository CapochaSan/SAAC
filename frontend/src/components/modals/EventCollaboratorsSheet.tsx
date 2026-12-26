import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Crown,
  Link2,
  Mail,
  MessageCircle,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { RolePickerField } from "@/components/ui/RolePickerField";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ApiError, saacApi } from "@/lib/api";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  ExternalInviteDTO,
  ExternalInviteVigencia,
  RoleName,
} from "@/types/saac";
import { cn } from "@/lib/utils";

const VIGENCIA_OPTIONS: Array<{ value: ExternalInviteVigencia; label: string }> = [
  { value: "24h", label: "24h" },
  { value: "72h", label: "72h" },
  { value: "7d", label: "7d" },
];

function getInviteStatus(inv: ExternalInviteDTO): {
  label: string;
  variant: "pine" | "warning" | "neutral" | "danger";
  active: boolean;
} {
  if (inv.revoked) {
    return { label: "Revocada", variant: "danger", active: false };
  }
  if (inv.used_at) {
    return { label: "Utilizada", variant: "pine", active: false };
  }
  if (new Date(inv.expires_at).getTime() < Date.now()) {
    return { label: "Vencida", variant: "neutral", active: false };
  }
  return { label: "Activa", variant: "warning", active: true };
}

export function EventCollaboratorsSheet() {
  const { activeEventId, collaboratorsOpen, setCollaboratorsOpen } =
    useAppStore();
  const user = useAuthStore((s) => s.user);
  const effectiveRoles = useEffectiveRoles();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const isGlobalAdmin = Boolean(user?.roles?.some((r) => r.nombre === "Admin"));
  const isAdminForExternal = isGlobalAdmin || effectiveRoles.includes("Admin");

  const [email, setEmail] = useState("");
  const [rol, setRol] = useState<RoleName>("Profe");
  const [submitting, setSubmitting] = useState(false);
  const [samiNotFoundEmail, setSamiNotFoundEmail] = useState<string | null>(null);

  // External invite state (Admin-only)
  const [externalOpen, setExternalOpen] = useState(false);
  const [extEmail, setExtEmail] = useState("");
  const [extRol, setExtRol] = useState<RoleName>("Profe");
  const [extVigencia, setExtVigencia] = useState<ExternalInviteVigencia>("72h");
  const [extCreating, setExtCreating] = useState(false);
  const [lastCreatedInvite, setLastCreatedInvite] =
    useState<ExternalInviteDTO | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["event-collaborators", activeEventId],
    queryFn: () => saacApi.listEventCollaborators(activeEventId!),
    enabled: Boolean(collaboratorsOpen && activeEventId),
    retry: false,
  });

  const { data: externalInvites = [] } = useQuery({
    queryKey: ["event-external-invites", activeEventId],
    queryFn: () => saacApi.listExternalInvites(activeEventId!),
    enabled: Boolean(collaboratorsOpen && activeEventId && isAdminForExternal),
    retry: false,
  });

  const buildInviteUrl = (inv: ExternalInviteDTO) =>
    `${window.location.origin}${inv.invite_path}`;

  const handleCopyUrl = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(key);
      showSnackbar({
        message: "Enlace copiado al portapapeles.",
        tone: "success",
      });
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      showSnackbar({
        message: "No se pudo copiar el enlace automáticamente.",
        tone: "warning",
      });
    }
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId || !email.trim()) return;
    setSubmitting(true);
    setSamiNotFoundEmail(null);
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
      if (
        err instanceof ApiError &&
        err.status === 404 &&
        err.data?.existsInSami === false
      ) {
        setSamiNotFoundEmail(email.trim());
        return;
      }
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

  const openExternalFromNotFound = () => {
    if (samiNotFoundEmail) {
      setExtEmail(samiNotFoundEmail);
    }
    setExtRol(rol);
    setExternalOpen(true);
    setSamiNotFoundEmail(null);
  };

  const handleCreateExternalInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId) return;
    setExtCreating(true);
    try {
      const created = await saacApi.createExternalInvite(activeEventId, {
        rol: extRol,
        vigencia: extVigencia,
        email: extEmail.trim() || null,
      });
      setLastCreatedInvite(created);
      setExtEmail("");
      await queryClient.invalidateQueries({
        queryKey: ["event-external-invites", activeEventId],
      });
      showSnackbar({
        message: "Enlace de invitación externa generado.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo generar la invitación externa.",
        tone: "error",
      });
    } finally {
      setExtCreating(false);
    }
  };

  const handleRevokeExternalInvite = async (inviteId: number) => {
    if (!activeEventId) return;
    try {
      await saacApi.revokeExternalInvite(activeEventId, inviteId);
      if (lastCreatedInvite?.id === inviteId) {
        setLastCreatedInvite(null);
      }
      await queryClient.invalidateQueries({
        queryKey: ["event-external-invites", activeEventId],
      });
      showSnackbar({
        message: "Invitación externa revocada.",
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo revocar la invitación externa.",
        tone: "error",
      });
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
      subtitle="Invitá colaboradores verificados en SAMI o generá enlaces externos"
    >
      <div className="space-y-5">
        {/* Invite Form (SAMI Verification) */}
        <form
          onSubmit={handleInvite}
          className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
        >
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--foreground)]">
            <UserPlus
              className="h-4 w-4 text-[var(--primary)]"
              strokeWidth={1.75}
            />
            Sumar colaborador
          </p>
          <div className="space-y-2.5">
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-3 h-[18px] w-[18px] text-[var(--muted-foreground)]"
                strokeWidth={1.75}
              />
              <input
                type="email"
                inputMode="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (samiNotFoundEmail) setSamiNotFoundEmail(null);
                }}
                placeholder="correo@ejemplo.com"
                className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-10 pr-3 text-[15px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
              />
            </div>
            <RolePickerField
              value={rol}
              onChange={setRol}
              label="Rol del colaborador"
            />
          </div>

          {samiNotFoundEmail && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>
                  Este correo (<strong>{samiNotFoundEmail}</strong>) no tiene
                  cuenta registrada en SAMI.
                </span>
              </div>
              {isAdminForExternal && (
                <button
                  type="button"
                  onClick={openExternalFromNotFound}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400 bg-white px-3.5 text-[14px] font-medium text-amber-900 transition hover:bg-amber-100/60 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                >
                  <Link2 className="h-4 w-4" strokeWidth={1.75} />
                  Invitar como colaborador externo
                </button>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !activeEventId}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-[14px] font-semibold text-white transition hover:opacity-95 disabled:opacity-60 sm:w-auto"
            >
              <UserPlus className="h-4 w-4" strokeWidth={1.75} />
              {submitting ? "Verificando..." : "Invitar al Equipo"}
            </button>
          </div>
        </form>

        {/* Admin-only External Collaborator Invites */}
        {isAdminForExternal && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => setExternalOpen((prev) => !prev)}
              className="flex min-h-[48px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <span className="flex items-center gap-2 text-[14px] font-semibold text-[var(--foreground)]">
                <Link2
                  className="h-4 w-4 text-[var(--primary)]"
                  strokeWidth={1.75}
                />
                + Invitar usuario externo
              </span>
              <span className="text-[12px] text-[var(--muted-foreground)] tabular-nums">
                {externalInvites.filter((i) => getInviteStatus(i).active).length}{" "}
                activos
              </span>
            </button>

            {externalOpen && (
              <div className="space-y-4 border-t border-[var(--border)] p-4">
                <form
                  onSubmit={handleCreateExternalInvite}
                  className="space-y-3"
                >
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--muted-foreground)]">
                      Rol asignado
                    </label>
                    <RolePickerField
                      value={extRol}
                      onChange={setExtRol}
                      label="Rol del usuario externo"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--muted-foreground)]">
                      Vigencia del enlace
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1">
                      {VIGENCIA_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setExtVigencia(opt.value)}
                          className={cn(
                            "min-h-[44px] rounded-lg text-[14px] font-medium tabular-nums transition",
                            extVigencia === opt.value
                              ? "bg-[var(--surface)] text-[var(--foreground)] border border-[var(--border)]"
                              : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="ext-invite-email"
                      className="mb-1 block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--muted-foreground)]"
                    >
                      Correo (opcional)
                    </label>
                    <input
                      id="ext-invite-email"
                      type="email"
                      inputMode="email"
                      value={extEmail}
                      onChange={(e) => setExtEmail(e.target.value)}
                      placeholder="Ej. invitado@externo.com"
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={extCreating || !activeEventId}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-[14px] font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
                  >
                    <Link2 className="h-4 w-4" strokeWidth={1.75} />
                    {extCreating
                      ? "Generando enlace..."
                      : "Generar link de invitación"}
                  </button>
                </form>

                {lastCreatedInvite && (
                  <div className="space-y-2.5 rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-3">
                    <p className="text-[12px] font-semibold text-[var(--foreground)]">
                      Enlace listo para compartir ({lastCreatedInvite.rol})
                    </p>
                    <p className="break-all rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-[12px] text-[var(--muted-foreground)] tabular-nums">
                      {buildInviteUrl(lastCreatedInvite)}
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyUrl(
                            buildInviteUrl(lastCreatedInvite),
                            `last-${lastCreatedInvite.id}`
                          )
                        }
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-[var(--foreground)] transition hover:bg-[var(--surface-subtle)]"
                      >
                        {copiedId === `last-${lastCreatedInvite.id}` ? (
                          <Check className="h-4 w-4 text-[var(--primary)]" />
                        ) : (
                          <Copy className="h-4 w-4" strokeWidth={1.75} />
                        )}
                        Copiar enlace
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Te comparto tu invitación para sumarte al campamento en SAAC (${lastCreatedInvite.rol}): ${buildInviteUrl(lastCreatedInvite)}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-3 text-[13px] font-medium text-white transition hover:opacity-95"
                      >
                        <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                        Compartir por WhatsApp
                      </a>
                    </div>
                  </div>
                )}

                {externalInvites.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--border)] pt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
                      Enlaces generados ({externalInvites.length})
                    </p>
                    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)]">
                      {externalInvites.map((inv) => {
                        const st = getInviteStatus(inv);
                        const url = buildInviteUrl(inv);
                        return (
                          <div
                            key={inv.id}
                            className="flex flex-col gap-2 bg-[var(--surface)] p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[14px] font-medium text-[var(--foreground)]">
                                  {inv.rol}
                                </span>
                                <StatusBadge
                                  label={st.label}
                                  variant={st.variant}
                                />
                              </div>
                              {inv.email && (
                                <p className="truncate text-[12px] text-[var(--muted-foreground)]">
                                  {inv.email}
                                </p>
                              )}
                              <p className="text-[12px] text-[var(--muted-foreground)] tabular-nums">
                                Vence:{" "}
                                {new Date(inv.expires_at).toLocaleString(
                                  "es-AR",
                                  {
                                    day: "2-digit",
                                    month: "2-digit",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  }
                                )}
                              </p>
                            </div>
                            {st.active && (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyUrl(url, `row-${inv.id}`)
                                  }
                                  className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-3 text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
                                >
                                  {copiedId === `row-${inv.id}` ? (
                                    <Check className="h-4 w-4 text-[var(--primary)]" />
                                  ) : (
                                    <Copy
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                    />
                                  )}
                                  Copiar
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRevokeExternalInvite(inv.id)
                                  }
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border)] px-3 text-[13px] font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/50"
                                >
                                  Revocar
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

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
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5"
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
                      <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-[var(--foreground)]">
                        <span className="truncate">
                          {collab.nombre_completo}
                        </span>
                        {collab.es_creador && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                            <Crown className="h-2.5 w-2.5" /> Creador
                          </span>
                        )}
                        {collab.is_external && (
                          <span className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
                            Externo
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[12px] text-[var(--muted-foreground)]">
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
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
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
                  className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-[var(--foreground)]">
                      {inv.email}
                    </p>
                    <p className="flex items-center gap-1 text-[12px] text-[var(--muted-foreground)]">
                      <Shield className="h-3 w-3" /> Rol asignado: {inv.rol}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeInvitation(inv.id, inv.email)}
                    className="min-h-[44px] rounded-lg border border-[var(--border)] px-3 text-[12px] font-semibold text-[var(--foreground)] hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60"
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
