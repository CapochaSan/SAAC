import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  offlineDb,
  type OfflineEnrollmentAttendancePayload,
  type OfflineEnrollmentCreatePayload,
  type OfflineEnrollmentUpdatePayload,
  type OfflineExpensePayload,
  type OfflineMedicalUpdatePayload,
  type OfflineOfferingPayload,
  type OfflinePaymentPayload,
  type OfflineSalesCreditPayload,
} from "@/lib/db";
import {
  canAccessFinance,
  canAccessHealth,
  canAccessLogistics,
} from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { OFFLINE_SESSION_TOKEN, useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { TipoGrupo } from "@/types/saac";

/**
 * Hook managing "Modo Campamento Offline" (IndexedDB via Dexie.js):
 * - Snapshots ALL event data (Finances, Expenses, Pending Balances, Campers/Enrollments,
 *   Bus Roster, Medical Records, Kitchen Summary, Insurance Roster, Subgroups).
 * - Flushes queued offline mutations (Bus check-ins, Payments, Sales Credits, Offerings,
 *   Expenses, Camper creates/edits/attendance, Medical updates) automatically on reconnect.
 */
export function useOfflineSync() {
  const [isSyncing, setIsSyncing] = useState(false);
  const queryClient = useQueryClient();
  const roles = useEffectiveRoles();
  const {
    activeEventId,
    campOfflineMode,
    setCampOfflineMode,
    setLastSyncedAt,
    setPendingMutationsCount,
  } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const flushPendingMutations = useCallback(async () => {
    const { isOfflineSession, token } = useAuthStore.getState();
    const totalPending = await getTotalPendingMutationsCount();
    setPendingMutationsCount(totalPending);
    if (totalPending === 0) {
      return 0;
    }

    if (isOfflineSession || !token || token === OFFLINE_SESSION_TOKEN) {
      showSnackbar({
        message: `Tenés ${totalPending} cambio(s) guardados sin conexión. Iniciá sesión cuando tengas señal para sincronizarlos.`,
        tone: "info",
      });
      return 0;
    }

    const [pendingTransport, pendingActions] = await Promise.all([
      offlineDb.pendingTransportMutations.toArray(),
      offlineDb.pendingOfflineActions.orderBy("id").toArray(),
    ]);

    let synced = 0;

    // 1. Flush queued bus check-in mutations (coalesced per inscripcion_id)
    const latestTransportByInscription = new Map<
      number,
      { ids: number[]; item: (typeof pendingTransport)[number] }
    >();
    for (const item of pendingTransport) {
      const existing = latestTransportByInscription.get(item.inscripcion_id);
      if (existing) {
        if (item.id !== undefined) existing.ids.push(item.id);
        existing.item = item;
      } else {
        latestTransportByInscription.set(item.inscripcion_id, {
          ids: item.id !== undefined ? [item.id] : [],
          item,
        });
      }
    }

    for (const { ids, item } of latestTransportByInscription.values()) {
      try {
        await saacApi.updateTransport(item.inscripcion_id, {
          viaja_ida: item.viaja_ida,
          viaja_vuelta: item.viaja_vuelta,
          check_in_ida: item.check_in_ida,
          check_in_vuelta: item.check_in_vuelta,
          observaciones: item.observaciones,
        });
        if (ids.length > 0) {
          await offlineDb.pendingTransportMutations.bulkDelete(ids);
        }
        synced += 1;
      } catch {
        // Keep remaining items queued until network stabilizes
        break;
      }
    }

    // 2. Flush queued Finance / Campers / Medical mutations in FIFO order
    for (const action of pendingActions) {
      try {
        switch (action.type) {
          case "PAYMENT": {
            const p = action.payload as OfflinePaymentPayload;
            await saacApi.createPayment(p);
            break;
          }
          case "SALES_CREDIT": {
            const p = action.payload as OfflineSalesCreditPayload;
            await saacApi.createSalesCredit(p);
            break;
          }
          case "OFFERING": {
            const p = action.payload as OfflineOfferingPayload;
            await saacApi.assignOffering(p);
            break;
          }
          case "EXPENSE": {
            const p = action.payload as OfflineExpensePayload;
            await saacApi.createExpense(p.event_id, {
              amount: p.amount,
              concept: p.concept,
              category: p.category,
              payment_method: p.payment_method,
              date: p.date,
              receipt_url: p.receipt_url,
            });
            break;
          }
          case "ENROLLMENT_CREATE": {
            const p = action.payload as OfflineEnrollmentCreatePayload;
            await saacApi.createEnrollment(p);
            break;
          }
          case "ENROLLMENT_UPDATE": {
            const p = action.payload as OfflineEnrollmentUpdatePayload;
            await saacApi.updateEnrollment(p.enrollment_id, p.data);
            break;
          }
          case "ENROLLMENT_ATTENDANCE": {
            const p = action.payload as OfflineEnrollmentAttendancePayload;
            await saacApi.toggleEnrollmentAttendance(p.enrollment_id, p.asiste);
            break;
          }
          case "MEDICAL_UPDATE": {
            const p = action.payload as OfflineMedicalUpdatePayload;
            await saacApi.updateMedicalRecord(p.inscription_id, p.data);
            break;
          }
        }
        if (action.id !== undefined) {
          await offlineDb.pendingOfflineActions.delete(action.id);
        }
        synced += 1;
      } catch {
        // Stop on network failure so order is preserved
        break;
      }
    }

    const remaining = await getTotalPendingMutationsCount();
    setPendingMutationsCount(remaining);
    if (synced > 0) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["transport"] }),
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
        queryClient.invalidateQueries({ queryKey: ["financial-summary"] }),
        queryClient.invalidateQueries({ queryKey: ["expenses"] }),
        queryClient.invalidateQueries({ queryKey: ["pending-balances"] }),
        queryClient.invalidateQueries({ queryKey: ["statement"] }),
        queryClient.invalidateQueries({ queryKey: ["medical-records"] }),
        queryClient.invalidateQueries({ queryKey: ["kitchen-summary"] }),
      ]);
      showSnackbar({
        message: `Se sincronizaron ${synced} cambios guardados sin conexión.`,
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

        if (canAccessFinance(roles)) {
          tasks.push(
            saacApi.getFinancialSummary(eventId).then((data) =>
              offlineDb.financialSummaries.put({
                key: cacheKeys.financialSummary(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            ),
            saacApi.listExpenses(eventId, "ALL").then((data) =>
              offlineDb.expenses.put({
                key: cacheKeys.expenses(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            ),
            saacApi.getPendingBalances(eventId).then((data) =>
              offlineDb.pendingBalances.put({
                key: cacheKeys.pendingBalances(eventId),
                evento_id: eventId,
                updated_at: now,
                data,
              })
            )
          );
        }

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
            "Modo Campamento Offline activado: finanzas, campamentistas, grupos, colectivo y salud guardados localmente.",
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
