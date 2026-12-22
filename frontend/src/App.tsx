import { useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { CreateEventSheet } from "@/components/modals/CreateEventSheet";
import { EventCollaboratorsSheet } from "@/components/modals/EventCollaboratorsSheet";
import { QuickEnrollSheet } from "@/components/modals/QuickEnrollSheet";
import { QuickExpenseSheet } from "@/components/modals/QuickExpenseSheet";
import { QuickMedicalSheet } from "@/components/modals/QuickMedicalSheet";
import { QuickPaymentSheet } from "@/components/modals/QuickPaymentSheet";
import { InstallPWABanner } from "@/components/ui/InstallPWABanner";
import { OnboardingWalkthrough } from "@/components/ui/OnboardingWalkthrough";
import { TopProgressBar } from "@/components/ui/TopProgressBar";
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
    showArchivedEvents,
    setIsOnline,
    setPendingMutationsCount,
    onboardingDismissed,
  } = useAppStore();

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
    const campersMatch = path.match(/^\/events\/(\d+)\/campers\/?$/);
    if (campersMatch) {
      setActiveEventId(Number(campersMatch[1]));
      setActiveSection("campers");
    }
  }, [setActiveEventId, setActiveSection]);

  useEffect(() => {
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
      targetPath = `/events/${activeEventId}/campers`;
    }
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, "", targetPath);
    }
  }, [activeEventId, activeSection]);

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
