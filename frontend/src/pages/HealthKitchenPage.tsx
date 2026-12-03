import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  HeartPulse,
  Phone,
  Utensils,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { SearchInput } from "@/components/ui/SearchInput";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  useKitchenSummaryQuery,
  useMedicalRecordsQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { canAccessHealth } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";

export function HealthKitchenPage() {
  const roles = useAuthStore((s) => s.roles);
  const canRead = canAccessHealth(roles);
  const { activeEventId, openQuickMedical } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [onlyDietary, setOnlyDietary] = useState(false);

  const { data: medicalData } = useMedicalRecordsQuery(activeEventId, canRead);
  const { data: kitchenData } = useKitchenSummaryQuery(activeEventId, canRead);

  const filteredRecords = useMemo(() => {
    const items = medicalData?.items ?? [];
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (onlyDietary) {
        const hasDiet =
          Boolean(item.ficha_medica?.menu_especial) ||
          Boolean(item.ficha_medica?.restricciones_alimentarias);
        if (!hasDiet) return false;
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
  }, [debouncedSearch, medicalData?.items, onlyDietary]);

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
          Acceso restringido por RBAC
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
            Datos de salud protegidos por RBAC · Consulta 100% disponible en
            Modo Campamento Offline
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
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={search}
          onChange={setSearch}
          onDebouncedChange={setDebouncedSearch}
          placeholder="Buscar por nombre, DNI, alergia o restricción..."
          className="sm:max-w-sm"
        />
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
          <input
            type="checkbox"
            checked={onlyDietary}
            onChange={(e) => setOnlyDietary(e.target.checked)}
            className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
          />
          Solo con restricciones alimentarias
        </label>
      </Card>

      {/* Medical Records Cards Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredRecords.map((item) => {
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
    </div>
  );
}
