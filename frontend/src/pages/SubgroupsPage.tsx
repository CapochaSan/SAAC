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
  Search,
  Trophy,
} from "lucide-react";
import {
  ActiveFilterChips,
  FilterBottomSheet,
  FilterTriggerButton,
  type ActiveFilterChip,
} from "@/components/mobile/FilterBottomSheet";
import { MobilePageHeader } from "@/components/mobile/MobilePageHeader";
import { SwipeableTabPager } from "@/components/mobile/SwipeableTabPager";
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

interface SubgroupDimensionPanelProps {
  eventId: number | null;
  dimension: TipoGrupo;
  drafts: DraftGroupMeta[];
  enrollments: ReturnType<typeof useEventEnrollmentsQuery>["data"];
  enrollmentsLoading: boolean;
  sexFilter: "ALL" | Sexo;
  selectedGroupFilterName: string;
  groupSearch: string;
  unifiedMobileQuery: string;
  groupFilter: "ALL" | "LIBRES" | "LLENOS";
  canEdit: boolean;
  searchQuery: string;
  viewMode: "compact" | "expanded";
  mobileSubView: "unassigned" | "groups";
  isBusy: boolean;
  onAssignMembers: (
    participants: BoardParticipant[],
    targetGroupName: string,
    options?: {
      es_capitan?: boolean;
      cupo_maximo?: number | null;
      color?: string | null;
      sexo_permitido?: Sexo | null;
    }
  ) => void | Promise<boolean>;
  onRemoveMembers: (participants: BoardParticipant[]) => void | Promise<boolean>;
  onToggleCaptain: (participant: BoardParticipant, groupName: string) => void;
  onRenameTeam: (groupName: string) => void;
}

function SubgroupDimensionPanel({
  eventId,
  dimension,
  drafts,
  enrollments = [],
  enrollmentsLoading,
  sexFilter,
  selectedGroupFilterName,
  groupSearch,
  unifiedMobileQuery,
  groupFilter,
  canEdit,
  searchQuery,
  viewMode,
  mobileSubView,
  isBusy,
  onAssignMembers,
  onRemoveMembers,
  onToggleCaptain,
  onRenameTeam,
}: SubgroupDimensionPanelProps) {
  const { data: subgroupsData, isLoading: subgroupsLoading } =
    useSubgroupsQuery(eventId, dimension);

  const { columns, unassigned } = useMemo(() => {
    const serverGroups = subgroupsData?.grupos ?? [];
    const assignedIds = new Set<number>();
    const colMap = new Map<string, BoardColumn>();

    for (const draft of drafts) {
      colMap.set(draft.nombre_grupo, {
        nombre_grupo: draft.nombre_grupo,
        color: draft.color ?? null,
        cupo_maximo: draft.cupo_maximo ?? null,
        sexo_permitido: draft.sexo_permitido ?? null,
        members: [],
      });
    }

    for (const grp of serverGroups) {
      const members: BoardParticipant[] = grp.integrantes.map((m) => {
        assignedIds.add(m.inscripcion_id);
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
          (!c.sexo_permitido && c.members.some((m) => m.sexo === sexFilter))
      );
    }
    if (selectedGroupFilterName !== "ALL") {
      cols = cols.filter((c) => c.nombre_grupo === selectedGroupFilterName);
    }
    const gq = (groupSearch.trim() || unifiedMobileQuery.trim()).toLowerCase();
    if (gq) {
      cols = cols.filter(
        (c) =>
          c.nombre_grupo.toLowerCase().includes(gq) ||
          (Boolean(unifiedMobileQuery.trim()) &&
            c.members.some(
              (m) =>
                m.nombre_completo.toLowerCase().includes(gq) ||
                m.dni.toLowerCase().includes(gq)
            ))
      );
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

    return { columns: cols, unassigned: unassignedList };
  }, [
    drafts,
    enrollments,
    groupFilter,
    groupSearch,
    selectedGroupFilterName,
    sexFilter,
    subgroupsData?.grupos,
    unifiedMobileQuery,
  ]);

  if ((subgroupsLoading || enrollmentsLoading) && !subgroupsData) {
    return <PageListSkeleton rows={6} withStats={false} />;
  }

  return (
    <DragDropBoard
      tipoGrupo={dimension}
      unassigned={unassigned}
      columns={columns}
      canEdit={canEdit}
      searchQuery={searchQuery}
      viewMode={viewMode}
      mobileSubView={mobileSubView}
      isBusy={isBusy}
      onAssignMembers={onAssignMembers}
      onRemoveMembers={onRemoveMembers}
      onToggleCaptain={onToggleCaptain}
      onRenameTeam={onRenameTeam}
    />
  );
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
  const [unifiedMobileQuery, setUnifiedMobileQuery] = useState("");
  const [selectedGroupFilterName, setSelectedGroupFilterName] = useState("ALL");
  const [mobileSubView, setMobileSubView] = useState<"unassigned" | "groups">(
    "unassigned"
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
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
  const { data: subgroupsData } = useSubgroupsQuery(activeEventId, tipoGrupo);

  const { columns, allGroupNames, unassigned, currentGroupByInscription } = useMemo(() => {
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

    const allCols = Array.from(colMap.values());
    const allGroupNamesList = allCols.map((c) => c.nombre_grupo);
    let cols = allCols;
    if (sexFilter !== "ALL") {
      cols = cols.filter(
        (c) =>
          c.sexo_permitido === sexFilter ||
          (!c.sexo_permitido &&
            c.members.some((m) => m.sexo === sexFilter))
      );
    }
    if (selectedGroupFilterName !== "ALL") {
      cols = cols.filter((c) => c.nombre_grupo === selectedGroupFilterName);
    }
    const gq = (groupSearch.trim() || unifiedMobileQuery.trim()).toLowerCase();
    if (gq) {
      cols = cols.filter(
        (c) =>
          c.nombre_grupo.toLowerCase().includes(gq) ||
          (Boolean(unifiedMobileQuery.trim()) &&
            c.members.some(
              (m) =>
                m.nombre_completo.toLowerCase().includes(gq) ||
                m.dni.toLowerCase().includes(gq)
            ))
      );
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
      allGroupNames: allGroupNamesList,
      unassigned: unassignedList,
      currentGroupByInscription: prevGroupMap,
    };
  }, [
    draftGroups,
    enrollments,
    groupFilter,
    groupSearch,
    selectedGroupFilterName,
    sexFilter,
    subgroupsData?.grupos,
    tipoGrupo,
    unifiedMobileQuery,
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

  useEffect(() => {
    setSelectedGroupFilterName("ALL");
  }, [tipoGrupo]);

  const effectiveSearchQuery = unifiedMobileQuery || searchQuery;

  const clearMobileFilters = () => {
    setSexFilter("ALL");
    setSelectedGroupFilterName("ALL");
    setGroupFilter("ALL");
    setViewMode("compact");
  };

  const mobileFilterChips: ActiveFilterChip[] = [
    ...(sexFilter !== "ALL"
      ? [
          {
            id: "sex",
            label: `Sexo: ${sexFilter === "F" ? "Femenino" : "Masculino"}`,
            onRemove: () => setSexFilter("ALL"),
          },
        ]
      : []),
    ...(selectedGroupFilterName !== "ALL"
      ? [
          {
            id: "grp",
            label: selectedGroupFilterName,
            onRemove: () => setSelectedGroupFilterName("ALL"),
          },
        ]
      : []),
    ...(groupFilter !== "ALL"
      ? [
          {
            id: "occ",
            label: groupFilter === "LIBRES" ? "Con libres" : "Llenos",
            onRemove: () => setGroupFilter("ALL"),
          },
        ]
      : []),
    ...(viewMode === "expanded"
      ? [
          {
            id: "dens",
            label: "Vista expandida",
            onRemove: () => setViewMode("compact"),
          },
        ]
      : []),
  ];

  const newGroupLabel =
    tipoGrupo === "HABITACION"
      ? "Nuevo Dormitorio"
      : tipoGrupo === "EQUIPO_COMPETICION"
      ? "Nuevo Equipo"
      : "Nuevo Grupo";

  return (
    <div>
      <SwipeableTabPager
        ariaLabel="Categorías de grupos"
        activeTabId={tipoGrupo}
        onTabChange={setTipoGrupo}
        hideTabBarOnDesktop={true}
        headerSlot={
          <div className="space-y-2 pb-2 md:space-y-4 md:pb-0">
            <MobilePageHeader
              title="Grupos"
              primaryAction={
                canEdit
                  ? {
                      label: "Nuevo",
                      icon: Plus,
                      onClick: () => setNewGroupOpen(true),
                    }
                  : undefined
              }
              overflowTitle="Acciones de Grupos"
              overflowActions={[
                {
                  id: "grp-export-pdf",
                  label: exportingPdf ? "Generando PDF..." : "Exportar PDF",
                  description: `Descargar listado de ${DIMENSIONS.find((d) => d.id === tipoGrupo)?.label.toLowerCase() ?? "grupos"}`,
                  icon: FileText,
                  tone: "terracotta",
                  disabled: exportingPdf || !activeEventId,
                  onClick: () => void handleExportTeamsPdf(),
                },
              ]}
            />

            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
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
                  <FileText className="h-3.5 w-3.5 text-terracotta-500" strokeWidth={1.75} />
                  {exportingPdf ? "Generando..." : "Exportar PDF"}
                </button>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setNewGroupOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {newGroupLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        }
        tabs={DIMENSIONS.map((dim) => {
          const Icon = dim.icon;
          return {
            id: dim.id,
            label: dim.label,
            icon: <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />,
            render: () => (
              <div className="space-y-2.5 md:space-y-4">
                {/* Mobile: compact 2-row search/filter/view */}
                <div className="space-y-2.5 md:hidden">

        {/* Row 1: unified search + Filters sheet trigger */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={unifiedMobileQuery}
              onChange={(e) => setUnifiedMobileQuery(e.target.value)}
              placeholder="Buscar persona o grupo..."
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-[15px] text-[var(--text)] outline-none focus:border-pine-500"
            />
          </div>
          <FilterTriggerButton
            activeCount={mobileFilterChips.length}
            onClick={() => setMobileFiltersOpen(true)}
          />
        </div>

        <ActiveFilterChips
          chips={mobileFilterChips}
          onClearAll={clearMobileFilters}
        />

        {/* Row 2: 2-option segmented pill */}
        <div className="grid h-10 grid-cols-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1">
          <button
            type="button"
            onClick={() => setMobileSubView("unassigned")}
            className={cn(
              "rounded-lg text-[13px] font-medium tabular-nums transition",
              mobileSubView === "unassigned"
                ? "bg-[var(--surface)] text-[var(--text)]"
                : "text-[var(--text-muted)]"
            )}
          >
            Sin Asignar ({unassigned.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileSubView("groups")}
            className={cn(
              "rounded-lg text-[13px] font-medium tabular-nums transition",
              mobileSubView === "groups"
                ? "bg-[var(--surface)] text-[var(--text)]"
                : "text-[var(--text-muted)]"
            )}
          >
            Grupos ({columns.length})
          </button>
        </div>

        <FilterBottomSheet
          open={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          title="Filtrar grupos"
          resultCount={mobileSubView === "unassigned" ? unassigned.length : columns.length}
          onClear={clearMobileFilters}
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Sexo
            </label>
            <select
              value={sexFilter}
              onChange={(e) => setSexFilter(e.target.value as "ALL" | Sexo)}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos</option>
              <option value="F">Femenino (F)</option>
              <option value="M">Masculino (M)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Grupo específico
            </label>
            <select
              value={selectedGroupFilterName}
              onChange={(e) => setSelectedGroupFilterName(e.target.value)}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos los grupos</option>
              {allGroupNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Ocupación
            </label>
            <select
              value={groupFilter}
              onChange={(e) =>
                setGroupFilter(e.target.value as "ALL" | "LIBRES" | "LLENOS")
              }
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)]"
            >
              <option value="ALL">Todos los grupos</option>
              <option value="LIBRES">Con lugares libres</option>
              <option value="LLENOS">Llenos</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Densidad de tarjetas
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                className={cn(
                  "min-h-[44px] rounded-lg border text-[13px] font-medium transition",
                  viewMode === "compact"
                    ? "border-pine-600 bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                )}
              >
                Compacta
              </button>
              <button
                type="button"
                onClick={() => setViewMode("expanded")}
                className={cn(
                  "min-h-[44px] rounded-lg border text-[13px] font-medium transition",
                  viewMode === "expanded"
                    ? "border-pine-600 bg-[var(--primary-soft)] text-pine-700 dark:text-pine-200"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                )}
              >
                Expandida
              </button>
            </div>
          </div>
        </FilterBottomSheet>
      </div>

      {/* Desktop Dimension tabs + Search + Sex filter */}
      <Card className="hidden space-y-3 md:block">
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

                <SubgroupDimensionPanel
                  eventId={activeEventId}
                  dimension={dim.id}
                  drafts={draftGroups[dim.id]}
                  enrollments={enrollments}
                  enrollmentsLoading={enrollmentsLoading}
                  sexFilter={sexFilter}
                  selectedGroupFilterName={selectedGroupFilterName}
                  groupSearch={groupSearch}
                  unifiedMobileQuery={unifiedMobileQuery}
                  groupFilter={groupFilter}
                  canEdit={canEdit}
                  searchQuery={effectiveSearchQuery}
                  viewMode={viewMode}
                  mobileSubView={mobileSubView}
                  isBusy={mutating}
                  onAssignMembers={handleAssignMembers}
                  onRemoveMembers={handleRemoveMembers}
                  onToggleCaptain={handleToggleCaptain}
                  onRenameTeam={handleOpenRenameTeam}
                />
              </div>
            ),
          };
        })}
      />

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
