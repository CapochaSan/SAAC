import { useEffect, useState } from "react";

export interface AppSplashScreenProps {
  visible: boolean;
  appCode: "SAMI" | "SAAC";
  subtitle?: string;
  logoSrc: string;
  primaryColor: string;
  accentColor: string;
}

export function AppSplashScreen({
  visible,
  appCode,
  subtitle = "Iglesia Río de Vida",
  logoSrc,
  primaryColor,
  accentColor,
}: AppSplashScreenProps) {
  const [mounted, setMounted] = useState(visible);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoSrc]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!mounted) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Cargando ${appCode} · ${subtitle}`}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[var(--background)] px-6 transition-all duration-300 ease-out ${
        visible
          ? "scale-100 opacity-100"
          : "pointer-events-none scale-[1.02] opacity-0"
      }`}
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div className="rdv-splash-emblem relative flex h-28 w-28 items-center justify-center">
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          fill="none"
          aria-hidden="true"
        >
          {/* Pista hairline estática */}
          <circle
            cx="50"
            cy="50"
            r="46"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="1.25"
          />
          {/* Segundo anillo interior ultra fino */}
          <circle
            cx="50"
            cy="50"
            r="41.5"
            stroke={accentColor}
            strokeOpacity="0.28"
            strokeWidth="0.9"
            strokeDasharray="3 5"
          />
          {/* Arco orbital orgánico */}
          <g className="rdv-splash-orbit">
            <circle
              cx="50"
              cy="50"
              r="46"
              stroke={primaryColor}
              strokeWidth="1.75"
              strokeLinecap="round"
              className="rdv-splash-arc"
            />
          </g>
        </svg>

        {!imgError ? (
          <img
            src={logoSrc}
            alt={subtitle}
            onError={() => setImgError(true)}
            className="h-[72px] w-[72px] rounded-full object-cover"
          />
        ) : (
          <div
            className="flex h-[72px] w-[72px] items-center justify-center rounded-full text-lg font-bold tracking-tight text-white"
            style={{ backgroundColor: primaryColor }}
          >
            RV
          </div>
        )}
      </div>

      <div className="rdv-splash-text mt-5 flex flex-col items-center text-center">
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
          {appCode}
        </span>
        <p className="mt-1 text-[14px] font-medium tracking-[-0.01em] text-[var(--text)]">
          {subtitle}
        </p>
      </div>
    </div>
  );
}
