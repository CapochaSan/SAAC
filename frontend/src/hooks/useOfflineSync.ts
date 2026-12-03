import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { saacApi } from "@/lib/api";
import { cacheKeys, offlineDb } from "@/lib/db";
import {
  canAccessHealth,
  canAccessLogistics,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { TipoGrupo } from "@/types/saac";

/**
 * Hook managing "Modo Campamento Offline" (IndexedDB via Dexie.js):
 * - Snapshots critical camp rosters (Bus, Medical Records, Kitchen Summary,
 *   Insurance Roster, Subgroups, Enrollments) for 100% offline use in the field.
 * - Flushes queued offline bus check-in mutations automatically when reconnecting.
 */
export function useOfflineSync() {
  const [isSyncing, setIsSyncing] = useState(false);
  const queryClient = useQueryClient();
  const roles = useAuthStore((s) => s.roles);
  const {
    activeEventId,
    campOfflineMode,
    setCampOfflineMode,
    setLastSyncedAt,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const flushPendingMutations = useCallback(async () => {
    const pending = await offlineDb.pendingTransportMutations.toArray();
    if (pending.length === 0) {
      setPendingMutationsCount(0);
      return 0;
    }

    let synced = 0;
    for (const item of pending) {
      try {
        await saacApi.updateTransport(item.inscripcion_id, {
          viaja_ida: item.viaja_ida,
          viaja_vuelta: item.viaja_vuelta,
          check_in_ida: item.check_in_ida,
          check_in_vuelta: item.check_in_vuelta,
          observaciones: item.observaciones,
        });
        if (item.id !== undefined) {
          await offlineDb.pendingTransportMutations.delete(item.id);
        }
        synced += 1;
      } catch {
        // Keep remaining items queued until network stabilizes
        break;
      }
    }

    const remaining = await offlineDb.pendingTransportMutations.count();
    setPendingMutationsCount(remaining);
    if (synced > 0) {
      queryClient.invalidateQueries({ queryKey: ["transport"] });
      showSnackbar({
        message: `Se sincronizaron ${synced} pases de lista de colectivo pendientes.`,
        tone: "success",
      });
    }
    return synced;
  }, [queryClient, setPendingMutationsCount, showSnackbar]);

  const syncEventForOffline = useCallback(
    async (eventId: number) => {
      setIsSyncing(true);
      const now = new Date().toISOString();
      try {
        await flushPendingMutations();

        const events = await saacApi.listEvents();
        await offlineDb.events.bulkPut(events);

        const enrollmentsResp = await saacApi.listEventEnrollments(eventId, {
          limit: "500",
        });
        await offlineDb.enrollments.put({
          key: cacheKeys.enrollments(eventId),
          evento_id: eventId,
          updated_at: now,
          data: enrollmentsResp.items,
        });

        const tasks: Array<Promise<unknown>> = [];

        if (canAccessHealth(roles)) {
          tasks.push(
            saacApi.getMedicalRecords(eventId).then((data) =>
              offlineDb.medicalRecords.put({
                key: cacheKeys.medical(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            ),
            saacApi.getKitchenSummary(eventId).then((data) =>
              offlineDb.kitchenSummaries.put({
                key: cacheKeys.kitchen(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            )
          );
        }

        if (canAccessLogistics(roles)) {
          tasks.push(
            saacApi.getInsuranceRoster(eventId).then((data) =>
              offlineDb.insuranceRosters.put({
                key: cacheKeys.insurance(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            ),
            saacApi.getTransportRoster(eventId).then((data) =>
              offlineDb.transportRosters.put({
                key: cacheKeys.transport(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            )
          );
        }

        const subgroupTypes: TipoGrupo[] = [
          "EQUIPO_COMPETICION",
          "HABITACION",
          "DEVOCIONAL",
          "CUADRANTE_SERVICIO",
        ];
        for (const tipo of subgroupTypes) {
          tasks.push(
            saacApi.getSubgroups(eventId, tipo).then((data) =>
              offlineDb.subgroups.put({
                key: cacheKeys.subgroups(eventId, tipo),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            )
          );
        }

        await Promise.allSettled(tasks);
        setLastSyncedAt(now);
        setCampOfflineMode(true);
        showSnackbar({
          message:
            "Modo Campamento Offline activado: colectivo, fichas médicas y seguro guardados localmente.",
          tone: "success",
        });
      } catch (err) {
        showSnackbar({
          message:
            err instanceof Error
              ? err.message
              : "No se pudo completar la sincronización offline.",
          tone: "error",
        });
      } finally {
        setIsSyncing(false);
      }
    },
    [
      flushPendingMutations,
      roles,
      setCampOfflineMode,
      setLastSyncedAt,
      showSnackbar,
    ]
  );

  const toggleCampOfflineMode = useCallback(async () => {
    if (campOfflineMode) {
      setCampOfflineMode(false);
      showSnackbar({
        message: "Modo Campamento Offline desactivado. Usando red en tiempo real.",
        tone: "info",
      });
      return;
    }
    if (!activeEventId) {
      showSnackbar({
        message: "Seleccioná un evento antes de activar el Modo Campamento.",
        tone: "warning",
      });
      return;
    }
    await syncEventForOffline(activeEventId);
  }, [
    activeEventId,
    campOfflineMode,
    setCampOfflineMode,
    showSnackbar,
    syncEventForOffline,
  ]);

  return {
    isSyncing,
    syncEventForOffline,
    flushPendingMutations,
    toggleCampOfflineMode,
  };
}
