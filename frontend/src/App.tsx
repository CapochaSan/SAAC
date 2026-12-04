import { useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { QuickMedicalSheet } from "@/components/modals/QuickMedicalSheet";
import { QuickPaymentSheet } from "@/components/modals/QuickPaymentSheet";
import { InstallPWABanner } from "@/components/ui/InstallPWABanner";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { offlineDb } from "@/lib/db";
import { AdminUsersPage } from "@/pages/AdminUsersPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FinancePage } from "@/pages/FinancePage";
import { HealthKitchenPage } from "@/pages/HealthKitchenPage";
import { LoginPage } from "@/pages/LoginPage";
import { LogisticsReportsPage } from "@/pages/LogisticsReportsPage";
import { SubgroupsPage } from "@/pages/SubgroupsPage";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";

export function App() {
  const { token, user } = useAuthStore();
  const {
    theme,
    activeSection,
    setActiveSection,
    activeEventId,
    setActiveEventId,
    setIsOnline,
    setPendingMutationsCount,
  } = useAppStore();

  // Support direct navigation to /admin/users
  useEffect(() => {
    if (window.location.pathname === "/admin/users") {
      setActiveSection("admin_users");
    }
  }, [setActiveSection]);

  useEffect(() => {
    const targetPath =
      activeSection === "admin_users" ? "/admin/users" : "/";
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(null, "", targetPath);
    }
  }, [activeSection]);

  const { flushPendingMutations } = useOfflineSync();
  const { data: events = [] } = useEventsQuery(Boolean(token && user));

  // Sync light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  // Track browser Online/Offline events and flush offline queue on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushPendingMutations();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    offlineDb.pendingTransportMutations
      .count()
      .then(setPendingMutationsCount)
      .catch(() => {});

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [flushPendingMutations, setIsOnline, setPendingMutationsCount]);

  // Auto-select the first active event on login
  useEffect(() => {
    if (!activeEventId && events.length > 0) {
      const preferred = events.find((e) => e.activo) ?? events[0];
      setActiveEventId(preferred.id);
    }
  }, [activeEventId, events, setActiveEventId]);

  if (!token || !user) {
    return (
      <>
        <LoginPage />
        <InstallPWABanner />
      </>
    );
  }

  const renderSection = () => {
    switch (activeSection) {
      case "finance":
        return <FinancePage />;
      case "subgroups":
        return <SubgroupsPage />;
      case "health":
        return <HealthKitchenPage />;
      case "logistics":
        return <LogisticsReportsPage />;
      case "admin_users":
        return <AdminUsersPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <AppShell>
      {renderSection()}
      <QuickPaymentSheet />
      <QuickMedicalSheet />
      <InstallPWABanner />
    </AppShell>
  );
}

export default App;
