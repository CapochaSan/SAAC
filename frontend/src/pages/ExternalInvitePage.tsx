import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Calendar,
  Loader2,
  Shield,
  Tent,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { saacApi } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";
import type { ExternalInvitePublicInfoDTO } from "@/types/saac";

export interface ExternalInvitePageProps {
  token: string;
  onCompleted: (eventId: number) => void;
  onGoToLogin: () => void;
}

export function ExternalInvitePage({
  token,
  onCompleted,
  onGoToLogin,
}: ExternalInvitePageProps) {
  const [loading, setLoading] = useState(true);
  const [inviteInfo, setInviteInfo] =
    useState<ExternalInvitePublicInfoDTO | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [nombreCompleto, setNombreCompleto] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    saacApi
      .getExternalInviteInfo(token)
      .then((info) => {
        if (cancelled) return;
        setInviteInfo(info);
        if (info.email) {
          setEmail(info.email);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Esta invitación no es válida o ya expiró."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (password.length < 8) {
      setFormError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setFormError("Las contraseñas no coinciden.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await saacApi.acceptExternalInvite(token, {
        nombre_completo: nombreCompleto.trim(),
        email: email.trim(),
        password,
      });
      useAuthStore.getState().setSession(res.access_token, res.user);
      onCompleted(inviteInfo?.event_id ?? 0);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "No se pudo completar tu registro."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const formattedExpiry = inviteInfo?.expires_at
    ? new Date(inviteInfo.expires_at).toLocaleString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="mb-5 flex flex-col items-center text-center">
          <BrandLogo variant="compact" className="mb-3 h-14 w-14" />
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]">
            SAAC · Iglesia Río de Vida (Río II)
          </p>
          <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">
            Invitación de colaborador externo
          </h1>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-[14px] text-[var(--muted-foreground)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
            <span>Validando enlace de invitación...</span>
          </div>
        ) : errorMsg || !inviteInfo ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-[14px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0"
                strokeWidth={1.75}
              />
              <span>
                {errorMsg ?? "El enlace de invitación no está disponible."}
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToLogin}
              className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-[15px] font-medium text-[var(--foreground)] transition hover:opacity-90"
            >
              Ir al inicio de sesión
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--foreground)]">
                <Tent
                  className="h-4 w-4 shrink-0 text-[var(--primary)]"
                  strokeWidth={1.75}
                />
                <span className="truncate">{inviteInfo.event_name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--muted-foreground)]">
                <span className="inline-flex items-center gap-1">
                  <Shield className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Rol: <strong className="text-[var(--foreground)]">{inviteInfo.rol}</strong>
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Vence: {formattedExpiry}
                </span>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-900 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="ext-nombre"
                  className="mb-1 block text-[13px] font-medium text-[var(--foreground)]"
                >
                  Nombre y apellido *
                </label>
                <input
                  id="ext-nombre"
                  type="text"
                  required
                  minLength={2}
                  value={nombreCompleto}
                  onChange={(e) => setNombreCompleto(e.target.value)}
                  placeholder="Tu nombre completo"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ext-email"
                  className="mb-1 block text-[13px] font-medium text-[var(--foreground)]"
                >
                  Correo electrónico *
                </label>
                <input
                  id="ext-email"
                  type="email"
                  inputMode="email"
                  required
                  readOnly={Boolean(inviteInfo.email)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--foreground)] read-only:opacity-75 focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ext-password"
                  className="mb-1 block text-[13px] font-medium text-[var(--foreground)]"
                >
                  Contraseña * (mínimo 8 caracteres)
                </label>
                <input
                  id="ext-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Elegí una contraseña"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="ext-password-confirm"
                  className="mb-1 block text-[13px] font-medium text-[var(--foreground)]"
                >
                  Confirmar contraseña *
                </label>
                <input
                  id="ext-password-confirm"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repetí tu contraseña"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[15px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-[15px] font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? "Creando acceso..." : "Crear cuenta e ingresar"}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
