import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  HeartPulse,
  Phone,
  Utensils,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { PageCardsSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  useKitchenSummaryQuery,
  useMedicalRecordsQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { canAccessHealth } from "@/lib/utils";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";

export function HealthKitchenPage() {
  const roles = useEffectiveRoles();
  const canRead = canAccessHealth(roles);
  const { activeEventId, openQuickMedical } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [onlyDietary, setOnlyDietary] = useState(false);
  const [onlyMedicalAlert, setOnlyMedicalAlert] = useState(false);
  const [roleFilter, setRoleFilter] = useState<string>("TODOS");
  const [pageSize, setPageSize] = useState<number>(12);
  const [page, setPage] = useState<number>(1);

  const { data: medicalData, isLoading: medicalLoading } =
    useMedicalRecordsQuery(activeEventId, canRead);
  const { data: kitchenData } = useKitchenSummaryQuery(activeEventId, canRead);

  const filteredRecords = useMemo(() => {
    const items = medicalData?.items ?? [];
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (roleFilter !== "TODOS") {
        if ((item.rol_evento || "").toLowerCase() !== roleFilter.toLowerCase()) {
          return false;
        }
      }
      if (onlyDietary) {
        const hasDiet =
          Boolean(item.ficha_medica?.menu_especial) ||
          Boolean(item.ficha_medica?.restricciones_alimentarias);
        if (!hasDiet) return false;
      }
      if (onlyMedicalAlert) {
        const fm = item.ficha_medica;
        const hasMed = Boolean(
          fm?.alergias || fm?.afecciones_cardiacas || fm?.afecciones_asmaticas
        );
        if (!hasMed) return false;
      }
      if (!q) return true;
      return (
        item.nombre_completo.toLowerCase().includes(q) ||
        item.dni.includes(q) ||
        (item.ficha_medica?.alergias ?? "").toLowerCase().includes(q) ||
        (item.ficha_medica?.restricciones_alimentarias ?? "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [
    debouncedSearch,
    medicalData?.items,
    onlyDietary,
    onlyMedicalAlert,
    roleFilter,
  ]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, onlyDietary, onlyMedicalAlert, roleFilter, pageSize]);

  const totalItems = filteredRecords.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(totalItems, startIdx + pageSize);
  const paginatedRecords = useMemo(
    () => filteredRecords.slice(startIdx, endIdx),
    [filteredRecords, startIdx, endIdx]
  );

  const handleExportKitchen = async (format: "pdf" | "xlsx") => {
    if (!activeEventId) return;
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: "kitchen",
        format,
      });
      showSnackbar({
        message: `Reporte de Cocina (${format.toUpperCase()}) descargado.`,
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error descargando reporte de Cocina.",
        tone: "error",
      });
    }
  };

  if (!canRead) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
          Acceso restringido
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Solo los roles Admin, Profe, Cocina y Médico pueden consultar fichas
          médicas y restricciones alimentarias.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            Fichas Médicas y Cocina
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Fichas médicas y alertas alimentarias disponibles incluso sin conexión
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportKitchen("pdf")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <Download className="h-3.5 w-3.5 text-red-600" />
            Cocina PDF
          </button>
          <button
            type="button"
            onClick={() => handleExportKitchen("xlsx")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Cocina Excel
          </button>
        </div>
      </div>

      {/* Kitchen Summary High-Visibility Card */}
      <Card className="border-red-200 dark:border-red-900/70">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300">
              <Utensils className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Alertas Alimenticias y Menús Especiales
              </h3>
              <p className="text-xs text-stone-500">
                {kitchenData?.total_con_restricciones_o_menu_especial ?? 0} de{" "}
                {kitchenData?.total_inscriptos ?? 0} participantes requieren
                atención especial
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {kitchenData &&
              Object.entries(kitchenData.resumen_por_categoria).map(
                ([cat, count]) => (
                  <StatusBadge
                    key={cat}
                    label={`${cat}: ${count}`}
                    variant={
                      cat.toLowerCase().includes("celia") ||
                      cat.toLowerCase().includes("alergia")
                        ? "danger"
                        : "terracotta"
                    }
                  />
                )
              )}
          </div>
        </div>

        {kitchenData && kitchenData.participantes.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {kitchenData.participantes.map((p) => (
              <button
                key={p.inscripcion_id}
                type="button"
                onClick={() => openQuickMedical(p.inscripcion_id)}
                className="flex flex-col items-start rounded-xl border border-orange-200 bg-orange-50/60 p-3 text-left transition hover:border-red-400 dark:border-orange-900/60 dark:bg-orange-950/30"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-stone-900 dark:text-stone-100">
                    {p.nombre_completo}
                  </span>
                  {p.menu_especial && (
                    <StatusBadge label={p.menu_especial} variant="danger" />
                  )}
                </div>
                {p.restricciones_alimentarias && (
                  <p className="mt-1 text-xs font-medium text-red-800 dark:text-red-300">
                    {p.restricciones_alimentarias}
                  </p>
                )}
                {p.tutor_telefono_emergencia && (
                  <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-stone-600 dark:text-stone-400">
                    <Phone className="h-3 w-3" />
                    {p.tutor_nombre ? `${p.tutor_nombre}: ` : ""}
                    {p.tutor_telefono_emergencia}
                  </p>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-stone-500">
            No se registran menús especiales ni alergias alimenticias en este
            evento.
          </p>
        )}
      </Card>

      {/* Search & Filter */}
      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput
            value={search}
            onChange={setSearch}
            onDebouncedChange={setDebouncedSearch}
            placeholder="Buscar por nombre, DNI, alergia o restricción..."
            className="lg:max-w-sm"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filtrar por rol"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="TODOS">Todos los roles</option>
              <option value="Acampante">Acampantes</option>
              <option value="Profe">Profes</option>
              <option value="Cocina">Cocina</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={onlyDietary}
                onChange={(e) => setOnlyDietary(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
              />
              Solo con restricciones alimentarias
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={onlyMedicalAlert}
                onChange={(e) => setOnlyMedicalAlert(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
              />
              Con alergia / condición médica
            </label>
          </div>
        </div>
      </Card>

      {/* Medical Records Cards Grid */}
      {medicalLoading && !medicalData ? (
        <PageCardsSkeleton cards={6} />
      ) : totalItems === 0 ? (
        <Card className="p-8 text-center text-xs text-stone-500">
          No hay fichas médicas que coincidan con los filtros actuales.
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {paginatedRecords.map((item) => {
          const fm = item.ficha_medica;
          const hasAlert = Boolean(
            fm?.alergias ||
              fm?.afecciones_cardiacas ||
              fm?.afecciones_asmaticas ||
              fm?.restricciones_alimentarias ||
              fm?.menu_especial
          );
          return (
            <Card
              key={item.inscripcion_id}
              interactive
              onClick={() => openQuickMedical(item.inscripcion_id)}
              className="flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                      {item.nombre_completo}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      DNI {item.dni} · {item.edad} años · {item.rol_evento}
                    </p>
                  </div>
                  <StatusBadge
                    label={fm?.grupo_sanguineo ?? "S/D"}
                    variant={fm?.grupo_sanguineo ? "pine" : "neutral"}
                    icon={<HeartPulse className="h-3 w-3" />}
                  />
                </div>

                <div className="mt-2.5 space-y-1 text-xs">
                  <p className="text-stone-600 dark:text-stone-400">
                    <strong>Obra Social:</strong> {fm?.obra_social ?? "Sin cargar"}
                    {fm?.numero_afiliado ? ` (${fm.numero_afiliado})` : ""}
                  </p>
                  {hasAlert && (
                    <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/50 dark:text-red-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-2">
                        {[
                          fm?.menu_especial,
                          fm?.restricciones_alimentarias,
                          fm?.alergias,
                          fm?.afecciones_asmaticas,
                          fm?.afecciones_cardiacas,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-stone-100 pt-2 text-[11px] text-stone-500 dark:border-stone-800">
                <span className="truncate">
                  Tutor: {fm?.tutor_nombre ?? "-"}
                </span>
                <span className="font-semibold text-pine-700 dark:text-pine-300">
                  Ver ficha →
                </span>
              </div>
            </Card>
          );
        })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs dark:border-stone-800 dark:bg-stone-900">
            <div className="flex items-center gap-2 text-stone-600 dark:text-stone-400">
              <span>
                Mostrando <strong>{startIdx + 1}</strong>–
                <strong>{endIdx}</strong> de <strong>{totalItems}</strong>
              </span>
              <select
                aria-label="Fichas por página"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 rounded-lg border border-stone-200 bg-white px-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                {[12, 24, 48, 96].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} / pág
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <span className="tabular-nums text-stone-500">
                Pág. {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 px-2.5 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-40 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                Siguiente
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
