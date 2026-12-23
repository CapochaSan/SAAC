import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { CreateEventSheet } from "@/components/modals/CreateEventSheet";
import { EventCollaboratorsSheet } from "@/components/modals/EventCollaboratorsSheet";
import { QuickEnrollSheet } from "@/components/modals/QuickEnrollSheet";
import { QuickExpenseSheet } from "@/components/modals/QuickExpenseSheet";
import { QuickMedicalSheet } from "@/components/modals/QuickMedicalSheet";
import { QuickPaymentSheet } from "@/components/modals/QuickPaymentSheet";
import { InstallPWABanner } from "@/components/ui/InstallPWABanner";
import { OnboardingWalkthrough } from "@/components/ui/OnboardingWalkthrough";
import { PageListSkeleton } from "@/components/ui/Skeleton";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
import { saacApi } from "@/lib/api";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { getTotalPendingMutationsCount } from "@/lib/db";
import { AdminUsersPage } from "@/pages/AdminUsersPage";
import { CampersPage } from "@/pages/CampersPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { EventSettingsPage } from "@/pages/EventSettingsPage";
import { FinancePage } from "@/pages/FinancePage";
import { HealthKitchenPage } from "@/pages/HealthKitchenPage";
import { LoginPage } from "@/pages/LoginPage";
import { ReportsAnalyticsPage } from "@/pages/ReportsAnalyticsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { SubgroupsPage } from "@/pages/SubgroupsPage";
import { TransportPage } from "@/pages/TransportPage";
import { getBrandTheme } from "@/lib/themes";
import { useAppStore } from "@/store/useAppStore";
import { OFFLINE_SESSION_TOKEN, useAuthStore } from "@/store/useAuthStore";

export function App() {
  const { token, user } = useAuthStore();
  const {
    theme,
    brandTheme,
    activeSection,
    setActiveSection,
    activeEventId,
    setActiveEventId,
    activeCamperId,
    setActiveCamperId,
    showArchivedEvents,
    setIsOnline,
    setPendingMutationsCount,
    onboardingDismissed,
  } = useAppStore();

  const [ssoStatus, setSsoStatus] = useState<"idle" | "loading" | "error">(
    () => (window.location.pathname === "/auth/sso" ? "loading" : "idle")
  );
  const [ssoError, setSsoError] = useState<string | null>(null);

  // Handle /auth/sso?ticket=... from SAMI
  useEffect(() => {
    if (window.location.pathname !== "/auth/sso") return;
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("ticket")?.trim() ?? "";
    if (!ticket) {
      setSsoStatus("error");
      setSsoError("No se encontró el ticket de acceso desde SAMI.");
      return;
    }

    let cancelled = false;
    setSsoStatus("loading");
    saacApi
      .ssoSamiLogin(ticket)
      .then((res) => {
        if (cancelled) return;
        useAuthStore.getState().setSession(res.access_token, res.user);
        window.history.replaceState(null, "", "/");
        setSsoStatus("idle");
      })
      .catch((err) => {
        if (cancelled) return;
        setSsoStatus("error");
        setSsoError(
          err instanceof Error
            ? err.message
            : "El enlace de acceso expiró o ya fue utilizado."
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Support direct navigation to /admin/users, /events/{id}/settings, /transport & /reports
  useEffect(() => {
    const path = window.location.pathname;
    if (path === "/admin/users") {
      setActiveSection("admin_users");
      return;
    }
    const settingsMatch = path.match(/^\/events\/(\d+)\/settings\/?$/);
    if (settingsMatch) {
      setActiveEventId(Number(settingsMatch[1]));
      setActiveSection("event_settings");
      return;
    }
    const transportMatch = path.match(/^\/events\/(\d+)\/transport\/?$/);
    if (transportMatch) {
      setActiveEventId(Number(transportMatch[1]));
      setActiveSection("transport");
      return;
    }
    const reportsMatch = path.match(/^\/events\/(\d+)\/reports\/?$/);
    if (reportsMatch) {
      setActiveEventId(Number(reportsMatch[1]));
      setActiveSection("reports");
      return;
    }
    const camperDetailMatch = path.match(
      /^\/events\/(\d+)\/campers\/(\d+)\/?$/
    );
    if (camperDetailMatch) {
      setActiveEventId(Number(camperDetailMatch[1]));
      setActiveSection("campers");
      setActiveCamperId(Number(camperDetailMatch[2]));
      return;
    }
    const campersMatch = path.match(/^\/events\/(\d+)\/campers\/?$/);
    if (campersMatch) {
      setActiveEventId(Number(campersMatch[1]));
      setActiveSection("campers");
      setActiveCamperId(null);
    }
  }, [setActiveCamperId, setActiveEventId, setActiveSection]);

  useEffect(() => {
    if (ssoStatus !== "idle") return;
    let targetPath = "/";
    if (activeSection === "admin_users") {
      targetPath = "/admin/users";
    } else if (activeSection === "event_settings" && activeEventId) {
      targetPath = `/events/${activeEventId}/settings`;
    } else if (activeSection === "transport" && activeEventId) {
      targetPath = `/events/${activeEventId}/transport`;
    } else if (activeSection === "reports" && activeEventId) {
      targetPath = `/events/${activeEventId}/reports`;
    } else if (activeSection === "campers" && activeEventId) {
      targetPath = activeCamperId
        ? `/events/${activeEventId}/campers/${activeCamperId}`
        : `/events/${activeEventId}/campers`;
    }
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, "", targetPath);
    }
  }, [activeCamperId, activeEventId, activeSection, ssoStatus]);

  const { flushPendingMutations } = useOfflineSync();
  const { data: events = [], isFetched: eventsFetched } = useEventsQuery(
    Boolean(token && user)
  );

  // Sync data-theme + light/dark class on <html> and update <meta name="theme-color">
  useEffect(() => {
    const activeTheme = getBrandTheme(brandTheme);
    const root = document.documentElement;
    root.setAttribute("data-theme", activeTheme.id);
    if (activeTheme.isDark || theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    const themeHex = activeTheme.themeColor;
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][data-dynamic="true"]'
    );
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.setAttribute("data-dynamic", "true");
      document.head.appendChild(meta);
    }
    meta.content = themeHex;
  }, [theme, brandTheme]);

  // Track browser Online/Offline events and flush offline queue on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushPendingMutations();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    getTotalPendingMutationsCount()
      .then(setPendingMutationsCount)
      .catch(() => {});

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [flushPendingMutations, setIsOnline, setPendingMutationsCount]);

  // Auto-flush queued offline changes as soon as the user signs in online with a real JWT
  useEffect(() => {
    if (token && token !== OFFLINE_SESSION_TOKEN && navigator.onLine) {
      flushPendingMutations().catch(() => {});
    }
  }, [flushPendingMutations, token]);

  // Auto-select an active event by default (filtering out archived unless viewing archive)
  useEffect(() => {
    if (!eventsFetched) return;
    if (events.length === 0) {
      if (activeEventId !== null) {
        setActiveEventId(null);
      }
      return;
    }
    const visiblePool = showArchivedEvents
      ? events.filter((e) => e.status === "ARCHIVED" || !e.activo)
      : events.filter((e) => e.status !== "ARCHIVED" && e.activo);

    const pool = visiblePool.length > 0 ? visiblePool : events;
    const stillValid = pool.some((e) => e.id === activeEventId);
    if (!activeEventId || !stillValid) {
      setActiveEventId(pool[0].id);
    }
  }, [activeEventId, events, eventsFetched, setActiveEventId, showArchivedEvents]);

  if (ssoStatus === "loading") {
    return (
      <div className="min-h-screen bg-surface-light p-6 dark:bg-surface-dark">
        <TopProgressBar />
        <div className="mx-auto mt-12 max-w-2xl space-y-4">
          <p className="text-center text-sm font-semibold text-stone-700 dark:text-stone-200">
            Validando acceso compartido desde SAMI...
          </p>
          <PageListSkeleton rows={4} withStats={false} />
        </div>
      </div>
    );
  }

  if (ssoStatus === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-light p-6 dark:bg-surface-dark">
        <TopProgressBar />
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm dark:border-stone-800 dark:bg-stone-900">
          <h1 className="text-base font-extrabold text-stone-900 dark:text-stone-100">
            No se pudo iniciar sesión desde SAMI
          </h1>
          <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
            {ssoError ?? "El ticket expiró o ya fue utilizado."}
          </p>
          <button
            type="button"
            onClick={() => {
              window.history.replaceState(null, "", "/");
              setSsoStatus("idle");
            }}
            className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:bg-pine-700"
          >
            Ir al inicio de sesión
          </button>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <>
        <TopProgressBar />
        <LoginPage />
        <InstallPWABanner />
      </>
    );
  }

  const renderSection = () => {
    switch (activeSection) {
      case "campers":
        return <CampersPage />;
      case "finance":
        return <FinancePage />;
      case "subgroups":
        return <SubgroupsPage />;
      case "health":
        return <HealthKitchenPage />;
      case "transport":
        return <TransportPage />;
      case "reports":
        return <ReportsAnalyticsPage />;
      case "admin_users":
        return <AdminUsersPage />;
      case "event_settings":
        return <EventSettingsPage />;
      case "settings":
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  const showOnboarding =
    eventsFetched && events.length === 0 && !onboardingDismissed;

  return (
    <AppShell>
      <TopProgressBar />
      {renderSection()}
      <CreateEventSheet />
      <EventCollaboratorsSheet />
      <QuickPaymentSheet />
      <QuickExpenseSheet />
      <QuickEnrollSheet />
      <QuickMedicalSheet />
      <OnboardingWalkthrough open={showOnboarding} />
      <InstallPWABanner />
    </AppShell>
  );
}

export default App;
