import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { RoleName, UserDTO } from "@/types/saac";

const EMPTY_ROLES: RoleName[] = [];

interface AuthState {
  token: string | null;
  user: UserDTO | null;
  roles: RoleName[];
  setSession: (token: string, user: UserDTO) => void;
  logout: () => void;
  getRoles: () => RoleName[];
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      roles: EMPTY_ROLES,
      setSession: (token, user) =>
        set({
          token,
          user,
          roles: user.roles.map((r) => r.nombre),
        }),
      logout: () => set({ token: null, user: null, roles: EMPTY_ROLES }),
      getRoles: () => get().roles,
    }),
    {
      name: "saac-auth-storage",
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.roles = state.user
            ? state.user.roles.map((r) => r.nombre)
            : EMPTY_ROLES;
        }
      },
    }
  )
);
