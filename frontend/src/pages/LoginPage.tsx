import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  KeyRound,
  Lock,
  Mail,
  Tent,
  User,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { saacApi } from "@/lib/api";
import { offlineDb } from "@/lib/db";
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

type AuthView = "login" | "register_form" | "register_verify";

export function LoginPage() {
  const setSession = useAuthStore((s) => s.setSession);
  const lastOfflineUser = useAuthStore((s) => s.lastOfflineUser);
  const enterOfflineSession = useAuthStore((s) => s.enterOfflineSession);
  const isOnline = useAppStore((s) => s.isOnline);
  const setCampOfflineMode = useAppStore((s) => s.setCampOfflineMode);
  const setOnboardingDismissed = useAppStore((s) => s.setOnboardingDismissed);
  const setActiveEventId = useAppStore((s) => s.setActiveEventId);

  const [view, setView] = useState<AuthView>("login");
  const [hasOfflineSnapshot, setHasOfflineSnapshot] = useState(false);

  useEffect(() => {
    if (!lastOfflineUser) {
      setHasOfflineSnapshot(false);
      return;
    }
    offlineDb.events
      .count()
      .then((count) => setHasOfflineSnapshot(count > 0))
      .catch(() => setHasOfflineSnapshot(false));
  }, [lastOfflineUser]);

  const handleEnterOffline = () => {
    setError(null);
    if (enterOfflineSession()) {
      setCampOfflineMode(true);
    }
  };

  // Login form
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // Registration form
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regCode, setRegCode] = useState("");
  const [codeInfo, setCodeInfo] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || view !== "login") return;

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
            : "No se pudo iniciar sesión con Google."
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
  }, [setActiveEventId, setOnboardingDismissed, setSession, view]);

  const handleLoginSubmit = async (event: FormEvent) => {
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
          : "No se pudo iniciar sesión. Revisá tu usuario y contraseña."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestCode = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setCodeInfo(null);
    setDevCodeHint(null);
    setLoading(true);
    try {
      const res = await saacApi.requestRegisterCode({
        nombre_completo: regName.trim(),
        email: regEmail.trim().toLowerCase(),
        password: regPassword,
      });
      setCodeInfo(res.message);
      setDevCodeHint(res.dev_code ?? null);
      setRegCode("");
      setView("register_verify");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudo enviar el código de verificación."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await saacApi.verifyRegisterCode(
        regEmail.trim().toLowerCase(),
        regCode.trim()
      );
      setActiveEventId(null);
      setOnboardingDismissed(false);
      setSession(res.access_token, res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Código incorrecto o expirado. Volvé a intentarlo."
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
          {view === "login" && (
            <>
              <form onSubmit={handleLoginSubmit} className="space-y-4">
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
                      placeholder="Tu correo o usuario"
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

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={loading || googleLoading}
                    className="h-11 w-full rounded-xl bg-pine-600 text-sm font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
                  >
                    {loading ? "Ingresando..." : "Iniciar Sesión"}
                  </button>

                  {/* Inverted secondary Create User button */}
                  <button
                    type="button"
                    disabled={loading || googleLoading}
                    onClick={() => {
                      setError(null);
                      setView("register_form");
                    }}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-pine-600 bg-transparent text-sm font-bold text-pine-700 transition hover:bg-pine-50 disabled:opacity-60 dark:border-pine-400 dark:text-pine-300 dark:hover:bg-pine-950/40"
                  >
                    <UserPlus className="h-4 w-4" />
                    Crear Usuario
                  </button>
                </div>
              </form>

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
                      "El acceso con Google aún no está activado en este servidor."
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

              {lastOfflineUser && hasOfflineSnapshot && (
                <div
                  className={
                    !isOnline
                      ? "mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800 dark:bg-amber-950/40"
                      : "mt-4 border-t border-stone-200 pt-3.5 dark:border-stone-800"
                  }
                >
                  {!isOnline && (
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                      <WifiOff className="h-3.5 w-3.5 shrink-0" />
                      Sin conexión — tenés datos de campamento guardados en este
                      dispositivo
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={handleEnterOffline}
                    className={
                      !isOnline
                        ? "flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700"
                        : "flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-surface-subtle px-4 text-xs font-semibold text-stone-700 transition hover:border-pine-500/60 hover:text-pine-800 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                    }
                  >
                    <WifiOff className="h-4 w-4 shrink-0" />
                    Entrar sin conexión como {lastOfflineUser.nombre_completo}
                  </button>
                </div>
              )}
            </>
          )}

          {view === "register_form" && (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setView("login");
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                  aria-label="Volver al inicio de sesión"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <h2 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                    Crear nueva cuenta
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Te enviaremos un código de verificación a tu correo
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Nombre y Apellido
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ej. María González"
                    className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="tu.correo@ejemplo.com"
                    className="h-10 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-sm text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Contraseña (mínimo 6 caracteres)
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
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
                disabled={loading}
                className="h-11 w-full rounded-xl bg-pine-600 text-sm font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
              >
                {loading ? "Enviando código..." : "Enviar código al correo"}
              </button>
            </form>
          )}

          {view === "register_verify" && (
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setView("register_form");
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                  aria-label="Cambiar correo"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <h2 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
                    Verificá tu correo
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Ingresá el código de 6 dígitos enviado a{" "}
                    <strong>{regEmail}</strong>
                  </p>
                </div>
              </div>

              {codeInfo && (
                <div className="rounded-xl border border-pine-200 bg-pine-50 px-3.5 py-2.5 text-xs font-medium text-pine-900 dark:border-pine-800 dark:bg-pine-950/50 dark:text-pine-200">
                  {codeInfo}
                  {devCodeHint && (
                    <div className="mt-2 rounded-lg bg-white px-3 py-1.5 text-center font-mono text-base font-extrabold tracking-widest text-pine-700 dark:bg-surface-dark dark:text-pine-300">
                      {devCodeHint}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
                  Código de verificación
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-stone-400" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    minLength={6}
                    maxLength={6}
                    value={regCode}
                    onChange={(e) =>
                      setRegCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    className="h-11 w-full rounded-xl border border-stone-200 bg-surface-subtle pl-10 pr-3 text-center font-mono text-lg font-extrabold tracking-[0.3em] text-stone-900 focus:border-pine-500 focus:bg-surface-light focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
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
                disabled={loading || regCode.length < 6}
                className="h-11 w-full rounded-xl bg-pine-600 text-sm font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
              >
                {loading ? "Verificando..." : "Verificar y Crear Cuenta"}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleRequestCode}
                className="w-full text-center text-xs font-semibold text-pine-700 hover:underline dark:text-pine-400"
              >
                ¿No llegó el correo? Reenviar código
              </button>
            </form>
          )}
        </Card>

        <p className="text-center text-xs text-stone-400 dark:text-stone-500">
          Organizá tus campamentos de principio a fin, incluso sin conexión a
          internet.
        </p>
      </div>
    </div>
  );
}
