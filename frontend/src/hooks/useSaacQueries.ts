import { useQuery } from "@tanstack/react-query";
import { saacApi } from "@/lib/api";
import { cacheKeys, offlineDb } from "@/lib/db";
import { useAppStore } from "@/store/useAppStore";
import type { ExpenseCategory, TipoGrupo } from "@/types/saac";

/**
 * Offline-resilient React Query hooks:
 * - Online: fetches fresh data from FastAPI and refreshes Dexie cache.
 * - Offline / network error: serves the cached IndexedDB snapshot seamlessly.
 */

export function useEventsQuery(enabled = true) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["events"],
    enabled,
    queryFn: async () => {
      if (isOnline) {
        try {
          const data = await saacApi.listEvents();
          await offlineDb.events.bulkPut(data);
          return data;
        } catch (err) {
          const cached = await offlineDb.events.toArray();
          if (cached.length > 0) return cached;
          throw err;
        }
      }
      return offlineDb.events.toArray();
    },
  });
}

export function useEventEnrollmentsQuery(eventId: number | null) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["enrollments", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      if (!eventId) return [];
      const key = cacheKeys.enrollments(eventId);
      if (isOnline) {
        try {
          const res = await saacApi.listEventEnrollments(eventId, {
            limit: "500",
          });
          await offlineDb.enrollments.put({
            key,
            evento_id: eventId,
            updated_at: new Date().toISOString(),
            data: res.items,
          });
          return res.items;
        } catch (err) {
          const cached = await offlineDb.enrollments.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.enrollments.get(key);
      return cached ? cached.data : [];
    },
  });
}

export function useFinancialSummaryQuery(
  eventId: number | null,
  enabled: boolean
) {
  return useQuery({
    queryKey: ["financial-summary", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: () => saacApi.getFinancialSummary(eventId!),
  });
}

export function useExpensesQuery(
  eventId: number | null,
  category: ExpenseCategory | "ALL",
  enabled: boolean
) {
  return useQuery({
    queryKey: ["expenses", eventId, category],
    enabled: Boolean(eventId) && enabled,
    queryFn: () => saacApi.listExpenses(eventId!, category),
  });
}

export function usePendingBalancesQuery(
  eventId: number | null,
  enabled: boolean
) {
  return useQuery({
    queryKey: ["pending-balances", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: () => saacApi.getPendingBalances(eventId!),
  });
}

export function useAccountStatementQuery(
  inscriptionId: number | null,
  enabled = true
) {
  return useQuery({
    queryKey: ["statement", inscriptionId],
    enabled: Boolean(inscriptionId) && enabled,
    queryFn: () => saacApi.getInscriptionStatement(inscriptionId!),
  });
}

export function useMedicalRecordsQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["medical-records", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.medical(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getMedicalRecords(eventId!);
          await offlineDb.medicalRecords.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.medicalRecords.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.medicalRecords.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          total: 0,
          items: [],
        }
      );
    },
  });
}

export function useKitchenSummaryQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["kitchen-summary", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.kitchen(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getKitchenSummary(eventId!);
          await offlineDb.kitchenSummaries.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.kitchenSummaries.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.kitchenSummaries.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          evento_nombre: "Modo Offline",
          total_inscriptos: 0,
          total_con_restricciones_o_menu_especial: 0,
          resumen_por_categoria: {},
          participantes: [],
        }
      );
    },
  });
}

export function useSubgroupsQuery(
  eventId: number | null,
  tipoGrupo: TipoGrupo
) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["subgroups", eventId, tipoGrupo],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const key = cacheKeys.subgroups(eventId!, tipoGrupo);
      if (isOnline) {
        try {
          const data = await saacApi.getSubgroups(eventId!, tipoGrupo);
          await offlineDb.subgroups.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.subgroups.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.subgroups.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          tipo_grupo: tipoGrupo,
          total_grupos: 0,
          total_integrantes: 0,
          grupos: [],
        }
      );
    },
  });
}

export function useTransportRosterQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["transport", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.transport(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getTransportRoster(eventId!);
          await offlineDb.transportRosters.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.transportRosters.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.transportRosters.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          total_inscriptos: 0,
          total_viaja_ida: 0,
          total_viaja_vuelta: 0,
          total_check_in_ida: 0,
          total_check_in_vuelta: 0,
          participantes: [],
        }
      );
    },
  });
}

export function useInsuranceRosterQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useAppStore((s) => s.isOnline);
  return useQuery({
    queryKey: ["insurance", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.insurance(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getInsuranceRoster(eventId!);
          await offlineDb.insuranceRosters.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.insuranceRosters.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.insuranceRosters.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          evento_nombre: "Modo Offline",
          fecha_inicio: "",
          fecha_fin: "",
          total_asegurados: 0,
          filas: [],
        }
      );
    },
  });
}
