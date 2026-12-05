import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bus,
  Check,
  CheckCircle2,
  CloudUpload,
  FileText,
  XCircle,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useTransportRosterQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import {
  cacheKeys,
  getTotalPendingMutationsCount,
  isLikelyNetworkError,
  offlineDb,
  upsertPendingTransportMutation,
} from "@/lib/db";
import { formatDNI } from "@/lib/format";
import { canAccessLogistics, canManageSubgroups, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { TransportParticipantDTO, TransportRosterDTO } from "@/types/saac";

type TransportFilter =
  | "ALL"
  | "IDA_VIAJA"
  | "IDA_PENDIENTE"
  | "VUELTA_VIAJA"
  | "VUELTA_PENDIENTE";

type SwipeLeg = "IDA" | "VUELTA";

interface TransportPayload {
  viaja_ida: boolean;
  viaja_vuelta: boolean;
  check_in_ida: boolean;
  check_in_vuelta: boolean;
  observaciones?: string | null;
}

const SWIPE_THRESHOLD_PX = 68;
const SWIPE_MAX_OFFSET_PX = 116;
const SYNC_DEBOUNCE_MS = 800;
const MAX_CONCURRENT_REQUESTS = 2;

interface SwipeableBusCardProps {
  participant: TransportParticipantDTO;
  swipeLeg: SwipeLeg;
  canEdit: boolean;
  isSyncingItem: boolean;
  onSwipeConfirm: (p: TransportParticipantDTO) => void;
  onSwipeNotBoarded: (p: TransportParticipantDTO) => void;
  onToggleIda: (p: TransportParticipantDTO) => void;
  onToggleVuelta: (p: TransportParticipantDTO) => void;
}

function SwipeableBusCard({
  participant: p,
  swipeLeg,
  canEdit,
  isSyncingItem,
  onSwipeConfirm,
  onSwipeNotBoarded,
  onToggleIda,
  onToggleVuelta,
}: SwipeableBusCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const touchRef = useRef<{
    startX: number;
    startY: number;
    locked: "horizontal" | "vertical" | null;
    vibrated: boolean;
    lastDx: number;
  }>({
    startX: 0,
    startY: 0,
    locked: null,
    vibrated: false,
    lastDx: 0,
  });

  const canSwipeActiveLeg =
    canEdit && (swipeLeg === "IDA" ? p.viaja_ida : p.viaja_vuelta);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (!canSwipeActiveLeg || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      locked: null,
      vibrated: false,
      lastDx: 0,
    };
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (!canSwipeActiveLeg || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchRef.current.startX;
    const dy = t.clientY - touchRef.current.startY;

    if (touchRef.current.locked === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        touchRef.current.locked = "horizontal";
        setDragging(true);
      } else {
        touchRef.current.locked = "vertical";
        return;
      }
    }

    if (touchRef.current.locked !== "horizontal") return;

    const clamped = Math.max(
      -SWIPE_MAX_OFFSET_PX,
      Math.min(SWIPE_MAX_OFFSET_PX, dx)
    );
    touchRef.current.lastDx = clamped;
    setOffsetX(clamped);

    if (
      Math.abs(clamped) >= SWIPE_THRESHOLD_PX &&
      !touchRef.current.vibrated
    ) {
      touchRef.current.vibrated = true;
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore browsers blocking vibration
        }
      }
    } else if (Math.abs(clamped) < SWIPE_THRESHOLD_PX - 12) {
      touchRef.current.vibrated = false;
    }
  };

  const finishSwipe = () => {
    if (touchRef.current.locked === "horizontal") {
      const finalDx = touchRef.current.lastDx;
      if (finalDx >= SWIPE_THRESHOLD_PX) {
        onSwipeConfirm(p);
      } else if (finalDx <= -SWIPE_THRESHOLD_PX) {
        onSwipeNotBoarded(p);
      }
    }
    touchRef.current.locked = null;
    touchRef.current.lastDx = 0;
    setDragging(false);
    setOffsetX(0);
  };

  const activeLegBoarded =
    swipeLeg === "IDA" ? p.check_in_ida : p.check_in_vuelta;
  const swipeReadyRight = offsetX >= SWIPE_THRESHOLD_PX;
  const swipeReadyLeft = offsetX <= -SWIPE_THRESHOLD_PX;

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Directional Swipe Backdrop */}
      {offsetX !== 0 && (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 flex items-center justify-between rounded-2xl px-5 transition-colors",
            offsetX > 0
              ? swipeReadyRight
                ? "bg-emerald-600 text-white"
                : "bg-emerald-500/85 text-white"
              : swipeReadyLeft
              ? "bg-terracotta-600 text-white"
              : "bg-amber-600/85 text-white"
          )}
        >
          <div
            className={cn(
              "flex items-center gap-2 text-xs font-extrabold transition-opacity",
              offsetX > 0 ? "opacity-100" : "opacity-0"
            )}
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>
              {swipeReadyRight
                ? `Soltá: Subido (${swipeLeg})`
                : `Confirmar ${swipeLeg}`}
            </span>
          </div>
          <div
            className={cn(
              "flex items-center gap-2 text-xs font-extrabold transition-opacity",
              offsetX < 0 ? "opacity-100" : "opacity-0"
            )}
          >
            <span>
              {swipeReadyLeft
                ? `Soltá: No subido (${swipeLeg})`
                : `Marcar no subido (${swipeLeg})`}
            </span>
            <XCircle className="h-5 w-5" />
          </div>
        </div>
      )}

      {/* Draggable Foreground Card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishSwipe}
        onTouchCancel={finishSwipe}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          touchAction: "pan-y",
        }}
        className={cn(
          "relative z-10 will-change-transform",
          !dragging && "transition-transform duration-200 ease-out"
        )}
      >
        <Card
          className={cn(
            "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
            activeLegBoarded &&
              "border-emerald-200/90 dark:border-emerald-900/60"
          )}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                {p.nombre_completo}
              </p>
              <StatusBadge label={p.rol_evento} variant="neutral" />
              {isSyncingItem && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                  Guardando
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              DNI {formatDNI(p.dni)}
              {p.tutor_telefono ? ` · Tutor: ${p.tutor_telefono}` : ""}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button
              type="button"
              disabled={!canEdit || !p.viaja_ida}
              title={
                !p.viaja_ida
                  ? "Marcado como No viaja en la ida (modificalo en su tarjeta de Campamentistas)"
                  : undefined
              }
              onClick={() => onToggleIda(p)}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
                !p.viaja_ida
                  ? "cursor-not-allowed border-stone-200 bg-surface-subtle text-stone-400 opacity-65 dark:border-stone-800 dark:bg-surface-darkSubtle"
                  : p.check_in_ida
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-pine-200 bg-pine-50 text-pine-800 hover:bg-pine-100 dark:border-pine-900 dark:bg-pine-900/40 dark:text-pine-200"
              )}
            >
              <CheckCircle2 className="h-4 w-4" />
              {!p.viaja_ida
                ? "IDA · No viaja"
                : p.check_in_ida
                ? "IDA · Subió"
                : "IDA · No subió"}
            </button>

            <button
              type="button"
              disabled={!canEdit || !p.viaja_vuelta}
              title={
                !p.viaja_vuelta
                  ? "Marcado como No viaja en la vuelta (modificalo en su tarjeta de Campamentistas)"
                  : undefined
              }
              onClick={() => onToggleVuelta(p)}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
                !p.viaja_vuelta
                  ? "cursor-not-allowed border-stone-200 bg-surface-subtle text-stone-400 opacity-65 dark:border-stone-800 dark:bg-surface-darkSubtle"
                  : p.check_in_vuelta
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-terracotta-100 bg-terracotta-50 text-terracotta-600 hover:bg-terracotta-100 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300"
              )}
            >
              <CheckCircle2 className="h-4 w-4" />
              {!p.viaja_vuelta
                ? "VUELTA · No viaja"
                : p.check_in_vuelta
                ? "VUELTA · Subió"
                : "VUELTA · No subió"}
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function TransportPage() {
  const roles = useEffectiveRoles();
  const canView = canAccessLogistics(roles);
  const canEditTransport = canManageSubgroups(roles);

  const { activeEventId, isOnline, setPendingMutationsCount } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<TransportFilter>("ALL");
  const [swipeLeg, setSwipeLeg] = useState<SwipeLeg>("IDA");
  const [downloading, setDownloading] = useState(false);

  // Track participants currently pending debounced save or in-flight PUT
  const [syncingIds, setSyncingIds] = useState<Set<number>>(() => new Set());
  const [justSaved, setJustSaved] = useState(false);

  const debounceTimersRef = useRef<
    Map<
      number,
      {
        timer: ReturnType<typeof setTimeout>;
        eventId: number;
        payload: TransportPayload;
      }
    >
  >(new Map());
  const sendQueueRef = useRef<
    Array<{
      inscriptionId: number;
      eventId: number;
      payload: TransportPayload;
    }>
  >([]);
  const activeWorkersRef = useRef(0);
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const { data: transport } = useTransportRosterQuery(activeEventId, canView);

  const markIdSyncing = useCallback((inscriptionId: number, active: boolean) => {
    setSyncingIds((prev) => {
      const next = new Set(prev);
      if (active) {
        next.add(inscriptionId);
      } else {
        next.delete(inscriptionId);
      }
      return next;
    });
  }, []);

  const persistOfflineMutation = useCallback(
    async (
      eventId: number,
      inscriptionId: number,
      payload: TransportPayload
    ) => {
      await upsertPendingTransportMutation({
        inscripcion_id: inscriptionId,
        evento_id: eventId,
        viaja_ida: payload.viaja_ida,
        viaja_vuelta: payload.viaja_vuelta,
        check_in_ida: payload.check_in_ida,
        check_in_vuelta: payload.check_in_vuelta,
        observaciones: payload.observaciones,
        queued_at: new Date().toISOString(),
      });
      setPendingMutationsCount(await getTotalPendingMutationsCount());
    },
    [setPendingMutationsCount]
  );

  const drainSendQueue = useCallback(() => {
    while (
      activeWorkersRef.current < MAX_CONCURRENT_REQUESTS &&
      sendQueueRef.current.length > 0
    ) {
      const job = sendQueueRef.current.shift()!;
      activeWorkersRef.current += 1;

      (async () => {
        try {
          if (!isOnlineRef.current) {
            await persistOfflineMutation(
              job.eventId,
              job.inscriptionId,
              job.payload
            );
          } else {
            await saacApi.updateTransport(job.inscriptionId, job.payload);
          }
        } catch (err) {
          if (isLikelyNetworkError(err)) {
            await persistOfflineMutation(
              job.eventId,
              job.inscriptionId,
              job.payload
            );
          } else {
            showSnackbar({
              message:
                err instanceof Error
                  ? err.message
                  : "Error guardando asistencia de colectivo.",
              tone: "error",
            });
          }
        } finally {
          activeWorkersRef.current -= 1;
          // Only clear syncing indicator if no newer debounced/queued job exists for this participant
          const hasNewer =
            debounceTimersRef.current.has(job.inscriptionId) ||
            sendQueueRef.current.some(
              (queued) => queued.inscriptionId === job.inscriptionId
            );
          if (!hasNewer) {
            markIdSyncing(job.inscriptionId, false);
          }
          if (
            activeWorkersRef.current === 0 &&
            sendQueueRef.current.length === 0 &&
            debounceTimersRef.current.size === 0
          ) {
            setJustSaved(true);
            window.setTimeout(() => setJustSaved(false), 2200);
          }
          drainSendQueue();
        }
      })();
    }
  }, [markIdSyncing, persistOfflineMutation, showSnackbar]);

  const enqueueBackgroundSave = useCallback(
    (eventId: number, inscriptionId: number, payload: TransportPayload) => {
      // Replace any waiting queued item for the same participant so only final state is sent
      const idx = sendQueueRef.current.findIndex(
        (item) => item.inscriptionId === inscriptionId
      );
      if (idx >= 0) {
        sendQueueRef.current[idx] = { inscriptionId, eventId, payload };
      } else {
        sendQueueRef.current.push({ inscriptionId, eventId, payload });
      }
      drainSendQueue();
    },
    [drainSendQueue]
  );

  // Flush any pending debounced saves immediately on page hide or unmount
  const flushDebouncedNow = useCallback(() => {
    const entries = Array.from(debounceTimersRef.current.entries());
    if (entries.length === 0) return;
    debounceTimersRef.current.clear();
    for (const [inscriptionId, entry] of entries) {
      clearTimeout(entry.timer);
      enqueueBackgroundSave(entry.eventId, inscriptionId, entry.payload);
    }
  }, [enqueueBackgroundSave]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        flushDebouncedNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      flushDebouncedNow();
    };
  }, [flushDebouncedNow]);

  const filteredBus = useMemo(() => {
    const list = transport?.participantes ?? [];
    const q = debouncedSearch.trim().toLowerCase();
    return list.filter((p) => {
      if (filter === "IDA_VIAJA" && !p.viaja_ida) return false;
      if (filter === "IDA_PENDIENTE" && (!p.viaja_ida || p.check_in_ida)) {
        return false;
      }
      if (filter === "VUELTA_VIAJA" && !p.viaja_vuelta) return false;
      if (
        filter === "VUELTA_PENDIENTE" &&
        (!p.viaja_vuelta || p.check_in_vuelta)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.nombre_completo.toLowerCase().includes(q) || p.dni.includes(q)
      );
    });
  }, [debouncedSearch, filter, transport?.participantes]);

  /**
   * Instant optimistic state update + IndexedDB cache write + debounced async DB sync.
   * Keeps mobile swiping / tapping at 60fps even on slow backends.
   */
  const scheduleTransportUpdate = useCallback(
    (
      participant: TransportParticipantDTO,
      nextState: {
        viaja_ida: boolean;
        viaja_vuelta: boolean;
        check_in_ida: boolean;
        check_in_vuelta: boolean;
      }
    ) => {
      if (!activeEventId || !canEditTransport) return;

      const payload: TransportPayload = {
        ...nextState,
        observaciones: participant.observaciones,
      };

      // 1. Immediate optimistic UI update (0 ms latency, no full roster refetch)
      const applyRosterPatch = (
        roster: TransportRosterDTO
      ): TransportRosterDTO => {
        const updatedList = roster.participantes.map((item) =>
          item.inscripcion_id === participant.inscripcion_id
            ? { ...item, ...nextState }
            : item
        );
        return {
          ...roster,
          total_viaja_ida: updatedList.filter((p) => p.viaja_ida).length,
          total_viaja_vuelta: updatedList.filter((p) => p.viaja_vuelta).length,
          total_check_in_ida: updatedList.filter((p) => p.check_in_ida).length,
          total_check_in_vuelta: updatedList.filter((p) => p.check_in_vuelta)
            .length,
          participantes: updatedList,
        };
      };

      queryClient.setQueryData<TransportRosterDTO>(
        ["transport", activeEventId],
        (prev) => (prev ? applyRosterPatch(prev) : prev)
      );

      // 2. Persist optimistic snapshot to IndexedDB asynchronously (never blocks UI)
      const cacheKey = cacheKeys.transport(activeEventId);
      offlineDb.transportRosters
        .get(cacheKey)
        .then((cached) => {
          if (!cached) return;
          const updatedRoster = applyRosterPatch(cached.data);
          return offlineDb.transportRosters.put({
            ...cached,
            updated_at: new Date().toISOString(),
            data: updatedRoster,
          });
        })
        .catch(() => {});

      // 3. Offline: queue immediately into IndexedDB (coalesced per participant)
      if (!isOnlineRef.current) {
        persistOfflineMutation(
          activeEventId,
          participant.inscripcion_id,
          payload
        ).catch(() => {});
        return;
      }

      // 4. Online: debounce 800ms per participant, then sync asynchronously in background
      markIdSyncing(participant.inscripcion_id, true);
      setJustSaved(false);

      const prevTimer = debounceTimersRef.current.get(
        participant.inscripcion_id
      );
      if (prevTimer) {
        clearTimeout(prevTimer.timer);
      }

      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(participant.inscripcion_id);
        enqueueBackgroundSave(
          activeEventId,
          participant.inscripcion_id,
          payload
        );
      }, SYNC_DEBOUNCE_MS);

      debounceTimersRef.current.set(participant.inscripcion_id, {
        timer,
        eventId: activeEventId,
        payload,
      });
    },
    [
      activeEventId,
      canEditTransport,
      enqueueBackgroundSave,
      markIdSyncing,
      persistOfflineMutation,
      queryClient,
    ]
  );

  const handleFilterChange = (nextFilter: TransportFilter) => {
    setFilter(nextFilter);
    if (nextFilter === "IDA_VIAJA" || nextFilter === "IDA_PENDIENTE") {
      setSwipeLeg("IDA");
    } else if (
      nextFilter === "VUELTA_VIAJA" ||
      nextFilter === "VUELTA_PENDIENTE"
    ) {
      setSwipeLeg("VUELTA");
    }
  };

  const handleSwipeConfirm = useCallback(
    (p: TransportParticipantDTO) => {
      if (swipeLeg === "IDA") {
        if (!p.viaja_ida) return;
        scheduleTransportUpdate(p, {
          viaja_ida: p.viaja_ida,
          viaja_vuelta: p.viaja_vuelta,
          check_in_ida: true,
          check_in_vuelta: p.check_in_vuelta,
        });
      } else {
        if (!p.viaja_vuelta) return;
        scheduleTransportUpdate(p, {
          viaja_ida: p.viaja_ida,
          viaja_vuelta: p.viaja_vuelta,
          check_in_ida: p.check_in_ida,
          check_in_vuelta: true,
        });
      }
    },
    [scheduleTransportUpdate, swipeLeg]
  );

  const handleSwipeNotBoarded = useCallback(
    (p: TransportParticipantDTO) => {
      if (swipeLeg === "IDA") {
        if (!p.viaja_ida) return;
        scheduleTransportUpdate(p, {
          viaja_ida: p.viaja_ida,
          viaja_vuelta: p.viaja_vuelta,
          check_in_ida: false,
          check_in_vuelta: p.check_in_vuelta,
        });
      } else {
        if (!p.viaja_vuelta) return;
        scheduleTransportUpdate(p, {
          viaja_ida: p.viaja_ida,
          viaja_vuelta: p.viaja_vuelta,
          check_in_ida: p.check_in_ida,
          check_in_vuelta: false,
        });
      }
    },
    [scheduleTransportUpdate, swipeLeg]
  );

  const handleToggleIda = useCallback(
    (p: TransportParticipantDTO) => {
      if (!p.viaja_ida) return;
      const nextCheck = !p.check_in_ida;
      scheduleTransportUpdate(p, {
        viaja_ida: p.viaja_ida,
        viaja_vuelta: p.viaja_vuelta,
        check_in_ida: nextCheck,
        check_in_vuelta: p.check_in_vuelta,
      });
    },
    [scheduleTransportUpdate]
  );

  const handleToggleVuelta = useCallback(
    (p: TransportParticipantDTO) => {
      if (!p.viaja_vuelta) return;
      const nextCheck = !p.check_in_vuelta;
      scheduleTransportUpdate(p, {
        viaja_ida: p.viaja_ida,
        viaja_vuelta: p.viaja_vuelta,
        check_in_ida: p.check_in_ida,
        check_in_vuelta: nextCheck,
      });
    },
    [scheduleTransportUpdate]
  );

  const handleDownloadBusPDF = async () => {
    if (!activeEventId) return;
    setDownloading(true);
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: "transport",
        format: "pdf",
      });
      showSnackbar({
        message: "Planilla oficial del Colectivo (PDF) descargada.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo descargar la lista del colectivo.",
        tone: "error",
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
              <Bus className="h-5 w-5 text-pine-600 dark:text-pine-400" />
              Colectivo y Logística de Viaje
            </h2>
            {syncingIds.size > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <CloudUpload className="h-3.5 w-3.5 animate-pulse" />
                Sincronizando {syncingIds.size} en segundo plano...
              </span>
            )}
            {syncingIds.size === 0 && justSaved && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Todo guardado
              </span>
            )}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Pase de lista rápido (Tramo IDA / VUELTA) — funciona incluso sin
            conexión
          </p>
        </div>

        <button
          type="button"
          disabled={downloading || !activeEventId}
          onClick={handleDownloadBusPDF}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-pine-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
        >
          <FileText className="h-4 w-4" />
          {downloading
            ? "Generando PDF..."
            : "Descargar Lista para el Colectivo"}
        </button>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <p className="text-[11px] font-semibold text-stone-500">Viajan IDA</p>
          <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
            {transport?.total_viaja_ida ?? 0}
          </p>
        </Card>
        <Card className="border-emerald-200/80 dark:border-emerald-900/60">
          <p className="text-[11px] font-semibold text-stone-500">
            Abordaron IDA
          </p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {transport?.total_check_in_ida ?? 0} /{" "}
            {transport?.total_viaja_ida ?? 0}
          </p>
        </Card>
        <Card>
          <p className="text-[11px] font-semibold text-stone-500">
            Viajan VUELTA
          </p>
          <p className="mt-1 text-xl font-extrabold text-stone-900 dark:text-stone-100">
            {transport?.total_viaja_vuelta ?? 0}
          </p>
        </Card>
        <Card className="border-terracotta-200/80 dark:border-orange-900/60">
          <p className="text-[11px] font-semibold text-stone-500">
            Abordaron VUELTA
          </p>
          <p className="mt-1 text-xl font-extrabold text-terracotta-600 dark:text-orange-400">
            {transport?.total_check_in_vuelta ?? 0} /{" "}
            {transport?.total_viaja_vuelta ?? 0}
          </p>
        </Card>
      </div>

      {/* Filter, Swipe Leg & Search Bar */}
      <Card className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL" as const, label: "Todos" },
              { id: "IDA_VIAJA" as const, label: "Anotados IDA" },
              { id: "IDA_PENDIENTE" as const, label: "Sin subir (IDA)" },
              { id: "VUELTA_VIAJA" as const, label: "Anotados VUELTA" },
              { id: "VUELTA_PENDIENTE" as const, label: "Sin subir (VUELTA)" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleFilterChange(opt.id)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-bold transition",
                  filter === opt.id
                    ? "border-pine-600 bg-pine-600 text-white"
                    : "border-stone-200 bg-surface-subtle text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <SearchInput
            value={search}
            onChange={setSearch}
            onDebouncedChange={setDebouncedSearch}
            placeholder="Buscar pasajero por nombre o DNI..."
            className="lg:max-w-xs"
          />
        </div>

        {/* Mobile Swipe Mode Control + Hint */}
        {canEditTransport && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-surface-subtle px-3 py-2 dark:border-stone-800 dark:bg-surface-darkSubtle">
            <p className="text-[11px] text-stone-600 dark:text-stone-300">
              En celular: deslizá{" "}
              <strong className="text-emerald-700 dark:text-emerald-400">
                → derecha
              </strong>{" "}
              para confirmar subido ·{" "}
              <strong className="text-terracotta-600 dark:text-orange-400">
                ← izquierda
              </strong>{" "}
              para marcar no subido.
            </p>
            <div className="inline-flex items-center gap-1 rounded-lg bg-surface-light p-0.5 text-[11px] font-bold shadow-sm dark:bg-surface-dark">
              <span className="px-2 text-stone-500">Deslizar:</span>
              {(["IDA", "VUELTA"] as const).map((leg) => (
                <button
                  key={leg}
                  type="button"
                  onClick={() => setSwipeLeg(leg)}
                  className={cn(
                    "rounded-md px-2.5 py-1 transition",
                    swipeLeg === leg
                      ? "bg-pine-600 text-white"
                      : "text-stone-600 hover:text-stone-900 dark:text-stone-300"
                  )}
                >
                  {leg}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Tactile Swipeable Bus Check-In List */}
      <div className="space-y-2.5">
        {filteredBus.length === 0 ? (
          <Card className="py-10 text-center text-sm text-stone-500">
            No hay pasajeros para los filtros seleccionados.
          </Card>
        ) : (
          filteredBus.map((p) => (
            <SwipeableBusCard
              key={p.inscripcion_id}
              participant={p}
              swipeLeg={swipeLeg}
              canEdit={canEditTransport}
              isSyncingItem={syncingIds.has(p.inscripcion_id)}
              onSwipeConfirm={handleSwipeConfirm}
              onSwipeNotBoarded={handleSwipeNotBoarded}
              onToggleIda={handleToggleIda}
              onToggleVuelta={handleToggleVuelta}
            />
          ))
        )}
      </div>
    </div>
  );
}
