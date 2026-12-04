import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Mail,
  Plus,
  Sparkles,
  Tent,
  X,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";

interface OnboardingWalkthroughProps {
  open: boolean;
}

export function OnboardingWalkthrough({ open }: OnboardingWalkthroughProps) {
  const user = useAuthStore((s) => s.user);
  const { setOnboardingDismissed, setCreateEventOpen } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleCopyEmail = async () => {
    if (!user?.email) return;
    try {
      await navigator.clipboard.writeText(user.email);
      setCopied(true);
      showSnackbar({
        message: "Correo copiado. Compartilo con el organizador del campamento.",
        tone: "success",
      });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showSnackbar({
        message: `Tu correo registrado es: ${user.email}`,
        tone: "info",
      });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Bienvenida a SAAC"
        >
          {/* Glassmorphism backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-stone-950/50 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-stone-200 bg-surface-light p-6 shadow-2xl dark:border-stone-800 dark:bg-surface-dark"
          >
            {/* Top bar: progress dots + close */}
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2 rounded-full transition-all ${
                      idx === step
                        ? "w-7 bg-pine-600"
                        : "w-2 bg-stone-300 dark:bg-stone-700"
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOnboardingDismissed(true)}
                aria-label="Saltar tutorial"
                className="flex h-8 w-8 items-center justify-center rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step 1: Welcome */}
            {step === 0 && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-pine-600 text-white shadow-lg shadow-pine-600/25">
                  <Sparkles className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                    ¡Bienvenido a SAAC{user?.nombre_completo ? `, ${user.nombre_completo.split(" ")[0]}` : ""}!
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    Desde aquí podés organizar inscripciones, finanzas, fichas
                    médicas, menú de cocina, habitaciones, equipos y transporte
                    incluso sin conexión a internet.
                  </p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-surface-subtle p-3.5 text-left text-xs text-stone-600 dark:border-stone-800 dark:bg-surface-darkSubtle dark:text-stone-300">
                  Todavía no tenés ningún campamento asociado a tu cuenta. En
                  dos pasos te mostramos cómo empezar.
                </div>
              </div>
            )}

            {/* Step 2: Create First Camp */}
            {step === 1 && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-terracotta-500 text-white shadow-lg shadow-terracotta-500/25">
                  <Tent className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                    Creá tu primer Campamento
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    Definí el nombre, fechas, predio y arancel base en 1 clic.
                    Quedarás automáticamente como{" "}
                    <strong className="text-stone-900 dark:text-stone-100">
                      Administrador del evento
                    </strong>{" "}
                    para invitar a tu equipo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingDismissed(true);
                    setCreateEventOpen(true);
                  }}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-pine-600 px-4 text-sm font-bold text-white transition hover:bg-pine-700"
                >
                  <Plus className="h-4 w-4" />
                  Crear mi primer Campamento ahora
                </button>
              </div>
            )}

            {/* Step 3: Ask to be invited */}
            {step === 2 && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-pine-100 text-pine-700 dark:bg-pine-900/60 dark:text-pine-300">
                  <Mail className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                    O pedí que te inviten
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                    Si ya existe un campamento creado por otro coordinador,
                    compartile tu correo para que te agregue desde{" "}
                    <strong className="text-stone-900 dark:text-stone-100">
                      Gestionar Equipo
                    </strong>
                    .
                  </p>
                </div>

                {user?.email && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-surface-subtle px-3.5 py-2.5 dark:border-stone-800 dark:bg-surface-darkSubtle">
                    <span className="truncate text-xs font-bold text-stone-800 dark:text-stone-100">
                      {user.email}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-pine-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-pine-700"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copiar
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Navigation Footer */}
            <div className="mt-6 flex items-center justify-between gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 px-3.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Anterior
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOnboardingDismissed(true)}
                  className="text-xs font-semibold text-stone-400 hover:text-stone-600 dark:hover:text-stone-300"
                >
                  Omitir por ahora
                </button>
              )}

              {step < 2 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(2, s + 1))}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700"
                >
                  Siguiente
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOnboardingDismissed(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white hover:bg-pine-700"
                >
                  Entendido
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
