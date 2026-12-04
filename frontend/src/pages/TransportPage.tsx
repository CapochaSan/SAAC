import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bus, CheckCircle2, FileText } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useTransportRosterQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { cacheKeys, offlineDb } from "@/lib/db";
import { formatDNI } from "@/lib/format";
import { canAccessLogistics, canManageSubgroups, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { TransportParticipantDTO } from "@/types/saac";

type TransportFilter =
  | "ALL"
  | "IDA_VIAJA"
  | "IDA_PENDIENTE"
  | "VUELTA_VIAJA"
  | "VUELTA_PENDIENTE";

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
  const [downloading, setDownloading] = useState(false);

  const { data: transport } = useTransportRosterQuery(activeEventId, canView);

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

  const applyTransportUpdate = async (
    participant: TransportParticipantDTO,
    nextState: {
      viaja_ida: boolean;
      viaja_vuelta: boolean;
      check_in_ida: boolean;
      check_in_vuelta: boolean;
    },
    previousState: {
      viaja_ida: boolean;
      viaja_vuelta: boolean;
      check_in_ida: boolean;
      check_in_vuelta: boolean;
    },
    actionLabel: string
  ) => {
    if (!activeEventId || !canEditTransport) return;

    const persistToOfflineCache = async (stateToSave: typeof nextState) => {
      const key = cacheKeys.transport(activeEventId);
      const cached = await offlineDb.transportRosters.get(key);
      if (cached) {
        const updatedList = cached.data.participantes.map((item) =>
          item.inscripcion_id === participant.inscripcion_id
            ? { ...item, ...stateToSave }
            : item
        );
        const updatedRoster = {
          ...cached.data,
          total_viaja_ida: updatedList.filter((p) => p.viaja_ida).length,
          total_viaja_vuelta: updatedList.filter((p) => p.viaja_vuelta).length,
          total_check_in_ida: updatedList.filter((p) => p.check_in_ida).length,
          total_check_in_vuelta: updatedList.filter((p) => p.check_in_vuelta)
            .length,
          participantes: updatedList,
        };
        await offlineDb.transportRosters.put({
          ...cached,
          updated_at: new Date().toISOString(),
          data: updatedRoster,
        });
        queryClient.setQueryData(["transport", activeEventId], updatedRoster);
      }
    };

    if (!isOnline) {
      await offlineDb.pendingTransportMutations.add({
        inscripcion_id: participant.inscripcion_id,
        evento_id: activeEventId,
        ...nextState,
        observaciones: participant.observaciones,
        queued_at: new Date().toISOString(),
      });
      await persistToOfflineCache(nextState);
      setPendingMutationsCount(await offlineDb.pendingTransportMutations.count());
      showSnackbar({
        message: `${actionLabel} guardado offline (se sincronizará al volver la señal).`,
        tone: "warning",
      });
      return;
    }

    try {
      await saacApi.updateTransport(participant.inscripcion_id, {
        ...nextState,
        observaciones: participant.observaciones,
      });
      await queryClient.invalidateQueries({
        queryKey: ["transport", activeEventId],
      });
      showSnackbar({
        message: `${actionLabel}: ${participant.nombre_completo}`,
        tone: "success",
        onUndo: async () => {
          await saacApi.updateTransport(participant.inscripcion_id, {
            ...previousState,
            observaciones: participant.observaciones,
          });
          await queryClient.invalidateQueries({
            queryKey: ["transport", activeEventId],
          });
        },
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error actualizando asistencia de colectivo.",
        tone: "error",
      });
    }
  };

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
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            <Bus className="h-5 w-5 text-pine-600 dark:text-pine-400" />
            Colectivo y Logística de Viaje
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Pase de lista rápido (Tramo IDA / VUELTA) — funciona incluso sin conexión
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

      {/* Filter & Search Bar */}
      <Card className="space-y-2.5">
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
                onClick={() => setFilter(opt.id)}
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
        <p className="text-[11px] text-stone-500 dark:text-stone-400">
          Usá <strong>Sin subir (IDA / VUELTA)</strong> para ver rápidamente
          quiénes están anotados para viajar pero todavía no confirmaron que
          subieron al colectivo.
        </p>
      </Card>

      {/* Tactile Bus Check-In List */}
      <div className="space-y-2.5">
        {filteredBus.length === 0 ? (
          <Card className="py-10 text-center text-sm text-stone-500">
            No hay pasajeros para los filtros seleccionados.
          </Card>
        ) : (
          filteredBus.map((p) => (
            <Card
              key={p.inscripcion_id}
              className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                    {p.nombre_completo}
                  </p>
                  <StatusBadge label={p.rol_evento} variant="neutral" />
                </div>
                <p className="mt-0.5 text-xs text-stone-500">
                  DNI {formatDNI(p.dni)}
                  {p.tutor_telefono ? ` · Tutor: ${p.tutor_telefono}` : ""}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex">
                <button
                  type="button"
                  disabled={!canEditTransport}
                  onClick={() => {
                    const prev = {
                      viaja_ida: p.viaja_ida,
                      viaja_vuelta: p.viaja_vuelta,
                      check_in_ida: p.check_in_ida,
                      check_in_vuelta: p.check_in_vuelta,
                    };
                    const nextCheck = !p.check_in_ida;
                    applyTransportUpdate(
                      p,
                      {
                        ...prev,
                        viaja_ida: nextCheck ? true : p.viaja_ida,
                        check_in_ida: nextCheck,
                      },
                      prev,
                      nextCheck ? "Check-in IDA OK" : "Check-in IDA quitado"
                    );
                  }}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
                    p.check_in_ida
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : p.viaja_ida
                      ? "border-pine-200 bg-pine-50 text-pine-800 hover:bg-pine-100 dark:border-pine-900 dark:bg-pine-900/40 dark:text-pine-200"
                      : "border-stone-200 bg-surface-subtle text-stone-400 dark:border-stone-800 dark:bg-surface-darkSubtle"
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {p.check_in_ida
                    ? "IDA · Abordó"
                    : p.viaja_ida
                    ? "IDA · Confirmar"
                    : "IDA · No viaja"}
                </button>

                <button
                  type="button"
                  disabled={!canEditTransport}
                  onClick={() => {
                    const prev = {
                      viaja_ida: p.viaja_ida,
                      viaja_vuelta: p.viaja_vuelta,
                      check_in_ida: p.check_in_ida,
                      check_in_vuelta: p.check_in_vuelta,
                    };
                    const nextCheck = !p.check_in_vuelta;
                    applyTransportUpdate(
                      p,
                      {
                        ...prev,
                        viaja_vuelta: nextCheck ? true : p.viaja_vuelta,
                        check_in_vuelta: nextCheck,
                      },
                      prev,
                      nextCheck
                        ? "Check-in VUELTA OK"
                        : "Check-in VUELTA quitado"
                    );
                  }}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition",
                    p.check_in_vuelta
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : p.viaja_vuelta
                      ? "border-terracotta-100 bg-terracotta-50 text-terracotta-600 hover:bg-terracotta-100 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300"
                      : "border-stone-200 bg-surface-subtle text-stone-400 dark:border-stone-800 dark:bg-surface-darkSubtle"
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {p.check_in_vuelta
                    ? "VUELTA · Abordó"
                    : p.viaja_vuelta
                    ? "VUELTA · Confirmar"
                    : "VUELTA · No viaja"}
                </button>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
