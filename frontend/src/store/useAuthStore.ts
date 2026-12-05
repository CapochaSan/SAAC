import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { RoleName, UserDTO } from "@/types/saac";

const EMPTY_ROLES: RoleName[] = [];

export const OFFLINE_SESSION_TOKEN = "OFFLINE_SESSION";

interface AuthState {
  token: string | null;
  user: UserDTO | null;
  roles: RoleName[];
  /** Last user who authenticated online on this device (enables offline re-entry to cached camp data). */
  lastOfflineUser: UserDTO | null;
  /** True when browsing locally without a fresh JWT (entered offline or token expired during camp). */
  isOfflineSession: boolean;
  setSession: (token: string, user: UserDTO) => void;
  enterOfflineSession: () => boolean;
  markSessionExpiredOffline: () => void;
  logout: () => void;
  getRoles: () => RoleName[];
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      roles: EMPTY_ROLES,
      lastOfflineUser: null,
      isOfflineSession: false,
      setSession: (token, user) =>
        set({
          token,
          user,
          roles: user.roles.map((r) => r.nombre),
          lastOfflineUser: user,
          isOfflineSession: false,
        }),
      enterOfflineSession: () => {
        const savedUser = get().lastOfflineUser;
        if (!savedUser) return false;
        set({
          token: OFFLINE_SESSION_TOKEN,
          user: savedUser,
          roles: savedUser.roles.map((r) => r.nombre),
          isOfflineSession: true,
        });
        return true;
      },
      markSessionExpiredOffline: () => {
        const currentUser = get().user ?? get().lastOfflineUser;
        if (!currentUser) {
          set({
            token: null,
            user: null,
            roles: EMPTY_ROLES,
            isOfflineSession: false,
          });
          return;
        }
        set({
          token: OFFLINE_SESSION_TOKEN,
          user: currentUser,
          roles: currentUser.roles.map((r) => r.nombre),
          lastOfflineUser: currentUser,
          isOfflineSession: true,
        });
      },
      logout: () =>
        set((state) => ({
          token: null,
          user: null,
          roles: EMPTY_ROLES,
          isOfflineSession: false,
          // Keep lastOfflineUser so this device can still re-open its own cached camp data if offline
          lastOfflineUser: state.user ?? state.lastOfflineUser,
        })),
      getRoles: () => get().roles,
    }),
    {
      name: "saac-auth-storage",
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.roles = state.user
            ? state.user.roles.map((r) => r.nombre)
            : EMPTY_ROLES;
          if (state.user && !state.lastOfflineUser) {
            state.lastOfflineUser = state.user;
          }
          if (state.token === OFFLINE_SESSION_TOKEN) {
            state.isOfflineSession = true;
          }
        }
      },
    }
  )
);
