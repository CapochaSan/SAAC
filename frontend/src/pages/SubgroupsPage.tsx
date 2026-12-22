import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BedDouble,
  BookOpen,
  ClipboardList,
  FileText,
  LayoutGrid,
  List,
  Plus,
  Trophy,
} from "lucide-react";
import {
  TEAM_COLOR_PRESETS,
  TeamColorPicker,
} from "@/components/subgroups/TeamCard";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Card } from "@/components/ui/Card";
import {
  DragDropBoard,
  type BoardColumn,
  type BoardParticipant,
} from "@/components/ui/DragDropBoard";
import { SearchInput } from "@/components/ui/SearchInput";
import { PageListSkeleton } from "@/components/ui/Skeleton";
import { useEffectiveRoles } from "@/hooks/useEffectiveRoles";
import {
  useEventEnrollmentsQuery,
  useSubgroupsQuery,
} from "@/hooks/useSaacQueries";
import { saacApi } from "@/lib/api";
import { canManageSubgroups, cn } from "@/lib/utils";
import { useAppStore } from "@/store/useAppStore";
import { useSnackbarStore } from "@/store/useSnackbarStore";
import type { Sexo, TipoGrupo } from "@/types/saac";

const DIMENSIONS: Array<{
  id: TipoGrupo;
  label: string;
  icon: typeof Trophy;
  defaultGroups: string[];
}> = [
  {
    id: "EQUIPO_COMPETICION",
    label: "Equipos",
    icon: Trophy,
    defaultGroups: ["Equipo 1", "Equipo 2"],
  },
  {
    id: "HABITACION",
    label: "Habitaciones",
    icon: BedDouble,
    defaultGroups: ["Dormitorio Femenino A", "Dormitorio Masculino A"],
  },
  {
    id: "DEVOCIONAL",
    label: "Devocionales",
    icon: BookOpen,
    defaultGroups: ["Devocional Grupo 1", "Devocional Grupo 2"],
  },
  {
    id: "CUADRANTE_SERVICIO",
    label: "Servicio",
    icon: ClipboardList,
    defaultGroups: ["Vajilla y Comedor", "Orden General"],
  },
];

interface DraftGroupMeta {
  nombre_grupo: string;
  color?: string | null;
  cupo_maximo?: number | null;
  sexo_permitido?: Sexo | null;
}

interface PreviousAssignmentSnapshot {
  nombre_grupo: string;
  es_capitan: boolean;
  cupo_maximo?: number | null;
  color?: string | null;
  sexo_permitido?: Sexo | null;
}

export function SubgroupsPage() {
  const roles = useEffectiveRoles();
  const canEdit = canManageSubgroups(roles);
  const activeEventId = useAppStore((s) => s.activeEventId);
  const quickNewSubgroupTick = useAppStore((s) => s.quickNewSubgroupTick);
  const showSnackbar = useSnackbarStore((s) => s.show);
  const queryClient = useQueryClient();

  const [tipoGrupo, setTipoGrupo] = useState<TipoGrupo>("EQUIPO_COMPETICION");
  const [sexFilter, setSexFilter] = useState<"ALL" | Sexo>("ALL");
  const [groupFilter, setGroupFilter] = useState<"ALL" | "LIBRES" | "LLENOS">(
    "ALL"
  );
  const [groupSearch, setGroupSearch] = useState("");
  const [viewMode, setViewMode] = useState<"compact" | "expanded">("compact");
  const [searchQuery, setSearchQuery] = useState("");
  const [mutating, setMutating] = useState(false);

  // Start with empty drafts so we NEVER inject ghost "Equipo 1/2" when real teams already exist
  const [draftGroups, setDraftGroups] = useState<
    Record<TipoGrupo, DraftGroupMeta[]>
  >({
    EQUIPO_COMPETICION: [],
    HABITACION: [],
    DEVOCIONAL: [],
    CUADRANTE_SERVICIO: [],
  });

  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState(TEAM_COLOR_PRESETS[2].hex);
  const [newGroupCupo, setNewGroupCupo] = useState("8");
  const [newGroupSex, setNewGroupSex] = useState<"" | Sexo>("");

  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameColor, setRenameColor] = useState(TEAM_COLOR_PRESETS[0].hex);
  const [renaming, setRenaming] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Open Create Group BottomSheet when triggered by the Contextual FAB
  useEffect(() => {
    if (quickNewSubgroupTick > 0 && canEdit) {
      setNewGroupOpen(true);
    }
  }, [canEdit, quickNewSubgroupTick]);

  const { data: enrollments = [], isLoading: enrollmentsLoading } =
    useEventEnrollmentsQuery(activeEventId);
  const { data: subgroupsData, isLoading: subgroupsLoading } =
    useSubgroupsQuery(activeEventId, tipoGrupo);

  const { columns, unassigned, currentGroupByInscription } = useMemo(() => {
    const serverGroups = subgroupsData?.grupos ?? [];
    const assignedIds = new Set<number>();
    const prevGroupMap = new Map<number, PreviousAssignmentSnapshot>();

    const colMap = new Map<string, BoardColumn>();

    // Seed with draft/default empty columns
    for (const draft of draftGroups[tipoGrupo]) {
      colMap.set(draft.nombre_grupo, {
        nombre_grupo: draft.nombre_grupo,
        color: draft.color ?? null,
        cupo_maximo: draft.cupo_maximo ?? null,
        sexo_permitido: draft.sexo_permitido ?? null,
        members: [],
      });
    }

    // Merge server-persisted groups
    for (const grp of serverGroups) {
      const members: BoardParticipant[] = grp.integrantes.map((m) => {
        assignedIds.add(m.inscripcion_id);
        prevGroupMap.set(m.inscripcion_id, {
          nombre_grupo: grp.nombre_grupo,
          es_capitan: m.es_capitan,
          cupo_maximo: grp.cupo_maximo,
          color: grp.color ?? null,
          sexo_permitido: grp.sexo_permitido ?? null,
        });
        return {
          inscripcion_id: m.inscripcion_id,
          nombre_completo: m.nombre_completo,
          dni: m.dni,
          sexo: m.sexo,
          rol_evento: m.rol_evento,
          es_capitan: m.es_capitan,
        };
      });

      colMap.set(grp.nombre_grupo, {
        nombre_grupo: grp.nombre_grupo,
        color: grp.color ?? colMap.get(grp.nombre_grupo)?.color ?? null,
        cupo_maximo:
          grp.cupo_maximo ?? colMap.get(grp.nombre_grupo)?.cupo_maximo ?? null,
        sexo_permitido:
          grp.sexo_permitido ??
          colMap.get(grp.nombre_grupo)?.sexo_permitido ??
          null,
        members,
      });
    }

    let cols = Array.from(colMap.values());
    if (sexFilter !== "ALL") {
      cols = cols.filter(
        (c) =>
          c.sexo_permitido === sexFilter ||
          (!c.sexo_permitido &&
            c.members.some((m) => m.sexo === sexFilter))
      );
    }
    const gq = groupSearch.trim().toLowerCase();
    if (gq) {
      cols = cols.filter((c) => c.nombre_grupo.toLowerCase().includes(gq));
    }
    if (groupFilter === "LIBRES") {
      cols = cols.filter(
        (c) => c.cupo_maximo == null || c.members.length < c.cupo_maximo
      );
    } else if (groupFilter === "LLENOS") {
      cols = cols.filter(
        (c) => c.cupo_maximo != null && c.members.length >= c.cupo_maximo
      );
    }

    const unassignedList: BoardParticipant[] = enrollments
      .filter((enr) => !assignedIds.has(enr.id) && enr.persona)
      .filter((enr) => sexFilter === "ALL" || enr.persona?.sexo === sexFilter)
      .map((enr) => ({
        inscripcion_id: enr.id,
        nombre_completo: enr.persona!.nombre_completo,
        dni: enr.persona!.dni,
        sexo: enr.persona!.sexo,
        rol_evento: enr.rol_evento,
      }));

    return {
      columns: cols,
      unassigned: unassignedList,
      currentGroupByInscription: prevGroupMap,
    };
  }, [
    draftGroups,
    enrollments,
    groupFilter,
    groupSearch,
    sexFilter,
    subgroupsData?.grupos,
    tipoGrupo,
  ]);

  // Keep emptied groups visible on the board so removing/moving the last member doesn't make the card disappear
  const preserveEmptiedGroups = (
    leavingIds: Set<number>,
    excludeGroupName?: string
  ) => {
    const groupsBecomingEmpty = columns.filter(
      (col) =>
        col.nombre_grupo !== excludeGroupName &&
        col.members.length > 0 &&
        col.members.every((m) => leavingIds.has(m.inscripcion_id))
    );
    if (groupsBecomingEmpty.length === 0) return;

    setDraftGroups((prev) => {
      const existing = prev[tipoGrupo];
      const byName = new Map(existing.map((g) => [g.nombre_grupo, g]));
      for (const col of groupsBecomingEmpty) {
        if (!byName.has(col.nombre_grupo)) {
          byName.set(col.nombre_grupo, {
            nombre_grupo: col.nombre_grupo,
            color: col.color ?? null,
            cupo_maximo: col.cupo_maximo ?? null,
            sexo_permitido: col.sexo_permitido ?? null,
          });
        }
      }
      return {
        ...prev,
        [tipoGrupo]: Array.from(byName.values()),
      };
    });
  };

  const handleAssignMembers = async (
    participants: BoardParticipant[],
    targetGroupName: string,
    options?: {
      es_capitan?: boolean;
      cupo_maximo?: number | null;
      color?: string | null;
      sexo_permitido?: Sexo | null;
    }
  ): Promise<boolean> => {
    if (!activeEventId || participants.length === 0) return false;

    const toAssign = participants.filter(
      (p) =>
        currentGroupByInscription.get(p.inscripcion_id)?.nombre_grupo !==
        targetGroupName
    );
    if (toAssign.length === 0) return true;

    const previousById = new Map<
      number,
      PreviousAssignmentSnapshot | undefined
    >();
    let movedCount = 0;
    for (const p of toAssign) {
      const prev = currentGroupByInscription.get(p.inscripcion_id);
      previousById.set(p.inscripcion_id, prev);
      if (prev) movedCount += 1;
    }

    const leavingIds = new Set(toAssign.map((p) => p.inscripcion_id));

    setMutating(true);
    try {
      await saacApi.assignSubgroups(
        activeEventId,
        toAssign.map((participant) => ({
          inscripcion_id: participant.inscripcion_id,
          tipo_grupo: tipoGrupo,
          nombre_grupo: targetGroupName,
          color:
            tipoGrupo === "EQUIPO_COMPETICION"
              ? options?.color ?? null
              : null,
          es_capitan: options?.es_capitan ?? false,
          cupo_maximo:
            tipoGrupo === "HABITACION" ? options?.cupo_maximo ?? null : null,
          sexo_permitido:
            tipoGrupo === "HABITACION"
              ? options?.sexo_permitido ?? null
              : null,
        }))
      );

      preserveEmptiedGroups(leavingIds, targetGroupName);

      await queryClient.invalidateQueries({
        queryKey: ["subgroups", activeEventId, tipoGrupo],
      });

      const currentTipo = tipoGrupo;
      const currentEvent = activeEventId;

      const message =
        toAssign.length === 1
          ? movedCount === 1
            ? `${toAssign[0].nombre_completo} movido a "${targetGroupName}".`
            : `${toAssign[0].nombre_completo} asignado a "${targetGroupName}".`
          : movedCount === toAssign.length
          ? `${toAssign.length} participantes movidos a "${targetGroupName}".`
          : `${toAssign.length} participantes asignados a "${targetGroupName}".`;

      showSnackbar({
        message,
        tone: "success",
        onUndo: async () => {
          const restoreAssignments = toAssign
            .map((p) => {
              const prev = previousById.get(p.inscripcion_id);
              if (!prev) return null;
              return {
                inscripcion_id: p.inscripcion_id,
                tipo_grupo: currentTipo,
                nombre_grupo: prev.nombre_grupo,
                color: prev.color ?? null,
                es_capitan: prev.es_capitan,
                cupo_maximo: prev.cupo_maximo ?? null,
                sexo_permitido: prev.sexo_permitido ?? null,
              };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);

          const toUnassignIds = toAssign
            .filter((p) => !previousById.get(p.inscripcion_id))
            .map((p) => p.inscripcion_id);

          if (restoreAssignments.length > 0) {
            await saacApi.assignSubgroups(currentEvent, restoreAssignments);
          }
          if (toUnassignIds.length > 0) {
            await saacApi.unassignSubgroups(
              currentEvent,
              currentTipo,
              toUnassignIds
            );
          }
          await queryClient.invalidateQueries({
            queryKey: ["subgroups", currentEvent, currentTipo],
          });
        },
      });
      return true;
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo asignar los participantes.",
        tone: "error",
      });
      return false;
    } finally {
      setMutating(false);
    }
  };

  const handleRemoveMembers = async (
    participants: BoardParticipant[]
  ): Promise<boolean> => {
    if (!activeEventId || participants.length === 0) return false;

    const assignedItems = participants
      .map((p) => ({
        participant: p,
        previous: currentGroupByInscription.get(p.inscripcion_id),
      }))
      .filter(
        (
          entry
        ): entry is {
          participant: BoardParticipant;
          previous: PreviousAssignmentSnapshot;
        } => Boolean(entry.previous)
      );

    if (assignedItems.length === 0) return true;

    const idsToRemove = assignedItems.map((e) => e.participant.inscripcion_id);
    const leavingIds = new Set(idsToRemove);

    setMutating(true);
    try {
      await saacApi.unassignSubgroups(activeEventId, tipoGrupo, idsToRemove);

      preserveEmptiedGroups(leavingIds);

      await queryClient.invalidateQueries({
        queryKey: ["subgroups", activeEventId, tipoGrupo],
      });

      const currentTipo = tipoGrupo;
      const currentEvent = activeEventId;

      const message =
        assignedItems.length === 1
          ? `${assignedItems[0].participant.nombre_completo} quitado de "${assignedItems[0].previous.nombre_grupo}".`
          : `${assignedItems.length} participantes quitados de sus grupos.`;

      showSnackbar({
        message,
        tone: "info",
        onUndo: async () => {
          await saacApi.assignSubgroups(
            currentEvent,
            assignedItems.map(({ participant, previous }) => ({
              inscripcion_id: participant.inscripcion_id,
              tipo_grupo: currentTipo,
              nombre_grupo: previous.nombre_grupo,
              color: previous.color ?? null,
              es_capitan: previous.es_capitan,
              cupo_maximo: previous.cupo_maximo ?? null,
              sexo_permitido: previous.sexo_permitido ?? null,
            }))
          );
          await queryClient.invalidateQueries({
            queryKey: ["subgroups", currentEvent, currentTipo],
          });
        },
      });
      return true;
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo quitar al participante del grupo.",
        tone: "error",
      });
      return false;
    } finally {
      setMutating(false);
    }
  };

  const handleToggleCaptain = async (
    participant: BoardParticipant,
    groupName: string
  ) => {
    if (!activeEventId) return;
    const nextCaptain = !participant.es_capitan;
    try {
      await saacApi.assignSubgroups(activeEventId, [
        {
          inscripcion_id: participant.inscripcion_id,
          tipo_grupo: "EQUIPO_COMPETICION",
          nombre_grupo: groupName,
          es_capitan: nextCaptain,
        },
      ]);
      await queryClient.invalidateQueries({
        queryKey: ["subgroups", activeEventId, "EQUIPO_COMPETICION"],
      });
      showSnackbar({
        message: nextCaptain
          ? `${participant.nombre_completo} designado Capitán (C) de ${groupName}.`
          : `Se quitó la capitanía a ${participant.nombre_completo}.`,
        tone: "info",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error actualizando capitanía.",
        tone: "error",
      });
    }
  };

  const handleCreateDraftGroup = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newGroupName.trim();
    if (trimmed.length < 2) return;

    setDraftGroups((prev) => ({
      ...prev,
      [tipoGrupo]: [
        ...prev[tipoGrupo].filter((g) => g.nombre_grupo !== trimmed),
        {
          nombre_grupo: trimmed,
          color: tipoGrupo === "EQUIPO_COMPETICION" ? newGroupColor : null,
          cupo_maximo:
            tipoGrupo === "HABITACION" && newGroupCupo
              ? Number(newGroupCupo)
              : null,
          sexo_permitido:
            tipoGrupo === "HABITACION" && newGroupSex ? newGroupSex : null,
        },
      ],
    }));
    setNewGroupName("");
    setNewGroupOpen(false);
    showSnackbar({
      message: `Grupo "${trimmed}" listo para recibir participantes.`,
      tone: "info",
    });
  };

  const handleOpenRenameTeam = (
    currentName: string,
    currentColor?: string | null
  ) => {
    setRenameTarget(currentName);
    setRenameValue(currentName);
    setRenameColor(currentColor || TEAM_COLOR_PRESETS[0].hex);
  };

  const handleRenameTeamSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (trimmed.length < 2) return;

    const existsOnServer = (subgroupsData?.grupos ?? []).some(
      (g) => g.nombre_grupo === renameTarget
    );

    setRenaming(true);
    try {
      if (existsOnServer && activeEventId) {
        await saacApi.renameSubgroup(
          activeEventId,
          tipoGrupo,
          renameTarget,
          trimmed,
          tipoGrupo === "EQUIPO_COMPETICION" ? renameColor : undefined
        );
        await queryClient.invalidateQueries({
          queryKey: ["subgroups", activeEventId, tipoGrupo],
        });
      }

      setDraftGroups((prev) => ({
        ...prev,
        [tipoGrupo]: prev[tipoGrupo].map((g) =>
          g.nombre_grupo === renameTarget
            ? {
                ...g,
                nombre_grupo: trimmed,
                color:
                  tipoGrupo === "EQUIPO_COMPETICION" ? renameColor : g.color,
              }
            : g
        ),
      }));

      showSnackbar({
        message: `Grupo "${trimmed}" actualizado correctamente.`,
        tone: "success",
      });
      setRenameTarget(null);
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "No se pudo actualizar el grupo.",
        tone: "error",
      });
    } finally {
      setRenaming(false);
    }
  };

  const handleExportTeamsPdf = async () => {
    if (!activeEventId) return;
    setExportingPdf(true);
    try {
      await saacApi.downloadReport(activeEventId, {
        report_type: "subgroups",
        format: "pdf",
        tipo_grupo: tipoGrupo,
      });
      showSnackbar({
        message: "PDF de grupos descargado con colores y capitanes.",
        tone: "success",
      });
    } catch (err) {
      showSnackbar({
        message:
          err instanceof Error
            ? err.message
            : "Error generando PDF de equipos.",
        tone: "error",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
            Grupos
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Organizá equipos con capitanes, habitaciones, devocionales y turnos
            de servicio
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPdf || !activeEventId}
            onClick={handleExportTeamsPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-light px-3.5 py-2 text-xs font-bold text-stone-800 transition hover:border-pine-500 disabled:opacity-60 dark:border-stone-700 dark:bg-surface-dark dark:text-stone-100"
          >
            <FileText className="h-3.5 w-3.5 text-terracotta-500" />
            {exportingPdf ? "Generando..." : "Exportar PDF"}
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => setNewGroupOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Nuevo{" "}
              {tipoGrupo === "HABITACION"
                ? "Dormitorio"
                : tipoGrupo === "EQUIPO_COMPETICION"
                ? "Equipo"
                : "Grupo"}
            </button>
          )}
        </div>
      </div>

      {/* Dimension tabs + Search + Sex filter */}
      <Card className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
            {DIMENSIONS.map((dim) => {
              const Icon = dim.icon;
              const active = tipoGrupo === dim.id;
              return (
                <button
                  key={dim.id}
                  type="button"
                  onClick={() => setTipoGrupo(dim.id)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition",
                    active
                      ? "bg-pine-600 text-white"
                      : "bg-surface-subtle text-stone-700 hover:bg-stone-200/70 dark:bg-surface-darkSubtle dark:text-stone-300"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {dim.label}
                </button>
              );
            })}
          </div>

          {/* Sex filter (especially key for RF-4.2 Rooms) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-stone-500">Sexo:</span>
            {[
              { id: "ALL" as const, label: "Todos" },
              { id: "F" as const, label: "Femenino (F)" },
              { id: "M" as const, label: "Masculino (M)" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSexFilter(opt.id)}
                className={cn(
                  "rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition",
                  sexFilter === opt.id
                    ? "border-terracotta-500 bg-terracotta-50 text-terracotta-600 dark:bg-orange-950/60 dark:text-orange-300"
                    : "border-stone-200 bg-surface-light text-stone-600 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Participant & Group Search + Filters + View Mode */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="md:col-span-5">
            <SearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              debounceMs={120}
              placeholder="Buscar participante por nombre o DNI..."
            />
          </div>
          <div className="md:col-span-4">
            <SearchInput
              value={groupSearch}
              onChange={setGroupSearch}
              debounceMs={120}
              placeholder="Buscar grupo (ej. Pieza Angie)..."
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-3">
            <select
              aria-label="Filtrar grupos por ocupación"
              value={groupFilter}
              onChange={(e) =>
                setGroupFilter(e.target.value as "ALL" | "LIBRES" | "LLENOS")
              }
              className="h-9 flex-1 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
            >
              <option value="ALL">Todos los grupos</option>
              <option value="LIBRES">Con lugares libres</option>
              <option value="LLENOS">Llenos</option>
            </select>
            <div className="inline-flex rounded-xl border border-stone-200 bg-surface-subtle p-0.5 dark:border-stone-700 dark:bg-surface-darkSubtle">
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                title="Vista compacta"
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition",
                  viewMode === "compact"
                    ? "bg-white text-pine-700 shadow-sm dark:bg-stone-800 dark:text-pine-300"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Compacta
              </button>
              <button
                type="button"
                onClick={() => setViewMode("expanded")}
                title="Vista expandida"
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition",
                  viewMode === "expanded"
                    ? "bg-white text-pine-700 shadow-sm dark:bg-stone-800 dark:text-pine-300"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400"
                )}
              >
                <List className="h-3.5 w-3.5" />
                Expandida
              </button>
            </div>
          </div>
        </div>
      </Card>

      {/* Drag & Drop + Multi-Select + Quick Move/Remove Board */}
      {(subgroupsLoading || enrollmentsLoading) && !subgroupsData ? (
        <PageListSkeleton rows={6} withStats={false} />
      ) : (
        <DragDropBoard
          tipoGrupo={tipoGrupo}
          unassigned={unassigned}
          columns={columns}
          canEdit={canEdit}
          searchQuery={searchQuery}
          viewMode={viewMode}
          isBusy={mutating}
          onAssignMembers={handleAssignMembers}
          onRemoveMembers={handleRemoveMembers}
          onToggleCaptain={handleToggleCaptain}
          onRenameTeam={handleOpenRenameTeam}
        />
      )}

      {/* Rename & Customize Group BottomSheet (works for ALL 4 dimensions!) */}
      <BottomSheet
        open={Boolean(renameTarget)}
        onClose={() => !renaming && setRenameTarget(null)}
        title={
          tipoGrupo === "EQUIPO_COMPETICION"
            ? "Personalizar Equipo"
            : tipoGrupo === "HABITACION"
            ? "Renombrar Habitación"
            : "Renombrar Grupo"
        }
        subtitle={
          renameTarget
            ? `Editando "${renameTarget}"`
            : "Modificá el nombre del grupo"
        }
      >
        <form onSubmit={handleRenameTeamSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-stone-700 dark:text-stone-300">
              Nombre del grupo
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={150}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              placeholder="Ej. Equipo Celeste / Cabaña 1"
              className="h-11 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm text-stone-900 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
            />
          </div>

          {tipoGrupo === "EQUIPO_COMPETICION" && (
            <TeamColorPicker value={renameColor} onChange={setRenameColor} />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="h-10 rounded-xl border border-stone-200 px-4 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:text-stone-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={renaming}
              style={
                tipoGrupo === "EQUIPO_COMPETICION"
                  ? { backgroundColor: renameColor }
                  : undefined
              }
              className="h-10 rounded-xl bg-pine-600 px-5 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-60"
            >
              {renaming ? "Guardando..." : "Guardar Cambios"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Create New Group / Room BottomSheet */}
      <BottomSheet
        open={newGroupOpen}
        onClose={() => setNewGroupOpen(false)}
        title={
          tipoGrupo === "HABITACION"
            ? "Crear Nueva Habitación"
            : "Crear Nuevo Grupo"
        }
        subtitle="El grupo se persistirá al asignar su primer participante"
      >
        <form onSubmit={handleCreateDraftGroup} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Nombre del Grupo
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder={
                tipoGrupo === "HABITACION"
                  ? "Ej. Cabaña Femenina B"
                  : "Ej. Equipo 3"
              }
              className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
            />
          </div>

          {tipoGrupo === "EQUIPO_COMPETICION" && (
            <TeamColorPicker
              value={newGroupColor}
              onChange={setNewGroupColor}
            />
          )}

          {tipoGrupo === "HABITACION" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Cupo Máximo de Camas
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={newGroupCupo}
                  onChange={(e) => setNewGroupCupo(e.target.value)}
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Segregación de Sexo
                </label>
                <select
                  value={newGroupSex}
                  onChange={(e) => setNewGroupSex(e.target.value as "" | Sexo)}
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light px-3 text-sm dark:border-stone-700 dark:bg-surface-darkSubtle"
                >
                  <option value="">Automática según 1° integrante</option>
                  <option value="F">Solo Femenino (F)</option>
                  <option value="M">Solo Masculino (M)</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewGroupOpen(false)}
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white hover:bg-pine-700"
            >
              Agregar al Tablero
            </button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
