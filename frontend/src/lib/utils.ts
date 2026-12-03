import { useEffect, useState } from "react";
import type { RoleName } from "@/types/saac";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

/**
 * Debounce hook (default 300ms per SAAC UX/UI specification).
 */
export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function hasAnyRole(
  userRoles: RoleName[],
  allowed: RoleName[]
): boolean {
  return userRoles.some((role) => allowed.includes(role));
}

export function canAccessFinance(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Tesorero"]);
}

export function canViewStatements(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Tesorero", "Profe"]);
}

export function canAccessHealth(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Profe", "Cocina", "Medico"]);
}

export function canEditHealth(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Profe", "Medico"]);
}

export function canManageSubgroups(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Profe", "EncargadoPieza"]);
}

export function canAccessLogistics(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin", "Profe", "Tesorero", "EncargadoPieza"]);
}

export function canManageUsers(roles: RoleName[]): boolean {
  return hasAnyRole(roles, ["Admin"]);
}
