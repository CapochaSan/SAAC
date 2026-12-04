import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "saac-pwa-install-dismissed-at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  const mediaStandalone = window.matchMedia?.(
    "(display-mode: standalone)"
  ).matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;
  return Boolean(mediaStandalone || iosStandalone);
}

function isIOSMobile(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  return /iphone|ipad|ipod/i.test(ua);
}

function isDismissedRecently(): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return Number.isFinite(timestamp) && Date.now() - timestamp < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

/**
 * Native-feeling "Agregar a Pantalla de Inicio" install prompt banner:
 * - Android / Chrome: triggers native install via `beforeinstallprompt`.
 * - iOS Safari: shows visual 1-step Share -> Add to Home Screen guide.
 * - Automatically hidden when already installed as standalone PWA.
 */
export function InstallPWABanner() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isStandaloneMode() || isDismissedRecently()) {
      return;
    }

    if (isIOSMobile()) {
      setShowIOSGuide(true);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIOSGuide(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIOSGuide(false);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  };

  const handleAndroidInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } finally {
      setInstalling(false);
    }
  };

  const visible = !dismissed && (deferredPrompt !== null || showIOSGuide);

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2 }}
          aria-label="Instalar aplicación SAAC"
          className="bottom-snack-safe fixed left-3 right-3 z-40 mx-auto max-w-md md:left-auto md:right-6 md:w-96"
        >
          <div className="rounded-2xl border border-pine-200 bg-surface-light p-3.5 shadow-lg dark:border-pine-800 dark:bg-surface-dark">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pine-600 text-white">
                <Smartphone className="h-5 w-5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
                    Instalar SAAC en tu celular
                  </p>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Cerrar sugerencia de instalación"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {deferredPrompt ? (
                  <>
                    <p className="mt-0.5 text-[11px] leading-snug text-stone-600 dark:text-stone-400">
                      Abrila en pantalla completa, sin barras del navegador y con
                      acceso offline en el predio.
                    </p>
                    <button
                      type="button"
                      disabled={installing}
                      onClick={handleAndroidInstall}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {installing
                        ? "Instalando..."
                        : "Agregar a Pantalla de Inicio"}
                    </button>
                  </>
                ) : (
                  <div className="mt-1 space-y-1.5 text-[11px] leading-snug text-stone-600 dark:text-stone-300">
                    <p>
                      Usala como app nativa en pantalla completa en tu iPhone:
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface-subtle px-2.5 py-2 font-semibold text-stone-800 dark:bg-surface-darkSubtle dark:text-stone-100">
                      <span>1. Toca</span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-pine-700 shadow-sm dark:bg-stone-800 dark:text-pine-300">
                        <Share className="h-3.5 w-3.5" /> Compartir
                      </span>
                      <span>2. Elegí</span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 text-pine-700 shadow-sm dark:bg-stone-800 dark:text-pine-300">
                        <PlusSquare className="h-3.5 w-3.5" /> Agregar a inicio
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
