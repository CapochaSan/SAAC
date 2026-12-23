import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  MapPin,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  ActiveFilterChips,
  FilterBottomSheet,
  FilterTriggerButton,
  type ActiveFilterChip,
} from "@/components/mobile/FilterBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { ResponsiveDataList } from "@/components/mobile/ResponsiveDataList";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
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
import type {
  EmergencyContactDTO,
  EmergencyHospitalDTO,
  EventEmergencyInfoDTO,
} from "@/types/saac";

export function HealthKitchenPage() {
  const roles = useEffectiveRoles();
  const canRead = canAccessHealth(roles);
  const { activeEventId, openQuickMedical } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);

  const [healthTab, setHealthTab] = useState<
    "cocina" | "fichas" | "emergencias"
  >("cocina");
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [onlyDietary, setOnlyDietary] = useState(false);
  const [onlyMedicalAlert, setOnlyMedicalAlert] = useState(false);
  const [roleFilter, setRoleFilter] = useState<string>("TODOS");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const { data: medicalData, isLoading: medicalLoading } =
    useMedicalRecordsQuery(activeEventId, canRead);
  const { data: kitchenData } = useKitchenSummaryQuery(activeEventId, canRead);

  const emergencyCacheKey = activeEventId
    ? `saac_emergency_info_${activeEventId}`
    : "";

  const { data: emergencyInfo } = useQuery<EventEmergencyInfoDTO>({
    queryKey: ["emergency-info", activeEventId],
    enabled: Boolean(activeEventId && canRead),
    queryFn: async () => {
      try {
        const res = await saacApi.getEventEmergencyInfo(activeEventId!);
        if (emergencyCacheKey) {
          localStorage.setItem(emergencyCacheKey, JSON.stringify(res));
        }
        return res;
      } catch (err) {
        if (emergencyCacheKey) {
          const cached = localStorage.getItem(emergencyCacheKey);
          if (cached) {
            return JSON.parse(cached) as EventEmergencyInfoDTO;
          }
        }
        throw err;
      }
    },
  });

  const [contactNombre, setContactNombre] = useState("");
  const [contactRol, setContactRol] = useState("");
  const [contactTel, setContactTel] = useState("");
  const [contactObs, setContactObs] = useState("");

  const [hospNombre, setHospNombre] = useState("");
  const [hospDir, setHospDir] = useState("");
  const [hospTel, setHospTel] = useState("");
  const [hospObs, setHospObs] = useState("");
  const [hospMaps, setHospMaps] = useState("");
  const [savingEmergency, setSavingEmergency] = useState(false);

  const saveEmergencyPayload = async (nextPayload: EventEmergencyInfoDTO) => {
    if (!activeEventId) return;
    setSavingEmergency(true);
    if (emergencyCacheKey) {
      localStorage.setItem(emergencyCacheKey, JSON.stringify(nextPayload));
    }
    queryClient.setQueryData(["emergency-info", activeEventId], nextPayload);
    try {
      await saacApi.upsertEventEmergencyInfo(activeEventId, nextPayload);
      showSnackbar({
        message: "Información de emergencia guardada.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Guardado localmente; se sincronizará al volver la conexión.",
        tone: "warning",
      });
    } finally {
      setSavingEmergency(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactNombre.trim() || !contactTel.trim()) return;
    const current = emergencyInfo ?? { contactos: [], hospitales: [] };
    const nextItem: EmergencyContactDTO = {
      id: `c-${Date.now()}`,
      nombre: contactNombre.trim(),
      rol: contactRol.trim(),
      telefono: contactTel.trim(),
      observaciones: contactObs.trim() || null,
    };
    setContactNombre("");
    setContactRol("");
    setContactTel("");
    setContactObs("");
    await saveEmergencyPayload({
      ...current,
      contactos: [...current.contactos, nextItem],
    });
  };

  const handleAddHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospNombre.trim()) return;
    const current = emergencyInfo ?? { contactos: [], hospitales: [] };
    const nextItem: EmergencyHospitalDTO = {
      id: `h-${Date.now()}`,
      nombre: hospNombre.trim(),
      direccion: hospDir.trim(),
      telefono: hospTel.trim() || null,
      observaciones: hospObs.trim() || null,
      maps_url: hospMaps.trim() || null,
    };
    setHospNombre("");
    setHospDir("");
    setHospTel("");
    setHospObs("");
    setHospMaps("");
    await saveEmergencyPayload({
      ...current,
      hospitales: [...current.hospitales, nextItem],
    });
  };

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

  const clearHealthFilters = () => {
    setRoleFilter("TODOS");
    setOnlyDietary(false);
    setOnlyMedicalAlert(false);
  };

  const healthFilterChips: ActiveFilterChip[] = [
    ...(roleFilter !== "TODOS"
      ? [
          {
            id: "rol",
            label: `Rol: ${roleFilter}`,
            onRemove: () => setRoleFilter("TODOS"),
          },
        ]
      : []),
    ...(onlyDietary
      ? [
          {
            id: "diet",
            label: "Restricciones alimentarias",
            onRemove: () => setOnlyDietary(false),
          },
        ]
      : []),
    ...(onlyMedicalAlert
      ? [
          {
            id: "med",
            label: "Alergia / condición",
            onRemove: () => setOnlyMedicalAlert(false),
          },
        ]
      : []),
  ];

  return (
    <div>
      <SwipeableTabPager
        ariaLabel="Secciones de Salud y Cocina"
        activeTabId={healthTab}
        onTabChange={setHealthTab}
        headerSlot={
          <div className="space-y-2 pb-2 md:space-y-0 md:pb-0">
            <MobilePageHeader
              title="Salud y Cocina"
              overflowTitle="Exportar Salud y Cocina"
              overflowActions={[
                {
                  id: "hk-pdf",
                  label: "Exportar Cocina PDF",
                  description: "Planilla imprimible de dietas y alergias",
                  icon: FileText,
                  tone: "terracotta",
                  onClick: () => void handleExportKitchen("pdf"),
                },
                {
                  id: "hk-xlsx",
                  label: "Exportar Cocina Excel",
                  description: "Archivo .xlsx de restricciones alimentarias",
                  icon: FileSpreadsheet,
                  tone: "pine",
                  onClick: () => void handleExportKitchen("xlsx"),
                },
              ]}
            />

            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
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
                  <Download className="h-3.5 w-3.5 text-red-600" strokeWidth={1.75} />
                  Cocina PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportKitchen("xlsx")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-700" strokeWidth={1.75} />
                  Cocina Excel
                </button>
              </div>
            </div>
          </div>
        }
        tabs={[
          {
            id: "cocina",
            label: "Cocina",
            count: kitchenData?.total_con_restricciones_o_menu_especial ?? 0,
            icon: <Utensils className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <div className="space-y-4">
          {/* Mobile compact strip + clean divide-y list */}
          <div className="space-y-3 md:hidden">
            <div
              data-no-swipe="true"
              className="no-scrollbar flex touch-pan-x items-center gap-2 overflow-x-auto overscroll-x-contain pb-0.5"
            >
              <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] font-medium tabular-nums text-[var(--text)]">
                Total:{" "}
                <strong className="ml-1">
                  {kitchenData?.total_con_restricciones_o_menu_especial ?? 0}
                </strong>
              </span>
              {kitchenData &&
                Object.entries(kitchenData.resumen_por_categoria).map(
                  ([cat, count]) => (
                    <span
                      key={cat}
                      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[12px] font-medium tabular-nums text-[var(--text)]"
                    >
                      {cat}: {count}
                    </span>
                  )
                )}
            </div>

            {kitchenData && kitchenData.participantes.length > 0 ? (
              <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                {kitchenData.participantes.map((p) => (
                  <div
                    key={p.inscripcion_id}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => openQuickMedical(p.inscripcion_id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[15px] font-medium text-[var(--text)]">
                          {p.nombre_completo}
                        </span>
                        {p.menu_especial && (
                          <span className="shrink-0 rounded-md bg-terracotta-50 px-1.5 py-0.5 text-[11px] font-medium text-terracotta-600 dark:bg-orange-950/50 dark:text-orange-300">
                            {p.menu_especial}
                          </span>
                        )}
                      </div>
                      {p.restricciones_alimentarias && (
                        <p className="mt-0.5 text-[13px] text-terracotta-600 dark:text-orange-400">
                          {p.restricciones_alimentarias}
                        </p>
                      )}
                      {p.tutor_telefono_emergencia && (
                        <p className="mt-0.5 text-[12px] tabular-nums text-[var(--text-muted)]">
                          {p.tutor_nombre ? `${p.tutor_nombre}: ` : ""}
                          {p.tutor_telefono_emergencia}
                        </p>
                      )}
                    </button>
                    {p.tutor_telefono_emergencia && (
                      <a
                        href={`tel:${p.tutor_telefono_emergencia}`}
                        aria-label={`Llamar a ${p.tutor_nombre ?? p.nombre_completo}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-pine-700 dark:text-pine-200"
                      >
                        <Phone className="h-4 w-4" strokeWidth={1.75} />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Card className="p-6 text-center text-[13px] text-[var(--text-muted)]">
                No se registran menús especiales ni alergias alimenticias en este
                evento.
              </Card>
            )}
          </div>

          {/* Desktop Kitchen card preserved */}
          <Card className="hidden border-red-200 dark:border-red-900/70 md:block">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300">
                  <Utensils className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    Alertas Alimenticias y Menús Especiales
                  </h3>
                  <p className="text-xs tabular-nums text-stone-500">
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
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] tabular-nums text-stone-600 dark:text-stone-400">
                        <Phone className="h-3 w-3" strokeWidth={1.75} />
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
        </div>
            ),
          },
          {
            id: "fichas",
            label: "Fichas",
            count: medicalData?.items.length ?? 0,
            icon: <HeartPulse className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
      <div className="space-y-4 md:space-y-5">
      {/* Mobile Search + FilterSheet */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setDebouncedSearch(e.target.value);
              }}
              placeholder="Buscar nombre, DNI o alergia..."
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-[15px] text-[var(--text)] outline-none focus:border-pine-500"
            />
          </div>
          <FilterTriggerButton
            activeCount={healthFilterChips.length}
            onClick={() => setMobileFiltersOpen(true)}
          />
        </div>

        <ActiveFilterChips
          chips={healthFilterChips}
          onClearAll={clearHealthFilters}
        />

        <FilterBottomSheet
          open={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          title="Filtrar fichas médicas"
          resultCount={totalItems}
          onClear={clearHealthFilters}
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Rol
            </label>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="TODOS">Todos los roles</option>
              <option value="Acampante">Acampantes</option>
              <option value="Profe">Profes</option>
              <option value="Cocina">Cocina</option>
            </select>
          </div>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={onlyDietary}
              onChange={(e) => setOnlyDietary(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
            />
            Solo con restricciones alimentarias
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-[var(--border)] px-3 text-[14px] font-medium text-[var(--text)]">
            <input
              type="checkbox"
              checked={onlyMedicalAlert}
              onChange={(e) => setOnlyMedicalAlert(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-pine-600 focus:ring-pine-500"
            />
            Con alergia / condición médica
          </label>
        </FilterBottomSheet>
      </div>

      {/* Desktop Search & Filter */}
      <Card className="hidden flex-col gap-3 md:flex">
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

      {/* Medical Records List (Mobile compact / Desktop cards) */}
      {medicalLoading && !medicalData ? (
        <PageCardsSkeleton cards={6} />
      ) : (
        <>
          <ResponsiveDataList
            items={paginatedRecords}
            keyExtractor={(item) => item.inscripcion_id}
            emptyState={
              <Card className="p-8 text-center text-xs text-[var(--text-muted)]">
                No hay fichas médicas que coincidan con los filtros actuales.
              </Card>
            }
            renderMobileRow={(item) => {
              const fm = item.ficha_medica;
              const alerts = [
                fm?.menu_especial,
                fm?.restricciones_alimentarias,
                fm?.alergias,
                fm?.afecciones_asmaticas,
                fm?.afecciones_cardiacas,
              ]
                .filter(Boolean)
                .join(" · ");
              return {
                title: item.nombre_completo,
                badge: fm?.grupo_sanguineo ?? undefined,
                subtitle: `DNI ${item.dni} · ${item.edad} años · ${fm?.obra_social ?? "Sin obra social"}`,
                alertLine: alerts || undefined,
                right: (
                  <span className="text-[12px] font-medium text-pine-700 dark:text-pine-200">
                    Ver
                  </span>
                ),
                onClick: () => openQuickMedical(item.inscripcion_id),
              };
            }}
            renderDesktop={() => (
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
                            <p className="text-[11px] tabular-nums text-stone-500">
                              DNI {item.dni} · {item.edad} años · {item.rol_evento}
                            </p>
                          </div>
                          <StatusBadge
                            label={fm?.grupo_sanguineo ?? "S/D"}
                            variant={fm?.grupo_sanguineo ? "pine" : "neutral"}
                            icon={<HeartPulse className="h-3 w-3" strokeWidth={1.75} />}
                          />
                        </div>

                        <div className="mt-2.5 space-y-1 text-xs">
                          <p className="text-stone-600 dark:text-stone-400">
                            <strong>Obra Social:</strong> {fm?.obra_social ?? "Sin cargar"}
                            {fm?.numero_afiliado ? ` (${fm.numero_afiliado})` : ""}
                          </p>
                          {hasAlert && (
                            <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/50 dark:text-red-300">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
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
            )}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs md:rounded-2xl md:px-4 md:py-3">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <span className="tabular-nums">
                Mostrando <strong>{startIdx + 1}</strong>–
                <strong>{endIdx}</strong> de <strong>{totalItems}</strong>
              </span>
              <span className="hidden sm:inline-flex">
                <select
                  aria-label="Fichas por página"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--text)]"
                >
                  {[10, 24, 48, 96].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} / pág
                    </option>
                  ))}
                </select>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold text-[var(--text)] transition disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <span className="tabular-nums text-[var(--text-muted)]">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--border)] px-3 font-semibold text-[var(--text)] transition disabled:opacity-40 md:min-h-0 md:h-8 md:px-2.5"
              >
                Siguiente
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
      </div>
            ),
          },
          {
            id: "emergencias",
            label: "Emergencias",
            icon: <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Contactos de Emergencia */}
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-red-600" />
              <div>
                <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                  Contactos de Emergencia de la Zona
                </h3>
                <p className="text-xs text-stone-500">
                  Ambulancia, policía, bomberos, médico del campamento (disponible
                  offline)
                </p>
              </div>
            </div>

            {(emergencyInfo?.contactos ?? []).length > 0 ? (
              <div className="space-y-2">
                {(emergencyInfo?.contactos ?? []).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-surface-subtle/50 px-3.5 py-2.5 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-stone-900 dark:text-stone-100">
                        {c.nombre}
                        {c.rol ? (
                          <span className="ml-1.5 font-normal text-stone-500">
                            · {c.rol}
                          </span>
                        ) : null}
                      </p>
                      {c.observaciones && (
                        <p className="text-[11px] text-stone-500">
                          {c.observaciones}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <a
                        href={`tel:${c.telefono}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-pine-600 px-3.5 text-xs font-semibold tabular-nums text-white hover:bg-pine-700 md:min-h-0 md:h-8 md:px-2.5 md:text-[11px]"
                      >
                        <Phone className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                        {c.telefono}
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          void saveEmergencyPayload({
                            contactos: (emergencyInfo?.contactos ?? []).filter(
                              (x) => x.id !== c.id
                            ),
                            hospitales: emergencyInfo?.hospitales ?? [],
                          })
                        }
                        className="flex h-11 w-11 items-center justify-center rounded-lg text-stone-400 hover:text-red-600 md:h-8 md:w-8"
                        title="Eliminar contacto"
                      >
                        <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-400 dark:border-stone-800">
                Todavía no hay contactos de emergencia cargados.
              </p>
            )}

            <form
              onSubmit={handleAddContact}
              className="space-y-2 border-t border-stone-200/80 pt-3 dark:border-stone-800"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={contactNombre}
                  onChange={(e) => setContactNombre(e.target.value)}
                  placeholder="Nombre (ej. Emergencias 107)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={contactRol}
                  onChange={(e) => setContactRol(e.target.value)}
                  placeholder="Rol (ej. Ambulancia / Médico)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="tel"
                  required
                  value={contactTel}
                  onChange={(e) => setContactTel(e.target.value)}
                  placeholder="Teléfono (ej. 107 o +549...)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={contactObs}
                  onChange={(e) => setContactObs(e.target.value)}
                  placeholder="Observaciones (opcional)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
              </div>
              <button
                type="submit"
                disabled={savingEmergency}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar contacto
              </button>
            </form>
          </Card>

          {/* Hospitales Cercanos */}
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-pine-600 dark:text-pine-400" />
              <div>
                <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
                  Hospitales y Centros de Salud Cercanos
                </h3>
                <p className="text-xs text-stone-500">
                  Guardia 24hs, dirección y acceso directo a Google Maps
                </p>
              </div>
            </div>

            {(emergencyInfo?.hospitales ?? []).length > 0 ? (
              <div className="space-y-2">
                {(emergencyInfo?.hospitales ?? []).map((h) => {
                  const mapsHref =
                    h.maps_url ||
                    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${h.nombre} ${h.direccion}`
                    )}`;
                  return (
                    <div
                      key={h.id}
                      className="space-y-1.5 rounded-xl border border-stone-200/80 bg-surface-subtle/50 px-3.5 py-2.5 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-stone-900 dark:text-stone-100">
                            {h.nombre}
                          </p>
                          {h.direccion && (
                            <p className="flex items-center gap-1 text-[11px] text-stone-500">
                              <MapPin className="h-3 w-3 shrink-0" />
                              {h.direccion}
                            </p>
                          )}
                          {h.observaciones && (
                            <p className="text-[11px] text-stone-600 dark:text-stone-400">
                              {h.observaciones}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void saveEmergencyPayload({
                              contactos: emergencyInfo?.contactos ?? [],
                              hospitales: (
                                emergencyInfo?.hospitales ?? []
                              ).filter((x) => x.id !== h.id),
                            })
                          }
                          className="text-stone-400 hover:text-red-600"
                          title="Eliminar hospital"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {h.telefono && (
                          <a
                            href={`tel:${h.telefono}`}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold tabular-nums text-[var(--text)] hover:border-pine-500 md:min-h-0 md:h-8 md:px-2.5 md:text-[11px]"
                          >
                            <Phone className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                            {h.telefono}
                          </a>
                        )}
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-pine-600 px-3.5 text-xs font-semibold text-white hover:bg-pine-700 md:min-h-0 md:h-8 md:px-2.5 md:text-[11px]"
                        >
                          <ExternalLink className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={1.75} />
                          Abrir Maps
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-400 dark:border-stone-800">
                Todavía no hay hospitales o centros de salud cargados.
              </p>
            )}

            <form
              onSubmit={handleAddHospital}
              className="space-y-2 border-t border-stone-200/80 pt-3 dark:border-stone-800"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={hospNombre}
                  onChange={(e) => setHospNombre(e.target.value)}
                  placeholder="Nombre (ej. Hospital Regional)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={hospDir}
                  onChange={(e) => setHospDir(e.target.value)}
                  placeholder="Dirección"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="tel"
                  value={hospTel}
                  onChange={(e) => setHospTel(e.target.value)}
                  placeholder="Teléfono guardia (opcional)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
                <input
                  type="text"
                  value={hospObs}
                  onChange={(e) => setHospObs(e.target.value)}
                  placeholder="Notas (ej. Guardia 24hs · 12 min)"
                  className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
                />
              </div>
              <input
                type="url"
                value={hospMaps}
                onChange={(e) => setHospMaps(e.target.value)}
                placeholder="Link de Google Maps o coordenadas (opcional)"
                className="h-9 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs dark:border-stone-700 dark:bg-stone-900"
              />
              <button
                type="submit"
                disabled={savingEmergency}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar hospital
              </button>
            </form>
          </Card>
        </div>
            ),
          },
        ]}
      />
    </div>
  );
}
