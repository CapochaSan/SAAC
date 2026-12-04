import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lock, Tent, User } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { saacApi } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (options: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>
          ) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || "";

export function LoginPage() {
  const setSession = useAuthStore((s) => s.setSession);
  const setOnboardingDismissed = useAppStore((s) => s.setOnboardingDismissed);
  const setActiveEventId = useAppStore((s) => s.setActiveEventId);

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    const handleGoogleCredential = async (response: {
      credential?: string;
    }) => {
      if (!response.credential) {
        setError("Google no devolvió un token de sesión válido.");
        return;
      }
      setError(null);
      setGoogleLoading(true);
      try {
        const res = await saacApi.googleLogin(response.credential);
        setActiveEventId(null);
        if (res.is_new_user) {
          setOnboardingDismissed(false);
        }
        setSession(res.access_token, res.user);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "No se pudo autenticar con Google."
        );
      } finally {
        setGoogleLoading(false);
      }
    };

    const renderGoogleButton = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        text: "signin_with",
        locale: "es",
        width: 340,
      });
    };

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return;
    }

    const scriptId = "google-gsi-client";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderGoogleButton);
    return () => {
      script?.removeEventListener("load", renderGoogleButton);
    };
  }, [setActiveEventId, setOnboardingDismissed, setSession]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await saacApi.login(username.trim(), password);
      setActiveEventId(null);
      setSession(response.access_token, response.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo iniciar sesión. Verificá que la API esté activa."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas-light px-4 py-10 dark:bg-canvas-dark">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-pine-600 text-white">
            <Tent className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            SAAC · Campamentos
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Software de Administración de Adolescentes y Campamentos
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Usuario o Correo
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. admin"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="h-11 w-full rounded-xl bg-pine-600 text-sm font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
            >
              {loading ? "Ingresando..." : "Iniciar Sesión"}
            </button>
          </form>

          {/* Google OAuth 2.0 Sign-In Divider & Button */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              o continuá con
            </span>
            <div className="h-px flex-1 bg-stone-200 dark:bg-stone-800" />
          </div>

          {GOOGLE_CLIENT_ID ? (
            <div className="flex flex-col items-center">
              <div
                ref={googleBtnRef}
                className="flex min-h-[44px] w-full items-center justify-center"
              />
              {googleLoading && (
                <p className="mt-2 text-xs font-medium text-pine-700 dark:text-pine-400">
                  Validando cuenta de Google...
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                setError(
                  "Configurá VITE_GOOGLE_CLIENT_ID en Vercel (y GOOGLE_CLIENT_ID en Render) para habilitar el botón de Google."
                )
              }
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-stone-200 bg-surface-light px-4 text-xs font-bold text-stone-700 transition hover:bg-stone-50 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200 dark:hover:bg-stone-800"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.29 6.62l4 3.1c.94-2.84 3.59-4.95 6.71-4.95Z"
                />
              </svg>
              Iniciar Sesión con Google
            </button>
          )}
        </Card>

        <p className="text-center text-xs text-stone-400 dark:text-stone-500">
          Acceso protegido por JWT + Google OAuth 2.0 · Modo Campamento
          Offline-First
        </p>
      </div>
    </div>
  );
}
