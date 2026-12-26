import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_BRAND_THEME_ID,
  getBrandTheme,
  type BrandThemeId,
} from "@/lib/themes";
import type { AppSection } from "@/types/saac";

export type ThemeMode = "light" | "dark";

interface AppState {
  theme: ThemeMode;
  brandTheme: BrandThemeId;
  activeSection: AppSection;
  activeEventId: number | null;
  activeCamperId: number | null;
  activeCamperInitialTab: "datos" | "salud" | "cuenta";
  showArchivedEvents: boolean;
  campOfflineMode: boolean;
  isOnline: boolean;
  lastSyncedAt: string | null;
  pendingMutationsCount: number;
  globalSearchOpen: boolean;
  mobileDrawerOpen: boolean;
  createEventOpen: boolean;
  collaboratorsOpen: boolean;
  onboardingDismissed: boolean;
  quickPaymentInscriptionId: number | null;
  quickMedicalInscriptionId: number | null;
  quickExpenseOpen: boolean;
  quickEnrollOpen: boolean;
  quickNewSubgroupTick: number;
  settingsTab: "apariencia" | "cuenta" | "sami" | "sistema";
  mobilePagerCount: number;

  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setBrandTheme: (brandTheme: BrandThemeId) => void;
  setActiveSection: (section: AppSection) => void;
  setActiveCamperId: (camperId: number | null) => void;
  openCamperProfile: (
    camperId: number,
    initialTab?: "datos" | "salud" | "cuenta"
  ) => void;
  setSettingsTab: (tab: "apariencia" | "cuenta" | "sami" | "sistema") => void;
  openMyProfile: () => void;
  setActiveEventId: (eventId: number | null) => void;
  setShowArchivedEvents: (show: boolean) => void;
  setCampOfflineMode: (enabled: boolean) => void;
  setIsOnline: (online: boolean) => void;
  setLastSyncedAt: (iso: string | null) => void;
  setPendingMutationsCount: (count: number) => void;
  setGlobalSearchOpen: (open: boolean) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setCreateEventOpen: (open: boolean) => void;
  setCollaboratorsOpen: (open: boolean) => void;
  setOnboardingDismissed: (dismissed: boolean) => void;
  openQuickPayment: (inscriptionId: number | null) => void;
  openQuickMedical: (inscriptionId: number | null) => void;
  setQuickExpenseOpen: (open: boolean) => void;
  setQuickEnrollOpen: (open: boolean) => void;
  triggerNewSubgroupModal: () => void;
  pushMobilePagerMode: () => void;
  popMobilePagerMode: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      theme: "light",
      brandTheme: DEFAULT_BRAND_THEME_ID,
      activeSection: "dashboard",
      activeEventId: null,
      activeCamperId: null,
      activeCamperInitialTab: "datos",
      showArchivedEvents: false,
      campOfflineMode: false,
      isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
      lastSyncedAt: null,
      pendingMutationsCount: 0,
      globalSearchOpen: false,
      mobileDrawerOpen: false,
      createEventOpen: false,
      collaboratorsOpen: false,
      onboardingDismissed: false,
      quickPaymentInscriptionId: null,
      quickMedicalInscriptionId: null,
      quickExpenseOpen: false,
      quickEnrollOpen: false,
      quickNewSubgroupTick: 0,
      settingsTab: "apariencia",
      mobilePagerCount: 0,

      toggleTheme: () =>
        set((state) => {
          const nextDark = state.theme === "light";
          const nextBrand: BrandThemeId = nextDark
            ? state.brandTheme === "mono-claro"
              ? "mono-oscuro"
              : "bosque-nocturno"
            : state.brandTheme === "mono-oscuro"
              ? "mono-claro"
              : DEFAULT_BRAND_THEME_ID;
          return {
            theme: nextDark ? "dark" : "light",
            brandTheme: nextBrand,
          };
        }),
      setTheme: (theme) =>
        set((state) => ({
          theme,
          brandTheme:
            theme === "dark"
              ? getBrandTheme(state.brandTheme).isDark
                ? state.brandTheme
                : "bosque-nocturno"
              : getBrandTheme(state.brandTheme).isDark
                ? DEFAULT_BRAND_THEME_ID
                : state.brandTheme,
        })),
      setBrandTheme: (brandTheme) => {
        const meta = getBrandTheme(brandTheme);
        set({
          brandTheme: meta.id,
          theme: meta.isDark ? "dark" : "light",
        });
      },
      setActiveSection: (activeSection) =>
        set({ activeSection, activeCamperId: null }),
      setActiveCamperId: (activeCamperId) =>
        set({ activeCamperId, activeCamperInitialTab: "datos" }),
      openCamperProfile: (activeCamperId, initialTab = "datos") =>
        set({
          activeSection: "campers",
          activeCamperId,
          activeCamperInitialTab: initialTab,
        }),
      setSettingsTab: (settingsTab) => set({ settingsTab }),
      openMyProfile: () =>
        set({
          activeSection: "settings",
          settingsTab: "cuenta",
          activeCamperId: null,
      activeCamperInitialTab: "datos",
        }),
      setActiveEventId: (activeEventId) =>
        set({ activeEventId, activeCamperId: null }),
      setShowArchivedEvents: (showArchivedEvents) => set({ showArchivedEvents }),
      setCampOfflineMode: (campOfflineMode) => set({ campOfflineMode }),
      setIsOnline: (isOnline) => set({ isOnline }),
      setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
      setPendingMutationsCount: (pendingMutationsCount) =>
        set({ pendingMutationsCount }),
      setGlobalSearchOpen: (globalSearchOpen) => set({ globalSearchOpen }),
      setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),
      setCreateEventOpen: (createEventOpen) => set({ createEventOpen }),
      setCollaboratorsOpen: (collaboratorsOpen) => set({ collaboratorsOpen }),
      setOnboardingDismissed: (onboardingDismissed) =>
        set({ onboardingDismissed }),
      openQuickPayment: (quickPaymentInscriptionId) =>
        set({ quickPaymentInscriptionId }),
      openQuickMedical: (quickMedicalInscriptionId) =>
        set({ quickMedicalInscriptionId }),
      setQuickExpenseOpen: (quickExpenseOpen) => set({ quickExpenseOpen }),
      setQuickEnrollOpen: (quickEnrollOpen) => set({ quickEnrollOpen }),
      triggerNewSubgroupModal: () =>
        set((state) => ({
          quickNewSubgroupTick: state.quickNewSubgroupTick + 1,
        })),
      pushMobilePagerMode: () =>
        set((state) => ({
          mobilePagerCount: state.mobilePagerCount + 1,
        })),
      popMobilePagerMode: () =>
        set((state) => ({
          mobilePagerCount: Math.max(0, state.mobilePagerCount - 1),
        })),
    }),
    {
      name: "saac-app-preferences",
      partialize: (state) => ({
        theme: state.theme,
        activeEventId: state.activeEventId,
        campOfflineMode: state.campOfflineMode,
        lastSyncedAt: state.lastSyncedAt,
      }),
    }
  )
);
