import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarClock,
  Clock,
  Coffee,
  Compass,
  FileDown,
  Flame,
  Gamepad2,
  Heart,
  MapPin,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Tag,
  Tent,
  Trash2,
  Trophy,
  User,
  Users,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { ActionBottomSheet } from "@/components/mobile/ActionBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import { useEventsQuery } from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { cacheKeys, isLikelyNetworkError, offlineDb } from "@/lib/db";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type {
  ActivityCategoryDTO,
  EventScheduleResponseDTO,
  ScheduleActivityDTO,
} from "@/types/saac";

const ICON_MAP: Record<string, LucideIcon> = {
  Users,
  BookOpen,
  Gamepad2,
  Trophy,
  Utensils,
  Coffee,
  Music,
  Flame,
  Compass,
  Heart,
  Tent,
  Clock,
};

const ICON_OPTIONS = Object.keys(ICON_MAP);

const EDITORIAL_COLORS = [
  "#1F5E4B",
  "#2D6A4F",
  "#C85A32",
  "#2B6CB0",
  "#9C6644",
  "#64748B",
  "#7C3AED",
  "#B45309",
];

const WEEKDAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildDayList(startIso: string, endIso: string): string[] {
  const start = parseISODate(startIso);
  const end = parseISODate(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return [startIso];
  }
  const days: string[] = [];
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 31) {
    days.push(toISODate(cursor));
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return days;
}

function formatDayTabLabel(iso: string, index: number): string {
  const d = parseISODate(iso);
  return `Día ${index + 1} · ${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}`;
}

function formatShortDate(iso: string): string {
  const d = parseISODate(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

interface ActivityCluster {
  startTime: string;
  endTime: string;
  items: ScheduleActivityDTO[];
}

function groupIntoParallelClusters(activities: ScheduleActivityDTO[]): ActivityCluster[] {
  const sorted = [...activities].sort((a, b) =>
    `${a.hora_inicio}-${a.hora_fin}`.localeCompare(`${b.hora_inicio}-${b.hora_fin}`)
  );
  const clusters: ActivityCluster[] = [];
  for (const act of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && act.hora_inicio < last.endTime) {
      last.items.push(act);
      if (act.hora_fin > last.endTime) {
        last.endTime = act.hora_fin;
      }
    } else {
      clusters.push({
        startTime: act.hora_inicio,
        endTime: act.hora_fin,
        items: [act],
      });
    }
  }
  return clusters;
}

export function SchedulePage() {
  const { activeEventId } = useAppStore();
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();
  const roles = useEffectiveRoles();
  const canEdit = roles.includes("Admin") || roles.includes("Profe");

  const { data: events = [] } = useEventsQuery(true);
  const currentEvent = events.find((e) => e.id === activeEventId) ?? null;

  const [schedule, setSchedule] = useState<EventScheduleResponseDTO>({
    permitir_solapamiento_cronograma: true,
    categories: [],
    activities: [],
  });
  const [loading, setLoading] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [activeDayTab, setActiveDayTab] = useState<string>("");

  // Menus & Modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ScheduleActivityDTO | null>(null);
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Activity form state
  const [actFecha, setActFecha] = useState("");
  const [actInicio, setActInicio] = useState("09:00");
  const [actFin, setActFin] = useState("10:00");
  const [actTitulo, setActTitulo] = useState("");
  const [actCategoriaId, setActCategoriaId] = useState<number | "">("");
  const [actUbicacion, setActUbicacion] = useState("");
  const [actResponsable, setActResponsable] = useState("");
  const [actNotas, setActNotas] = useState("");
  const [actError, setActError] = useState<string | null>(null);
  const [savingAct, setSavingAct] = useState(false);

  // Category form state
  const [editingCat, setEditingCat] = useState<ActivityCategoryDTO | null>(null);
  const [catNombre, setCatNombre] = useState("");
  const [catColor, setCatColor] = useState(EDITORIAL_COLORS[0]);
  const [catIcono, setCatIcono] = useState("Users");
  const [savingCat, setSavingCat] = useState(false);

  const loadSchedule = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    const key = cacheKeys.schedule(activeEventId);
    try {
      const data = await saacApi.getEventSchedule(activeEventId);
      setSchedule(data);
      await offlineDb.schedules.put({
        key,
        evento_id: activeEventId,
        updated_at: new Date().toISOString(),
        data,
      });
    } catch (err) {
      const cached = await offlineDb.schedules.get(key);
      if (cached) {
        setSchedule(cached.data);
        if (isLikelyNetworkError(err)) {
          showSnackbar({
            message: "Mostrando cronograma guardado (sin conexión).",
            tone: "warning",
          });
        }
      } else {
        showSnackbar({
          message:
            err instanceof Error
              ? err.message
              : "No se pudo cargar el cronograma.",
          tone: "error",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [activeEventId, showSnackbar]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  const campDays = useMemo(() => {
    if (!currentEvent) return [];
    return buildDayList(currentEvent.fecha_inicio, currentEvent.fecha_fin);
  }, [currentEvent]);

  const outOfRangeActivities = useMemo(() => {
    const daySet = new Set(campDays);
    return schedule.activities.filter((a) => !daySet.has(a.fecha));
  }, [campDays, schedule.activities]);

  const tabs = useMemo(() => {
    const list = campDays.map((iso, idx) => ({
      id: iso,
      label: formatDayTabLabel(iso, idx),
    }));
    if (outOfRangeActivities.length > 0) {
      list.push({ id: "__otros__", label: "Otros días" });
    }
    return list;
  }, [campDays, outOfRangeActivities.length]);

  useEffect(() => {
    if (tabs.length === 0) return;
    if (!activeDayTab || !tabs.some((t) => t.id === activeDayTab)) {
      setActiveDayTab(tabs[0].id);
    }
  }, [tabs, activeDayTab]);

  const categoryMap = useMemo(() => {
    const m = new Map<number, ActivityCategoryDTO>();
    for (const c of schedule.categories) m.set(c.id, c);
    return m;
  }, [schedule.categories]);

  const openNewActivity = (fechaDefault?: string) => {
    const f =
      fechaDefault && fechaDefault !== "__otros__"
        ? fechaDefault
        : activeDayTab && activeDayTab !== "__otros__"
          ? activeDayTab
          : campDays[0] || new Date().toISOString().slice(0, 10);
    setEditingActivity(null);
    setActFecha(f);
    setActInicio("09:00");
    setActFin("10:00");
    setActTitulo("");
    setActCategoriaId(schedule.categories[0]?.id ?? "");
    setActUbicacion("");
    setActResponsable("");
    setActNotas("");
    setActError(null);
    setActivityModalOpen(true);
  };

  const openEditActivity = (act: ScheduleActivityDTO) => {
    setEditingActivity(act);
    setActFecha(act.fecha);
    setActInicio(act.hora_inicio);
    setActFin(act.hora_fin);
    setActTitulo(act.titulo);
    setActCategoriaId(act.categoria_id ?? "");
    setActUbicacion(act.ubicacion ?? "");
    setActResponsable(act.responsable ?? "");
    setActNotas(act.notas ?? "");
    setActError(null);
    setActivityModalOpen(true);
  };

  const handleSaveActivity = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId) return;
    setActError(null);
    if (actFin <= actInicio) {
      setActError("La hora de fin debe ser posterior a la hora de inicio.");
      return;
    }
    setSavingAct(true);
    try {
      if (editingActivity) {
        await saacApi.updateScheduleActivity(activeEventId, editingActivity.id, {
          categoria_id: actCategoriaId === "" ? null : Number(actCategoriaId),
          clear_categoria: actCategoriaId === "",
          titulo: actTitulo.trim(),
          fecha: actFecha,
          hora_inicio: actInicio,
          hora_fin: actFin,
          ubicacion: actUbicacion.trim() || null,
          responsable: actResponsable.trim() || null,
          notas: actNotas.trim() || null,
        });
        showSnackbar({ message: "Actividad actualizada.", tone: "success" });
      } else {
        await saacApi.createScheduleActivity(activeEventId, {
          categoria_id: actCategoriaId === "" ? null : Number(actCategoriaId),
          titulo: actTitulo.trim(),
          fecha: actFecha,
          hora_inicio: actInicio,
          hora_fin: actFin,
          ubicacion: actUbicacion.trim() || null,
          responsable: actResponsable.trim() || null,
          notas: actNotas.trim() || null,
        });
        showSnackbar({ message: "Actividad agregada al cronograma.", tone: "success" });
      }
      setActivityModalOpen(false);
      await loadSchedule();
    } catch (err) {
      setActError(
        err instanceof Error ? err.message : "No se pudo guardar la actividad."
      );
    } finally {
      setSavingAct(false);
    }
  };

  const handleDeleteActivity = async (act: ScheduleActivityDTO) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteScheduleActivity(activeEventId, act.id);
      showSnackbar({ message: "Actividad eliminada.", tone: "success" });
      setActivityModalOpen(false);
      await loadSchedule();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo eliminar la actividad.",
        tone: "error",
      });
    }
  };

  const handleToggleOverlap = async () => {
    if (!activeEventId) return;
    const nextVal = !schedule.permitir_solapamiento_cronograma;
    try {
      await saacApi.updateScheduleSettings(activeEventId, nextVal);
      setSchedule((prev) => ({
        ...prev,
        permitir_solapamiento_cronograma: nextVal,
      }));
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      showSnackbar({
        message: nextVal
          ? "Actividades en paralelo habilitadas."
          : "Se bloquearán horarios superpuestos.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo actualizar la regla.",
        tone: "error",
      });
    }
  };

  const handleExportPdf = async () => {
    if (!activeEventId || exportingPdf) return;
    setExportingPdf(true);
    try {
      await saacApi.downloadSchedulePdf(activeEventId);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo exportar el PDF.",
        tone: "error",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const openCategoryForm = (cat?: ActivityCategoryDTO) => {
    if (cat) {
      setEditingCat(cat);
      setCatNombre(cat.nombre);
      setCatColor(cat.color);
      setCatIcono(cat.icono);
    } else {
      setEditingCat(null);
      setCatNombre("");
      setCatColor(EDITORIAL_COLORS[schedule.categories.length % EDITORIAL_COLORS.length]);
      setCatIcono("Users");
    }
    setCategoriesModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEventId || !catNombre.trim()) return;
    setSavingCat(true);
    try {
      if (editingCat) {
        await saacApi.updateActivityCategory(activeEventId, editingCat.id, {
          nombre: catNombre.trim(),
          color: catColor,
          icono: catIcono,
        });
        showSnackbar({ message: "Categoría actualizada.", tone: "success" });
      } else {
        await saacApi.createActivityCategory(activeEventId, {
          nombre: catNombre.trim(),
          color: catColor,
          icono: catIcono,
          orden: schedule.categories.length + 1,
        });
        showSnackbar({ message: "Categoría creada.", tone: "success" });
      }
      setEditingCat(null);
      setCatNombre("");
      await loadSchedule();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo guardar la categoría.",
        tone: "error",
      });
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: ActivityCategoryDTO) => {
    if (!activeEventId) return;
    try {
      await saacApi.deleteActivityCategory(activeEventId, cat.id);
      if (selectedCategoryId === cat.id) setSelectedCategoryId(null);
      showSnackbar({ message: "Categoría eliminada.", tone: "success" });
      await loadSchedule();
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error ? err.message : "No se pudo eliminar la categoría.",
        tone: "error",
      });
    }
  };

  const renderActivityCard = (act: ScheduleActivityDTO, compact = false) => {
    const cat = act.categoria_id ? categoryMap.get(act.categoria_id) : null;
    const CatIcon = ICON_MAP[cat?.icono ?? "Clock"] ?? Clock;
    const accent = cat?.color ?? "#64748B";
    return (
      <div
        key={act.id}
        onClick={() => canEdit && openEditActivity(act)}
        style={{ borderLeftColor: accent, borderLeftWidth: "3px" }}
        className={cn(
          "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 transition",
          canEdit && "cursor-pointer hover:border-[var(--primary)]",
          compact && "p-2.5"
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-bold tabular-nums text-[var(--text-muted)]">
                {act.hora_inicio} – {act.hora_fin}
              </span>
              {cat ? (
                <span
                  style={{ color: accent, borderColor: `${accent}40`, backgroundColor: `${accent}14` }}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                >
                  <CatIcon className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  {cat.nombre}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[15px] font-semibold leading-snug text-[var(--text)]">
              {act.titulo}
            </p>
            {(act.ubicacion || act.responsable) ? (
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[12px] text-[var(--text-muted)]">
                {act.ubicacion ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    {act.ubicacion}
                  </span>
                ) : null}
                {act.responsable ? (
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    {act.responsable}
                  </span>
                ) : null}
              </div>
            ) : null}
            {!compact && act.notas ? (
              <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">{act.notas}</p>
            ) : null}
          </div>
          {canEdit ? (
            <button
              type="button"
              aria-label={`Editar ${act.titulo}`}
              onClick={(e) => {
                e.stopPropagation();
                openEditActivity(act);
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  const renderDayContent = (tabId: string) => {
    const rawList =
      tabId === "__otros__"
        ? outOfRangeActivities
        : schedule.activities.filter((a) => a.fecha === tabId);
    const filtered = selectedCategoryId
      ? rawList.filter((a) => a.categoria_id === selectedCategoryId)
      : rawList;

    if (loading) {
      return (
        <div className="space-y-2.5 p-1">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]"
            />
          ))}
        </div>
      );
    }

    if (filtered.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <CalendarClock
            className="mx-auto h-8 w-8 text-[var(--text-muted)]"
            strokeWidth={1.5}
          />
          <p className="mt-2.5 text-[15px] font-semibold text-[var(--text)]">
            Sin actividades en este día
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">
            {selectedCategoryId
              ? "Probá quitando el filtro de categoría."
              : "Agregá la primera actividad para planificar la jornada."}
          </p>
          {canEdit ? (
            <button
              type="button"
              onClick={() => openNewActivity(tabId)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-[14px] font-semibold text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Nueva actividad
            </button>
          ) : null}
        </div>
      );
    }

    if (tabId === "__otros__") {
      return (
        <div className="space-y-2.5">
          {filtered.map((a) => (
            <div key={a.id} className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide tabular-nums text-[var(--text-muted)]">
                {formatShortDate(a.fecha)}
              </p>
              {renderActivityCard(a)}
            </div>
          ))}
        </div>
      );
    }

    const clusters = groupIntoParallelClusters(filtered);
    return (
      <div className="space-y-3">
        {clusters.map((cluster, idx) => {
          if (cluster.items.length === 1) {
            return renderActivityCard(cluster.items[0]);
          }
          const gridCols =
            cluster.items.length >= 3 ? "md:grid-cols-3" : "md:grid-cols-2";
          return (
            <div
              key={`${cluster.startTime}-${cluster.endTime}-${idx}`}
              className="space-y-2 rounded-2xl border border-[var(--border)] border-l-4 border-l-[var(--primary)] bg-[var(--surface-subtle)]/50 p-3"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide tabular-nums text-[var(--primary)]">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  En paralelo · {cluster.startTime} – {cluster.endTime}
                </span>
              </div>
              <div className={cn("grid grid-cols-1 gap-2", gridCols)}>
                {cluster.items.map((item) => renderActivityCard(item, true))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  if (!currentEvent) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <p className="text-[15px] font-semibold text-[var(--text)]">
          Seleccioná un campamento para ver su cronograma.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <MobilePageHeader
        title="Cronograma"
        count={schedule.activities.length}
        primaryAction={
          canEdit
            ? {
                label: "Nueva",
                icon: Plus,
                onClick: () => openNewActivity(),
              }
            : undefined
        }
        overflowTitle="Opciones del cronograma"
        overflowActions={[
          ...(canEdit
            ? [
                {
                  id: "cats",
                  label: "Gestionar categorías",
                  icon: Tag,
                  onClick: () => openCategoryForm(),
                },
                {
                  id: "overlap",
                  label: schedule.permitir_solapamiento_cronograma
                    ? "Bloquear actividades en paralelo"
                    : "Permitir actividades en paralelo",
                  description: schedule.permitir_solapamiento_cronograma
                    ? "Actualmente se permiten horarios simultáneos"
                    : "Actualmente se impiden choques de horario",
                  icon: Clock,
                  onClick: () => void handleToggleOverlap(),
                },
              ]
            : []),
          {
            id: "pdf",
            label: "Exportar PDF / Imprimir",
            icon: FileDown,
            onClick: () => void handleExportPdf(),
          },
        ]}
      />

      {/* Desktop Header */}
      <div className="hidden items-center justify-between gap-3 md:flex">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--text)]">
            Cronograma de Actividades
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {currentEvent.nombre} · {schedule.activities.length} actividades
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEdit ? (
            <button
              type="button"
              onClick={() => openNewActivity()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-white hover:opacity-95"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Nueva Actividad
            </button>
          ) : null}
          <div className="relative">
            <button
              type="button"
              aria-label="Más opciones del cronograma"
              onClick={() => setDesktopMenuOpen((v) => !v)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)]"
            >
              <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} />
            </button>
            {desktopMenuOpen ? (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-64 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-sm">
                {canEdit ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDesktopMenuOpen(false);
                        openCategoryForm();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Tag className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                      Gestionar categorías
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDesktopMenuOpen(false);
                        void handleToggleOverlap();
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                    >
                      <span>Permitir en paralelo</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          schedule.permitir_solapamiento_cronograma
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-stone-100 text-stone-600"
                        )}
                      >
                        {schedule.permitir_solapamiento_cronograma ? "Sí" : "No"}
                      </span>
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setDesktopMenuOpen(false);
                    void handleExportPdf();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                >
                  <FileDown className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
                  Exportar PDF / Imprimir
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Category Filter Strip (1 horizontal row) */}
      <div className="flex items-center gap-2 overflow-x-auto overscroll-x-contain pb-1 touch-pan-x">
        <button
          type="button"
          onClick={() => setSelectedCategoryId(null)}
          className={cn(
            "inline-flex min-h-[38px] shrink-0 items-center rounded-full border px-3.5 text-[12px] font-semibold transition",
            selectedCategoryId === null
              ? "border-[var(--primary)] bg-[var(--primary)] text-white"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
          )}
        >
          Todas
        </button>
        {schedule.categories.map((cat) => {
          const CatIcon = ICON_MAP[cat.icono] ?? Clock;
          const active = selectedCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(active ? null : cat.id)}
              style={
                active
                  ? { backgroundColor: cat.color, borderColor: cat.color, color: "#fff" }
                  : undefined
              }
              className={cn(
                "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-semibold transition",
                !active &&
                  "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              <CatIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              {cat.nombre}
            </button>
          );
        })}
      </div>

      {/* Days SwipeableTabPager */}
      {tabs.length > 0 ? (
        <SwipeableTabPager
          ariaLabel="Días del cronograma"
          activeTabId={activeDayTab || tabs[0].id}
          onTabChange={setActiveDayTab}
          tabs={tabs.map((t) => ({
            id: t.id,
            label: t.label,
            render: () => <div className="pt-2">{renderDayContent(t.id)}</div>,
          }))}
        />
      ) : null}

      {/* Mobile Action Menu */}
      <ActionBottomSheet
        open={menuOpen}
        title="Opciones del cronograma"
        onClose={() => setMenuOpen(false)}
        actions={[
          ...(canEdit
            ? [
                {
                  id: "cats",
                  label: "Gestionar categorías",
                  icon: Tag,
                  onClick: () => openCategoryForm(),
                },
                {
                  id: "overlap",
                  label: schedule.permitir_solapamiento_cronograma
                    ? "Bloquear actividades en paralelo"
                    : "Permitir actividades en paralelo",
                  description: schedule.permitir_solapamiento_cronograma
                    ? "Actualmente se permiten horarios simultáneos"
                    : "Actualmente se impiden choques de horario",
                  icon: Clock,
                  onClick: () => void handleToggleOverlap(),
                },
              ]
            : []),
          {
            id: "pdf",
            label: "Exportar PDF / Imprimir cronograma",
            icon: FileDown,
            onClick: () => void handleExportPdf(),
          },
        ]}
      />

      {/* Activity Create / Edit Modal */}
      <BottomSheet
        open={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
        title={editingActivity ? "Editar actividad" : "Nueva actividad"}
        subtitle={currentEvent.nombre}
      >
        <form onSubmit={handleSaveActivity} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
              Día *
            </label>
            <input
              type="date"
              required
              value={actFecha}
              onChange={(e) => setActFecha(e.target.value)}
              className="ios-date-input h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] tabular-nums text-[var(--text)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Hora inicio *
              </span>
              <input
                type="time"
                required
                value={actInicio}
                onChange={(e) => setActInicio(e.target.value)}
                className="ios-time-input h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] tabular-nums text-[var(--text)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--text)]">
                Hora fin *
              </span>
              <input
                type="time"
                required
                value={actFin}
                onChange={(e) => setActFin(e.target.value)}
                className="ios-time-input h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] tabular-nums text-[var(--text)]"
              />
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--text)]">
              Título *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={actTitulo}
              onChange={(e) => setActTitulo(e.target.value)}
              placeholder="Ej. Fogón y adoración"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] text-[var(--text)]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text)]">
                Categoría
              </label>
              <button
                type="button"
                onClick={() => openCategoryForm()}
                className="text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                + Crear categoría
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {schedule.categories.map((cat) => {
                const CatIcon = ICON_MAP[cat.icono] ?? Clock;
                const selected = actCategoriaId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActCategoriaId(selected ? "" : cat.id)}
                    style={
                      selected
                        ? { backgroundColor: cat.color, borderColor: cat.color, color: "#fff" }
                        : undefined
                    }
                    className={cn(
                      "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold",
                      !selected && "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                    )}
                  >
                    <CatIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {cat.nombre}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={actUbicacion}
              onChange={(e) => setActUbicacion(e.target.value)}
              placeholder="Lugar (opcional)"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] text-[var(--text)]"
            />
            <input
              type="text"
              value={actResponsable}
              onChange={(e) => setActResponsable(e.target.value)}
              placeholder="Responsable (opcional)"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] text-[var(--text)]"
            />
          </div>

          <textarea
            rows={2}
            value={actNotas}
            onChange={(e) => setActNotas(e.target.value)}
            placeholder="Notas u observaciones (opcional)"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-[15px] text-[var(--text)]"
          />

          {actError ? (
            <p
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              {actError}
            </p>
          ) : null}

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingActivity ? (
              <button
                type="button"
                onClick={() => void handleDeleteActivity(editingActivity)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                Eliminar
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setActivityModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border)] px-4 text-xs font-semibold text-[var(--text)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingAct}
                className="min-h-[44px] rounded-xl bg-[var(--primary)] px-5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {savingAct ? "Guardando..." : editingActivity ? "Guardar" : "Crear"}
              </button>
            </div>
          </div>
        </form>
      </BottomSheet>

      {/* Categories Management Modal */}
      <BottomSheet
        open={categoriesModalOpen}
        onClose={() => setCategoriesModalOpen(false)}
        title="Gestionar categorías"
        subtitle="Personalizá nombre, color e ícono"
      >
        <div className="space-y-4">
          <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
            {schedule.categories.map((cat) => {
              const CatIcon = ICON_MAP[cat.icono] ?? Clock;
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    >
                      <CatIcon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="truncate text-[14px] font-medium text-[var(--text)]">
                      {cat.nombre}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openCategoryForm(cat)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]"
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSaveCategory}
            className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]/50 p-3.5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {editingCat ? `Editando: ${editingCat.nombre}` : "Nueva categoría"}
            </p>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={catNombre}
              onChange={(e) => setCatNombre(e.target.value)}
              placeholder="Nombre (ej. Talleres)"
              className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            />
            <div className="flex flex-wrap items-center gap-2">
              {EDITORIAL_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setCatColor(hex)}
                  style={{ backgroundColor: hex }}
                  className={cn(
                    "h-8 w-8 rounded-full border-2",
                    catColor.toLowerCase() === hex.toLowerCase()
                      ? "border-[var(--text)]"
                      : "border-transparent"
                  )}
                />
              ))}
              <input
                type="color"
                aria-label="Color personalizado"
                value={catColor}
                onChange={(e) => setCatColor(e.target.value)}
                className="h-8 w-10 cursor-pointer rounded border border-[var(--border)] bg-transparent"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ICON_OPTIONS.map((name) => {
                const Ic = ICON_MAP[name];
                const selected = catIcono === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setCatIcono(name)}
                    className={cn(
                      "inline-flex h-9 w-9 items-center justify-center rounded-lg border",
                      selected
                        ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]"
                    )}
                  >
                    <Ic className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              {editingCat ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatNombre("");
                  }}
                  className="min-h-[40px] rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                >
                  Cancelar edición
                </button>
              ) : null}
              <button
                type="submit"
                disabled={savingCat}
                className="min-h-[40px] rounded-xl bg-[var(--primary)] px-4 text-xs font-semibold text-white"
              >
                {savingCat
                  ? "Guardando..."
                  : editingCat
                    ? "Actualizar"
                    : "Agregar categoría"}
              </button>
            </div>
          </form>
        </div>
      </BottomSheet>
    </div>
  );
}
