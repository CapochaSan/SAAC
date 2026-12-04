import { useMemo } from "react";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import type { RoleName } from "@/types/saac";

/**
 * Combines the user's global roles with their per-camp role (e.g. Camp Creator / Admin / Tesorero)
 * on the currently selected Event so UI permissions always match backend authorization.
 */
export function useEffectiveRoles(): RoleName[] {
  const user = useAuthStore((s) => s.user);
  const globalRoles = useAuthStore((s) => s.roles);
  const activeEventId = useAppStore((s) => s.activeEventId);
  const { data: events = [] } = useEventsQuery(Boolean(user));

  return useMemo(() => {
    const activeEvent = events.find((e) => e.id === activeEventId) ?? null;
    if (!activeEvent) return globalRoles;

    const merged = new Set<RoleName>(globalRoles);
    if (activeEvent.mi_rol) {
      merged.add(activeEvent.mi_rol);
    }
    if (user?.id && activeEvent.creado_por_id === user.id) {
      merged.add("Admin");
    }
    return Array.from(merged);
  }, [activeEventId, events, globalRoles, user?.id]);
}
