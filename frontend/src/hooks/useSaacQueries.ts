import { useQuery } from "@tanstack/react-query";
import { saacApi } from "@/lib/api";
import { cacheKeys, offlineDb } from "@/lib/db";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import type {
  AccountStatementDTO,
  EventFinancialSummaryDTO,
  ExpenseCategory,
  ExpenseListDTO,
  PendingBalancesDTO,
  TipoGrupo,
} from "@/types/saac";

/**
 * Offline-resilient React Query hooks:
 * - Online: fetches fresh data from FastAPI and refreshes Dexie cache.
 * - Offline / network error: serves the cached IndexedDB snapshot seamlessly.
 */

function useCanFetchOnline(): boolean {
  const isOnline = useAppStore((s) => s.isOnline);
  const isOfflineSession = useAuthStore((s) => s.isOfflineSession);
  return isOnline && !isOfflineSession;
}

export function useEventsQuery(enabled = true) {
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
  return useQuery<EventFinancialSummaryDTO>({
    queryKey: ["financial-summary", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.financialSummary(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getFinancialSummary(eventId!);
          await offlineDb.financialSummaries.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.financialSummaries.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.financialSummaries.get(key);
      if (cached) return cached.data;
      return {
        evento_id: eventId!,
        evento_nombre: "Modo Offline",
        costo_base: "0.00",
        total_inscriptos: 0,
        presupuesto_total_evento: "0.00",
        total_efectivo: "0.00",
        total_transferencias: "0.00",
        total_pagos_directos: "0.00",
        total_ventas_autogestion: "0.00",
        total_ofrendas_pozo: "0.00",
        total_ofrendas_asignadas: "0.00",
        total_ofrendas_sin_asignar: "0.00",
        total_recaudado_imputado: "0.00",
        saldo_pendiente_global: "0.00",
        porcentaje_ejecucion_presupuesto: "0.00",
        distribucion_estados: {},
        total_ingresos: "0.00",
        total_egresos: "0.00",
        balance_neto_caja: "0.00",
        egresos_efectivo: "0.00",
        egresos_transferencia: "0.00",
        egresos_por_categoria: {},
      };
    },
  });
}

export function useExpensesQuery(
  eventId: number | null,
  category: ExpenseCategory | "ALL",
  enabled: boolean
) {
  const isOnline = useCanFetchOnline();
  return useQuery<ExpenseListDTO>({
    queryKey: ["expenses", eventId, category],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.expenses(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.listExpenses(eventId!, category);
          if (category === "ALL") {
            await offlineDb.expenses.put({
              key,
              evento_id: eventId!,
              updated_at: new Date().toISOString(),
              data,
            });
          }
          return data;
        } catch (err) {
          const cached = await offlineDb.expenses.get(key);
          if (cached) {
            if (category === "ALL") return cached.data;
            const filtered = cached.data.items.filter(
              (item) => item.category === category
            );
            const sum = filtered.reduce(
              (acc, item) => acc + Number(item.amount || 0),
              0
            );
            return {
              ...cached.data,
              total_count: filtered.length,
              total_egresos: sum.toFixed(2),
              items: filtered,
            };
          }
          throw err;
        }
      }
      const cached = await offlineDb.expenses.get(key);
      if (!cached) {
        return {
          evento_id: eventId!,
          total_count: 0,
          total_egresos: "0.00",
          desglose_por_categoria: {},
          items: [],
        };
      }
      if (category === "ALL") return cached.data;
      const filtered = cached.data.items.filter(
        (item) => item.category === category
      );
      const sum = filtered.reduce(
        (acc, item) => acc + Number(item.amount || 0),
        0
      );
      return {
        ...cached.data,
        total_count: filtered.length,
        total_egresos: sum.toFixed(2),
        items: filtered,
      };
    },
  });
}

export function usePendingBalancesQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useCanFetchOnline();
  return useQuery<PendingBalancesDTO>({
    queryKey: ["pending-balances", eventId],
    enabled: Boolean(eventId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.pendingBalances(eventId!);
      if (isOnline) {
        try {
          const data = await saacApi.getPendingBalances(eventId!);
          await offlineDb.pendingBalances.put({
            key,
            evento_id: eventId!,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.pendingBalances.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.pendingBalances.get(key);
      return (
        cached?.data ?? {
          evento_id: eventId!,
          total_pendientes: 0,
          total_deuda_acumulada: "0.00",
          items: [],
        }
      );
    },
  });
}

export function useAccountStatementQuery(
  inscriptionId: number | null,
  enabled = true
) {
  const isOnline = useCanFetchOnline();
  const activeEventId = useAppStore((s) => s.activeEventId);
  return useQuery<AccountStatementDTO>({
    queryKey: ["statement", inscriptionId],
    enabled: Boolean(inscriptionId) && enabled,
    queryFn: async () => {
      const key = cacheKeys.accountStatement(inscriptionId!);
      if (isOnline) {
        try {
          const data = await saacApi.getInscriptionStatement(inscriptionId!);
          await offlineDb.accountStatements.put({
            key,
            evento_id: activeEventId ?? 0,
            updated_at: new Date().toISOString(),
            data,
          });
          return data;
        } catch (err) {
          const cached = await offlineDb.accountStatements.get(key);
          if (cached) return cached.data;
          throw err;
        }
      }
      const cached = await offlineDb.accountStatements.get(key);
      if (cached) return cached.data;

      // Fallback lightweight statement from cached enrollments / pending balances
      if (activeEventId) {
        const [enrSnap, pendSnap] = await Promise.all([
          offlineDb.enrollments.get(cacheKeys.enrollments(activeEventId)),
          offlineDb.pendingBalances.get(
            cacheKeys.pendingBalances(activeEventId)
          ),
        ]);
        const enr = enrSnap?.data.find((item) => item.id === inscriptionId);
        const pend = pendSnap?.data.items.find(
          (item) => item.inscripcion_id === inscriptionId
        );
        if (enr) {
          return {
            inscripcion_id: enr.id,
            evento_id: enr.evento_id,
            persona_id: enr.persona_id,
            persona_nombre:
              enr.persona?.nombre_completo ?? `Inscripción #${enr.id}`,
            persona_dni: enr.persona?.dni ?? "-",
            rol_evento: enr.rol_evento,
            tarifa_asignada: pend?.tarifa_asignada ?? enr.tarifa_asignada ?? "0.00",
            total_pagos_directos: pend?.total_pagos_directos ?? "0.00",
            total_credito_ventas: pend?.total_credito_ventas ?? "0.00",
            total_subsidio_ofrendas: pend?.total_subsidio_ofrendas ?? "0.00",
            total_acreditado: pend?.total_acreditado ?? "0.00",
            saldo_faltante: pend?.saldo_faltante ?? "0.00",
            porcentaje_cubierto: pend?.porcentaje_cubierto ?? "0.00",
            estado_pago: enr.estado_pago,
            movimientos: [],
          };
        }
      }
      throw new Error("Estado de cuenta no disponible offline todavía.");
    },
  });
}

export function useMedicalRecordsQuery(
  eventId: number | null,
  enabled: boolean
) {
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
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
  const isOnline = useCanFetchOnline();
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
