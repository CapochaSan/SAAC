import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bus,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  useInsuranceRosterQuery,
  useTransportRosterQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { cacheKeys, offlineDb } from "@/lib/db";
import { formatDateAR, formatDNI } from "@/lib/format";
import { canAccessLogistics, canManageSubgroups, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { TransportParticipantDTO } from "@/types/saac";

export function LogisticsReportsPage() {
  const roles = useAuthStore((s) => s.roles);
  const canView = canAccessLogistics(roles);
  const canEditTransport = canManageSubgroups(roles);

  const { activeEventId, isOnline, setPendingMutationsCount } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"bus" | "insurance">("bus");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);

  const { data: transport } = useTransportRosterQuery(activeEventId, canView);
  const { data: insurance } = useInsuranceRosterQuery(activeEventId, canView);

  const filteredBus = useMemo(() => {
    const list = transport?.participantes ?? [];
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.nombre_completo.toLowerCase().includes(q) || p.dni.includes(q)
    );
  }, [debouncedSearch, transport?.participantes]);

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

  const handleExport = async (
    reportType: "insurance" | "transport" | "subgroups",
    format: "pdf" | "xlsx"
  ) => {
    if (!activeEventId) return;
    const key = `${reportType}-${format}`;
    setDownloading(key);
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: reportType,
        format,
      });
      showSnackbar({
        message: `Descarga iniciada (${reportType.toUpperCase()} · ${format.toUpperCase()}).`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo exportar el reporte.",
        tone: "error",
      });
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            Colectivo, Seguro y Exportación 1-Clic
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Pase de lista táctil Offline-First + Planilla Oficial para la
            Aseguradora (PDF y Excel)
          </p>
        </div>

        {/* 1-Click PDF & Excel Exports */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => handleExport("insurance", "pdf")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5" />
            Seguro PDF
          </button>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => handleExport("insurance", "xlsx")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Seguro Excel
          </button>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => handleExport("transport", "pdf")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <Download className="h-3.5 w-3.5 text-terracotta-500" />
            Colectivo PDF
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("bus")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition",
              tab === "bus"
                ? "bg-pine-600 text-white"
                : "bg-surface-subtle text-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
            )}
          >
            <Bus className="h-3.5 w-3.5" />
            Colectivo ({transport?.total_check_in_ida ?? 0}/
            {transport?.total_viaja_ida ?? 0} IDA)
          </button>
          <button
            type="button"
            onClick={() => setTab("insurance")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition",
              tab === "insurance"
                ? "bg-pine-600 text-white"
                : "bg-surface-subtle text-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Planilla Seguro ({insurance?.total_asegurados ?? 0})
          </button>
        </div>

        {tab === "bus" && (
          <SearchInput
            value={search}
            onChange={setSearch}
            onDebouncedChange={setDebouncedSearch}
            placeholder="Filtrar pasajero por nombre o DNI..."
            className="sm:max-w-xs"
          />
        )}
      </Card>

      {/* Tactile Bus Check-In View */}
      {tab === "bus" && (
        <div className="space-y-2.5">
          {filteredBus.length === 0 ? (
            <Card className="py-10 text-center text-sm text-stone-500">
              No hay pasajeros cargados para este evento.
            </Card>
          ) : (
            filteredBus.map((p) => (
              <Card
                key={p.inscripcion_id}
                className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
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

                {/* Tactile Ida / Vuelta Check-in Buttons */}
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
      )}

      {/* Official Insurance Roster Preview Table (RF-5.2) */}
      {tab === "insurance" && (
        <Card padded={false} className="overflow-hidden">
          <div className="border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Vista Previa · Planilla Oficial para el Seguro
            </h3>
            <p className="text-xs text-stone-500">
              Ordenada alfabéticamente con N° de Orden correlativo ·{" "}
              {insurance?.evento_nombre ?? ""}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:bg-surface-darkSubtle dark:text-stone-400">
                <tr>
                  <th className="px-4 py-3">N° Orden</th>
                  <th className="px-4 py-3">Apellido y Nombre</th>
                  <th className="px-4 py-3">DNI</th>
                  <th className="px-4 py-3">Fecha Nac.</th>
                  <th className="px-4 py-3 text-right">Edad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {(insurance?.filas ?? []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-stone-400"
                    >
                      Sin participantes registrados para el seguro.
                    </td>
                  </tr>
                ) : (
                  (insurance?.filas ?? []).map((row) => (
                    <tr
                      key={row.numero_orden}
                      className="hover:bg-surface-subtle/60 dark:hover:bg-surface-darkSubtle/60"
                    >
                      <td className="px-4 py-2.5 font-mono font-bold text-stone-500">
                        {row.numero_orden}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-stone-900 dark:text-stone-100">
                        {row.apellido_nombre}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-stone-700 dark:text-stone-300">
                        {formatDNI(row.dni)}
                      </td>
                      <td className="px-4 py-2.5 text-stone-600 dark:text-stone-400">
                        {formatDateAR(row.fecha_nacimiento)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-stone-900 dark:text-stone-100">
                        {row.edad}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
