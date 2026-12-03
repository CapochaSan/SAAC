import { useState, type FormEvent } from "react";
import { Lock, Tent, User } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { saacApi } from "@/lib/api";
import { useAuthStore } from "@/store/useAuthStore";

export function LoginPage() {
  const setSession = useAuthStore((s) => s.setSession);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await saacApi.login(username.trim(), password);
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
                Usuario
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
              disabled={loading}
              className="h-11 w-full rounded-xl bg-pine-600 text-sm font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
            >
              {loading ? "Ingresando..." : "Iniciar Sesión"}
            </button>
          </form>
        </Card>

        <p className="text-center text-xs text-stone-400 dark:text-stone-500">
          Acceso protegido por JWT + RBAC · Modo Campamento Offline-First
        </p>
      </div>
    </div>
  );
}
