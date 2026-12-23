import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRightLeft,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crown,
  GripVertical,
  Pencil,
  Search,
  Settings2,
  Square,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  resolveTeamColor,
  TeamCard,
  type TargetActionState,
} from "@/components/subgroups/TeamCard";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import type { Sexo, TipoGrupo } from "@/types/saac";

export interface BoardParticipant {
  inscripcion_id: number;
  nombre_completo: string;
  dni: string;
  sexo: Sexo;
  rol_evento: string;
  es_capitan?: boolean;
}

export interface BoardColumn {
  nombre_grupo: string;
  color?: string | null;
  cupo_maximo?: number | null;
  sexo_permitido?: Sexo | null;
  members: BoardParticipant[];
}

export interface DragDropBoardProps {
  tipoGrupo: TipoGrupo;
  unassigned: BoardParticipant[];
  columns: BoardColumn[];
  canEdit: boolean;
  searchQuery?: string;
  viewMode?: "compact" | "expanded";
  isBusy?: boolean;
  onAssignMembers: (
    participants: BoardParticipant[],
    targetGroupName: string,
    options?: {
      es_capitan?: boolean;
      cupo_maximo?: number | null;
      color?: string | null;
      sexo_permitido?: Sexo | null;
    }
  ) => Promise<boolean> | void;
  onRemoveMembers: (
    participants: BoardParticipant[]
  ) => Promise<boolean> | void;
  onToggleCaptain?: (
    participant: BoardParticipant,
    groupName: string
  ) => void;
  onRenameTeam?: (currentName: string, currentColor?: string | null) => void;
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function makeCardDomId(groupName: string, index: number): string {
  const slug = groupName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `subgroup-card-${index}-${slug || "group"}`;
}

/**
 * Tactile Drag & Drop board with multi-selection, name search, quick move/remove,
 * and mobile-first BottomSheet destination picker.
 */
export function DragDropBoard({
  tipoGrupo,
  unassigned,
  columns,
  canEdit,
  searchQuery = "",
  viewMode = "expanded",
  isBusy = false,
  onAssignMembers,
  onRemoveMembers,
  onToggleCaptain,
  onRenameTeam,
}: DragDropBoardProps) {
  const [draggingIds, setDraggingIds] = useState<number[]>([]);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [lastAnchor, setLastAnchor] = useState<{
    scope: string;
    id: number;
  } | null>(null);
  const [mobileView, setMobileView] = useState<
    "all" | "unassigned" | "groups"
  >("all");
  const [moveSheetParticipants, setMoveSheetParticipants] = useState<
    BoardParticipant[] | null
  >(null);
  const [sheetGroupFilter, setSheetGroupFilter] = useState("");
  const [unassignedPage, setUnassignedPage] = useState(1);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [managingGroupName, setManagingGroupName] = useState<string | null>(
    null
  );
  const [manageAddSearch, setManageAddSearch] = useState("");

  const UNASSIGNED_PAGE_SIZE = 10;

  const isRoom = tipoGrupo === "HABITACION";
  const isTeam = tipoGrupo === "EQUIPO_COMPETICION";

  // Clear selection when switching dimension
  useEffect(() => {
    setSelectedIds(new Set());
    setLastAnchor(null);
    setMoveSheetParticipants(null);
    setUnassignedPage(1);
    setExpandedGroups(new Set());
    setManagingGroupName(null);
  }, [tipoGrupo]);

  useEffect(() => {
    setUnassignedPage(1);
  }, [searchQuery, unassigned.length]);

  // Escape key clears selection when no sheet is open
  useEffect(() => {
    if (selectedIds.size === 0 || moveSheetParticipants !== null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedIds(new Set());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moveSheetParticipants, selectedIds.size]);

  // Index every participant and their current group
  const { participantById, groupNameById } = useMemo(() => {
    const pMap = new Map<number, BoardParticipant>();
    const gMap = new Map<number, string>();
    for (const p of unassigned) {
      pMap.set(p.inscripcion_id, p);
    }
    for (const col of columns) {
      for (const m of col.members) {
        pMap.set(m.inscripcion_id, m);
        gMap.set(m.inscripcion_id, col.nombre_grupo);
      }
    }
    return { participantById: pMap, groupNameById: gMap };
  }, [columns, unassigned]);

  // Keep selectedIds synced with currently existing participants
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<number>();
      for (const id of prev) {
        if (participantById.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [participantById]);

  const normalizedQuery = useMemo(
    () => normalizeSearch(searchQuery),
    [searchQuery]
  );

  const matchesParticipant = (p: BoardParticipant): boolean => {
    if (!normalizedQuery) return true;
    return (
      normalizeSearch(p.nombre_completo).includes(normalizedQuery) ||
      normalizeSearch(p.dni).includes(normalizedQuery)
    );
  };

  const filteredUnassigned = useMemo(
    () =>
      normalizedQuery
        ? unassigned.filter(matchesParticipant)
        : unassigned,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedQuery, unassigned]
  );

  // Compute matching members inside each column for search highlights & quick jump chips
  const { matchingIdsByGroup, groupSearchMatches } = useMemo(() => {
    const map = new Map<string, Set<number>>();
    const flatMatches: Array<{
      participant: BoardParticipant;
      groupName: string;
      cardId: string;
      color: string | null;
    }> = [];

    if (!normalizedQuery) {
      return { matchingIdsByGroup: map, groupSearchMatches: flatMatches };
    }

    columns.forEach((col, idx) => {
      const ids = new Set<number>();
      const cardId = makeCardDomId(col.nombre_grupo, idx);
      const resolvedColor = isTeam
        ? resolveTeamColor(col.color, idx)
        : null;
      for (const m of col.members) {
        if (
          normalizeSearch(m.nombre_completo).includes(normalizedQuery) ||
          normalizeSearch(m.dni).includes(normalizedQuery)
        ) {
          ids.add(m.inscripcion_id);
          flatMatches.push({
            participant: m,
            groupName: col.nombre_grupo,
            cardId,
            color: resolvedColor,
          });
        }
      }
      if (ids.size > 0) {
        map.set(col.nombre_grupo, ids);
      }
    });

    return { matchingIdsByGroup: map, groupSearchMatches: flatMatches };
  }, [columns, isTeam, normalizedQuery]);

  const selectedParticipants = useMemo(() => {
    const list: BoardParticipant[] = [];
    for (const id of selectedIds) {
      const found = participantById.get(id);
      if (found) list.push(found);
    }
    return list;
  }, [participantById, selectedIds]);

  const selectedAssignedParticipants = useMemo(
    () =>
      selectedParticipants.filter((p) =>
        groupNameById.has(p.inscripcion_id)
      ),
    [groupNameById, selectedParticipants]
  );

  const getRoomSex = (col: BoardColumn): Sexo | null => {
    if (col.sexo_permitido) return col.sexo_permitido;
    return col.members[0]?.sexo ?? null;
  };

  const evaluateTarget = (
    col: BoardColumn,
    participants: BoardParticipant[]
  ): TargetActionState => {
    const toMove = participants.filter(
      (p) => groupNameById.get(p.inscripcion_id) !== col.nombre_grupo
    );
    const hasMovingFromAnotherGroup = toMove.some((p) =>
      groupNameById.has(p.inscripcion_id)
    );

    if (toMove.length === 0) {
      return {
        disabled: true,
        alreadyHere: true,
        reason: participants.length > 1 ? "Ya están aquí" : "Ya está aquí",
        actionableCount: 0,
        hasMovingFromAnotherGroup: false,
      };
    }

    if (isRoom) {
      const distinctSexes = new Set(toMove.map((p) => p.sexo));
      if (distinctSexes.size > 1) {
        return {
          disabled: true,
          reason: "Sexos mezclados",
          actionableCount: toMove.length,
          hasMovingFromAnotherGroup,
        };
      }
      const roomSex = getRoomSex(col);
      if (roomSex && toMove.some((p) => p.sexo !== roomSex)) {
        return {
          disabled: true,
          reason: "Sexo distinto",
          actionableCount: toMove.length,
          hasMovingFromAnotherGroup,
        };
      }
      if (col.cupo_maximo != null) {
        const remaining = col.cupo_maximo - col.members.length;
        if (toMove.length > remaining) {
          return {
            disabled: true,
            reason:
              remaining <= 0
                ? "Llena"
                : `Solo ${remaining} libre${remaining === 1 ? "" : "s"}`,
            actionableCount: toMove.length,
            hasMovingFromAnotherGroup,
          };
        }
      }
    }

    return {
      disabled: false,
      actionableCount: toMove.length,
      hasMovingFromAnotherGroup,
    };
  };

  const toggleSelectInScope = (
    scope: string,
    orderedList: BoardParticipant[],
    participant: BoardParticipant,
    shiftKey: boolean
  ) => {
    if (!canEdit) return;
    const id = participant.inscripcion_id;

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastAnchor && lastAnchor.scope === scope) {
        const startIdx = orderedList.findIndex(
          (item) => item.inscripcion_id === lastAnchor.id
        );
        const endIdx = orderedList.findIndex(
          (item) => item.inscripcion_id === id
        );
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] =
            startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          for (let i = from; i <= to; i += 1) {
            next.add(orderedList[i].inscripcion_id);
          }
          return next;
        }
      }

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setLastAnchor({ scope, id });
  };

  const toggleSelectAllVisibleUnassigned = () => {
    if (!canEdit || filteredUnassigned.length === 0) return;
    const allSelected = filteredUnassigned.every((p) =>
      selectedIds.has(p.inscripcion_id)
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const p of filteredUnassigned) next.delete(p.inscripcion_id);
      } else {
        for (const p of filteredUnassigned) next.add(p.inscripcion_id);
      }
      return next;
    });
  };

  const toggleSelectGroupMembers = (col: BoardColumn) => {
    if (!canEdit || col.members.length === 0) return;
    const allSelected = col.members.every((m) =>
      selectedIds.has(m.inscripcion_id)
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const m of col.members) next.delete(m.inscripcion_id);
      } else {
        for (const m of col.members) next.add(m.inscripcion_id);
      }
      return next;
    });
  };

  const handleStartDrag = (id: number) => {
    if (!canEdit) return;
    // If dragging a member that's part of multi-selection, drag ALL selected members together
    if (selectedIds.has(id) && selectedIds.size > 1) {
      setDraggingIds(Array.from(selectedIds));
    } else {
      setDraggingIds([id]);
    }
  };

  const handleDropOnGroup = async (col: BoardColumn) => {
    setDragOverTarget(null);
    if (!canEdit || draggingIds.length === 0) return;
    const participants = draggingIds
      .map((id) => participantById.get(id))
      .filter((p): p is BoardParticipant => Boolean(p));
    setDraggingIds([]);
    if (participants.length === 0) return;

    const toMove = participants.filter(
      (p) => groupNameById.get(p.inscripcion_id) !== col.nombre_grupo
    );
    if (toMove.length === 0) return;

    const ok = await onAssignMembers(toMove, col.nombre_grupo, {
      es_capitan: false,
      cupo_maximo: col.cupo_maximo,
      color: col.color,
      sexo_permitido: col.sexo_permitido,
    });
    if (ok !== false) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const p of toMove) next.delete(p.inscripcion_id);
        return next;
      });
    }
  };

  const handleDropOnUnassigned = async () => {
    setDragOverTarget(null);
    if (!canEdit || draggingIds.length === 0) return;
    const assignedToRemove = draggingIds
      .filter((id) => groupNameById.has(id))
      .map((id) => participantById.get(id))
      .filter((p): p is BoardParticipant => Boolean(p));
    setDraggingIds([]);
    if (assignedToRemove.length === 0) return;

    const ok = await onRemoveMembers(assignedToRemove);
    if (ok !== false) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const p of assignedToRemove) next.delete(p.inscripcion_id);
        return next;
      });
    }
  };

  const executeAssignBatch = async (
    participants: BoardParticipant[],
    col: BoardColumn,
    clearFromSelection: boolean
  ) => {
    const toMove = participants.filter(
      (p) => groupNameById.get(p.inscripcion_id) !== col.nombre_grupo
    );
    if (toMove.length === 0) return;

    const ok = await onAssignMembers(toMove, col.nombre_grupo, {
      es_capitan: false,
      cupo_maximo: col.cupo_maximo,
      color: col.color,
      sexo_permitido: col.sexo_permitido,
    });
    if (ok !== false) {
      setMoveSheetParticipants(null);
      setSheetGroupFilter("");
      if (clearFromSelection) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const p of participants) next.delete(p.inscripcion_id);
          return next;
        });
      }
    }
  };

  const executeRemoveBatch = async (
    participants: BoardParticipant[],
    clearFromSelection: boolean
  ) => {
    const assigned = participants.filter((p) =>
      groupNameById.has(p.inscripcion_id)
    );
    if (assigned.length === 0) return;

    const ok = await onRemoveMembers(assigned);
    if (ok !== false) {
      setMoveSheetParticipants(null);
      setSheetGroupFilter("");
      if (clearFromSelection) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const p of assigned) next.delete(p.inscripcion_id);
          return next;
        });
      }
    }
  };

  const jumpToGroupCard = (cardId: string) => {
    if (mobileView === "unassigned") {
      setMobileView("groups");
    }
    window.setTimeout(() => {
      document
        .getElementById(cardId)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  };

  const allVisibleUnassignedSelected =
    filteredUnassigned.length > 0 &&
    filteredUnassigned.every((p) => selectedIds.has(p.inscripcion_id));

  const draggingAssignedCount = draggingIds.filter((id) =>
    groupNameById.has(id)
  ).length;

  const filteredSheetColumns = useMemo(() => {
    const q = normalizeSearch(sheetGroupFilter);
    if (!q) return columns;
    return columns.filter((col) =>
      normalizeSearch(col.nombre_grupo).includes(q)
    );
  }, [columns, sheetGroupFilter]);

  const sheetAssignedCount = useMemo(
    () =>
      (moveSheetParticipants ?? []).filter((p) =>
        groupNameById.has(p.inscripcion_id)
      ).length,
    [groupNameById, moveSheetParticipants]
  );

  const selectedSexSummary = useMemo(() => {
    if (selectedParticipants.length === 0) return "";
    const m = selectedParticipants.filter((p) => p.sexo === "M").length;
    const f = selectedParticipants.filter((p) => p.sexo === "F").length;
    const parts: string[] = [];
    if (f > 0) parts.push(`${f}F`);
    if (m > 0) parts.push(`${m}M`);
    return parts.join(" · ");
  }, [selectedParticipants]);

  return (
    <div
      className={cn(
        "space-y-4",
        canEdit && selectedParticipants.length > 0 && "pb-24 md:pb-20"
      )}
    >
      {/* Search Results Summary Bar (when user types a name or DNI) */}
      {normalizedQuery && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>
                Búsqueda <strong>"{searchQuery.trim()}"</strong>:{" "}
                {filteredUnassigned.length} sin asignar ·{" "}
                {groupSearchMatches.length} en grupos
              </span>
            </div>
            {filteredUnassigned.length === 0 &&
              groupSearchMatches.length === 0 && (
                <span className="text-amber-700 dark:text-amber-300">
                  No se encontraron participantes con ese filtro.
                </span>
              )}
          </div>

          {groupSearchMatches.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {groupSearchMatches.slice(0, 6).map((hit) => (
                <button
                  key={`${hit.groupName}-${hit.participant.inscripcion_id}`}
                  type="button"
                  onClick={() => jumpToGroupCard(hit.cardId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-800 transition hover:border-pine-500 hover:text-pine-700 dark:border-amber-800/70 dark:bg-surface-dark dark:text-stone-200"
                >
                  {hit.color && (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: hit.color }}
                    />
                  )}
                  <span className="max-w-[140px] truncate">
                    {hit.participant.nombre_completo}
                  </span>
                  <span className="text-stone-400">→</span>
                  <span className="font-bold text-pine-700 dark:text-pine-300">
                    {hit.groupName}
                  </span>
                </button>
              ))}
              {groupSearchMatches.length > 6 && (
                <span className="px-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  +{groupSearchMatches.length - 6} más
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile View Switcher (< lg only) so phone users don't scroll past 50+ unassigned kids */}
      <div className="flex items-center gap-1.5 rounded-2xl border border-stone-200 bg-surface-light p-1.5 dark:border-stone-800 dark:bg-surface-dark lg:hidden">
        {[
          { id: "all" as const, label: "Vista completa" },
          {
            id: "unassigned" as const,
            label: `Sin Asignar (${filteredUnassigned.length})`,
          },
          {
            id: "groups" as const,
            label: `Grupos (${columns.length})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileView(tab.id)}
            className={cn(
              "flex-1 rounded-xl px-2.5 py-2 text-xs font-bold transition",
              mobileView === tab.id
                ? "bg-pine-600 text-white shadow-sm"
                : "text-stone-600 hover:bg-surface-subtle dark:text-stone-300 dark:hover:bg-surface-darkSubtle"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Unassigned pool (also a Drop Target to unassign members on desktop!) */}
        <div
          onDragOver={(e) => {
            if (!canEdit || draggingAssignedCount === 0) return;
            e.preventDefault();
            setDragOverTarget("__UNASSIGNED__");
          }}
          onDragLeave={() => {
            if (dragOverTarget === "__UNASSIGNED__") setDragOverTarget(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            handleDropOnUnassigned();
          }}
          className={cn(
            "rounded-2xl border bg-surface-light p-4 transition dark:bg-surface-dark lg:col-span-4",
            mobileView === "groups" && "hidden lg:block",
            dragOverTarget === "__UNASSIGNED__"
              ? "border-dashed border-terracotta-500 bg-terracotta-50/40 ring-2 ring-terracotta-500/20 dark:bg-orange-950/20"
              : "border-stone-200 dark:border-stone-800"
          )}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Sin Asignar (
                {normalizedQuery
                  ? `${filteredUnassigned.length} de ${unassigned.length}`
                  : unassigned.length}
                )
              </h4>
              <p className="mt-0.5 text-[11px] text-stone-400">
                {canEdit
                  ? "Tocá para seleccionar varios o arrastrá"
                  : "Solo lectura"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canEdit && selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSheetGroupFilter("");
                    setMoveSheetParticipants(selectedParticipants);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-pine-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-pine-700"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Asignar ({selectedParticipants.length})
                </button>
              )}
              {canEdit && filteredUnassigned.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectAllVisibleUnassigned}
                  className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-surface-subtle px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 transition hover:border-pine-500 hover:text-pine-700 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-200"
                >
                  {allVisibleUnassignedSelected ? (
                    <>
                      <CheckSquare className="h-3.5 w-3.5 text-pine-600" />
                      Deseleccionar
                    </>
                  ) : (
                    <>
                      <Square className="h-3.5 w-3.5 text-stone-400" />
                      Selec. {normalizedQuery ? "visibles" : "todos"}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {dragOverTarget === "__UNASSIGNED__" && draggingAssignedCount > 0 && (
            <div className="mb-3 flex items-center justify-center gap-2 rounded-xl border border-dashed border-terracotta-500 bg-terracotta-50 py-2.5 text-xs font-bold text-terracotta-700 dark:bg-orange-950/60 dark:text-orange-200">
              <UserMinus className="h-4 w-4" />
              Soltá aquí para quitar del grupo ({draggingAssignedCount})
            </div>
          )}

          <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1 lg:max-h-[600px]">
            {filteredUnassigned.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 py-6 text-center text-xs text-stone-400 dark:border-stone-800">
                {normalizedQuery
                  ? "Ningún participante sin asignar coincide con la búsqueda."
                  : "Todos los participantes filtrados están asignados."}
              </p>
            ) : (
              filteredUnassigned
                .slice(
                  (Math.min(
                    unassignedPage,
                    Math.max(1, Math.ceil(filteredUnassigned.length / UNASSIGNED_PAGE_SIZE))
                  ) -
                    1) *
                    UNASSIGNED_PAGE_SIZE,
                  Math.min(
                    unassignedPage,
                    Math.max(1, Math.ceil(filteredUnassigned.length / UNASSIGNED_PAGE_SIZE))
                  ) * UNASSIGNED_PAGE_SIZE
                )
                .map((p) => {
                const isSelected = selectedIds.has(p.inscripcion_id);
                return (
                  <div
                    key={p.inscripcion_id}
                    draggable={canEdit}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "text/plain",
                        String(p.inscripcion_id)
                      );
                      e.dataTransfer.effectAllowed = "move";
                      handleStartDrag(p.inscripcion_id);
                    }}
                    onDragEnd={() => {
                      setDraggingIds([]);
                      setDragOverTarget(null);
                    }}
                    onClick={(e) =>
                      toggleSelectInScope(
                        "__UNASSIGNED__",
                        filteredUnassigned,
                        p,
                        e.shiftKey
                      )
                    }
                    className={cn(
                      "flex min-h-[50px] items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition select-none",
                      canEdit && "cursor-pointer",
                      isSelected
                        ? "border-pine-600 bg-pine-50 shadow-sm dark:border-pine-500 dark:bg-pine-900/40"
                        : "border-stone-200/80 bg-surface-subtle/60 hover:border-stone-300 dark:border-stone-800 dark:bg-surface-darkSubtle"
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {canEdit && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                            isSelected
                              ? "border-pine-600 bg-pine-600 text-white"
                              : "border-stone-300 bg-surface-light text-transparent dark:border-stone-600 dark:bg-surface-dark"
                          )}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      )}
                      {canEdit && (
                        <GripVertical className="hidden h-4 w-4 shrink-0 text-stone-400 sm:block" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-stone-900 dark:text-stone-100">
                          {p.nombre_completo}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          {p.rol_evento} · DNI {p.dni}
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      label={p.sexo}
                      variant={
                        p.sexo === "F"
                          ? "terracotta"
                          : p.sexo === "M"
                          ? "pine"
                          : "neutral"
                      }
                    />
                  </div>
                );
              })
            )}
          </div>

          {filteredUnassigned.length > UNASSIGNED_PAGE_SIZE && (() => {
            const totalUnassignedPages = Math.max(
              1,
              Math.ceil(filteredUnassigned.length / UNASSIGNED_PAGE_SIZE)
            );
            const safeUnassignedPage = Math.min(unassignedPage, totalUnassignedPages);
            const uStart = (safeUnassignedPage - 1) * UNASSIGNED_PAGE_SIZE + 1;
            const uEnd = Math.min(
              filteredUnassigned.length,
              safeUnassignedPage * UNASSIGNED_PAGE_SIZE
            );
            return (
              <div className="mt-3 flex items-center justify-between border-t border-stone-200 pt-2.5 text-[11px] text-stone-500 dark:border-stone-800">
                <span>
                  {uStart}–{uEnd} de {filteredUnassigned.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safeUnassignedPage <= 1}
                    onClick={() => setUnassignedPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-stone-200 px-2 font-semibold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:text-stone-300"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Ant.
                  </button>
                  <button
                    type="button"
                    disabled={safeUnassignedPage >= totalUnassignedPages}
                    onClick={() =>
                      setUnassignedPage((p) =>
                        Math.min(totalUnassignedPages, p + 1)
                      )
                    }
                    className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-stone-200 px-2 font-semibold text-stone-700 disabled:opacity-40 dark:border-stone-700 dark:text-stone-300"
                  >
                    Sig.
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Formed group columns */}
        <div
          className={cn(
            "grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:col-span-8",
            mobileView === "unassigned" && "hidden lg:grid"
          )}
        >
          {columns.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-200 bg-surface-light py-12 text-center dark:border-stone-800 dark:bg-surface-dark">
              <Users className="mb-2 h-6 w-6 text-stone-400" />
              <p className="text-sm font-bold text-stone-700 dark:text-stone-200">
                Todavía no hay grupos creados en esta sección
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Creá un grupo nuevo con el botón superior para empezar a
                asignar participantes.
              </p>
            </div>
          ) : (
            columns.map((col, idx) => {
              const roomSex = isRoom ? getRoomSex(col) : null;
              const isFull =
                isRoom &&
                col.cupo_maximo != null &&
                col.members.length >= col.cupo_maximo;
              const targetAction =
                selectedParticipants.length > 0
                  ? evaluateTarget(col, selectedParticipants)
                  : null;
              const cardId = makeCardDomId(col.nombre_grupo, idx);
              const isExpanded =
                viewMode === "expanded" ||
                expandedGroups.has(col.nombre_grupo) ||
                (Boolean(normalizedQuery) &&
                  (matchingIdsByGroup.get(col.nombre_grupo)?.size ?? 0) > 0);

              if (!isExpanded) {
                const occupancyPct =
                  col.cupo_maximo && col.cupo_maximo > 0
                    ? Math.min(
                        100,
                        Math.round((col.members.length / col.cupo_maximo) * 100)
                      )
                    : null;
                const teamColor = isTeam
                  ? resolveTeamColor(col.color, idx)
                  : undefined;
                const ruleLabel = roomSex
                  ? `Solo ${roomSex}`
                  : col.sexo_permitido
                  ? `Solo ${col.sexo_permitido}`
                  : "Mixto";
                const acampantesCount = col.members.filter((m) =>
                  m.rol_evento.toLowerCase().includes("acamp")
                ).length;
                const profesCount = col.members.filter((m) =>
                  m.rol_evento.toLowerCase().includes("prof")
                ).length;
                const cocinaCount = col.members.filter((m) =>
                  m.rol_evento.toLowerCase().includes("cocin")
                ).length;
                const captain = col.members.find((m) => m.es_capitan);
                const previewMembers = col.members.slice(0, 4);
                const extraCount = Math.max(0, col.members.length - 4);

                return (
                  <div
                    key={col.nombre_grupo}
                    id={cardId}
                    onDragOver={(e) => {
                      if (!canEdit) return;
                      e.preventDefault();
                      setDragOverTarget(col.nombre_grupo);
                    }}
                    onDragLeave={() => {
                      if (dragOverTarget === col.nombre_grupo) {
                        setDragOverTarget(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnGroup(col);
                    }}
                    className={cn(
                      "flex h-auto flex-col gap-2.5 rounded-2xl border bg-surface-light p-4 transition dark:bg-surface-dark",
                      dragOverTarget === col.nombre_grupo
                        ? "border-dashed border-pine-500 ring-2 ring-pine-500/20"
                        : "border-stone-200 hover:border-pine-500/60 dark:border-stone-800"
                    )}
                    style={
                      teamColor
                        ? { borderTopWidth: "3px", borderTopColor: teamColor }
                        : undefined
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {teamColor && (
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: teamColor }}
                            />
                          )}
                          <h4 className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                            {col.nombre_grupo}
                          </h4>
                          <StatusBadge
                            label={ruleLabel}
                            variant={
                              ruleLabel === "Solo F"
                                ? "terracotta"
                                : ruleLabel === "Solo M"
                                ? "pine"
                                : "neutral"
                            }
                          />
                        </div>
                        <p className="mt-1 text-xs font-semibold text-stone-600 dark:text-stone-300">
                          {col.cupo_maximo != null
                            ? `${col.members.length} / ${col.cupo_maximo} lugares`
                            : `${col.members.length} integrantes`}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isFull && (
                          <StatusBadge label="Lleno" variant="terracotta" />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setManageAddSearch("");
                            setManagingGroupName(col.nombre_grupo);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-stone-200 px-2.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                          Gestionar
                        </button>
                      </div>
                    </div>

                    {occupancyPct !== null && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            isFull ? "bg-terracotta-500" : "bg-pine-600"
                          )}
                          style={{ width: `${occupancyPct}%` }}
                        />
                      </div>
                    )}

                    {col.members.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          {[
                            acampantesCount > 0
                              ? `${acampantesCount} Acamp.`
                              : null,
                            profesCount > 0 ? `${profesCount} Prof.` : null,
                            cocinaCount > 0 ? `${cocinaCount} Coc.` : null,
                            captain ? `Cap: ${captain.nombre_completo}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || `${col.members.length} asignados`}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {previewMembers.map((m) => (
                            <span
                              key={m.inscripcion_id}
                              className="inline-flex max-w-[140px] items-center gap-1 truncate rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
                            >
                              {m.es_capitan && (
                                <Crown className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                              )}
                              <span className="truncate">{m.nombre_completo}</span>
                            </span>
                          ))}
                          {extraCount > 0 && (
                            <span className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-500 dark:bg-stone-800 dark:text-stone-400">
                              +{extraCount} más
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] italic text-stone-400">
                        Sin integrantes todavía
                      </p>
                    )}

                    {targetAction && !targetAction.alreadyHere && (
                      <button
                        type="button"
                        disabled={targetAction.disabled || isBusy}
                        onClick={() =>
                          executeAssignBatch(selectedParticipants, col, true)
                        }
                        className="w-full rounded-xl bg-pine-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-pine-700 disabled:opacity-50"
                      >
                        {targetAction.disabled
                          ? targetAction.reason || "No disponible"
                          : `Asignar aquí (${targetAction.actionableCount})`}
                      </button>
                    )}
                  </div>
                );
              }

              return (
                <div key={col.nombre_grupo} className="space-y-1.5">
                  {viewMode === "compact" && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedGroups((prev) => {
                            const next = new Set(prev);
                            next.delete(col.nombre_grupo);
                            return next;
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 hover:text-stone-800 dark:text-stone-400"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                        Colapsar "{col.nombre_grupo}"
                      </button>
                    </div>
                  )}
                  <TeamCard
                    cardId={cardId}
                    col={col}
                    columnIndex={idx}
                    isRoom={isRoom}
                    isTeam={isTeam}
                    canEdit={canEdit}
                    isBusy={isBusy}
                    isDropTarget={dragOverTarget === col.nombre_grupo}
                    selectedIds={selectedIds}
                    matchingMemberIds={
                      matchingIdsByGroup.get(col.nombre_grupo) ?? new Set<number>()
                    }
                    targetAction={targetAction}
                    roomSex={roomSex}
                    isFull={isFull}
                    onDragOver={(e) => {
                      if (!canEdit) return;
                      e.preventDefault();
                      setDragOverTarget(col.nombre_grupo);
                    }}
                    onDragLeave={() => {
                      if (dragOverTarget === col.nombre_grupo) {
                        setDragOverTarget(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnGroup(col);
                    }}
                    onDragStartMember={handleStartDrag}
                    onDragEndMember={() => {
                      setDraggingIds([]);
                      setDragOverTarget(null);
                    }}
                    onToggleSelectMember={(member, shiftKey) =>
                      toggleSelectInScope(
                        `group:${col.nombre_grupo}`,
                        col.members,
                        member,
                        shiftKey
                      )
                    }
                    onToggleSelectGroup={() => toggleSelectGroupMembers(col)}
                    onTapAssign={() =>
                      executeAssignBatch(selectedParticipants, col, true)
                    }
                    onQuickMoveMember={(member) => {
                      setSheetGroupFilter("");
                      setMoveSheetParticipants([member]);
                    }}
                    onQuickRemoveMember={(member) =>
                      executeRemoveBatch([member], true)
                    }
                    onToggleCaptain={onToggleCaptain}
                    onRenameTeam={onRenameTeam}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Floating Multi-Selection Action Dock (Mobile & Desktop) */}
      <AnimatePresence>
        {canEdit && selectedParticipants.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-x-3 bottom-[4.9rem] z-[45] md:bottom-6 md:left-1/2 md:right-auto md:w-auto md:min-w-[480px] md:max-w-2xl md:-translate-x-1/2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-pine-500/40 bg-stone-900/95 px-3.5 py-2.5 text-white shadow-xl backdrop-blur-md dark:border-pine-500/50 dark:bg-stone-950/95">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 min-w-[28px] items-center justify-center rounded-xl bg-pine-600 px-2 text-xs font-extrabold text-white">
                  {selectedParticipants.length}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold leading-tight">
                    {selectedParticipants.length === 1
                      ? selectedParticipants[0].nombre_completo
                      : `${selectedParticipants.length} seleccionados`}
                  </p>
                  <p className="text-[11px] text-stone-300">
                    {selectedSexSummary}
                    {selectedAssignedParticipants.length > 0 &&
                      ` · ${selectedAssignedParticipants.length} en grupos`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setSheetGroupFilter("");
                    setMoveSheetParticipants(selectedParticipants);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-pine-600 px-3 text-xs font-bold text-white transition hover:bg-pine-500 disabled:opacity-60"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>
                    {selectedAssignedParticipants.length > 0
                      ? "Mover a..."
                      : "Asignar a..."}
                  </span>
                </button>

                {selectedAssignedParticipants.length > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      executeRemoveBatch(selectedAssignedParticipants, true)
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-600/90 px-3 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    <span>Quitar</span>
                    {selectedAssignedParticipants.length <
                      selectedParticipants.length && (
                      <span>({selectedAssignedParticipants.length})</span>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  aria-label="Limpiar selección"
                  title="Limpiar selección (Esc)"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-stone-200 transition hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Move / Assign Destination Picker BottomSheet (1 participant OR multi-select batch) */}
      <BottomSheet
        open={Boolean(moveSheetParticipants && moveSheetParticipants.length > 0)}
        onClose={() => {
          if (!isBusy) {
            setMoveSheetParticipants(null);
            setSheetGroupFilter("");
          }
        }}
        title={
          moveSheetParticipants && moveSheetParticipants.length === 1
            ? groupNameById.has(moveSheetParticipants[0].inscripcion_id)
              ? `Mover a ${moveSheetParticipants[0].nombre_completo}`
              : `Asignar a ${moveSheetParticipants[0].nombre_completo}`
            : `Asignar / Mover ${moveSheetParticipants?.length ?? 0} participantes`
        }
        subtitle={
          moveSheetParticipants && moveSheetParticipants.length === 1
            ? groupNameById.has(moveSheetParticipants[0].inscripcion_id)
              ? `Actualmente en "${groupNameById.get(
                  moveSheetParticipants[0].inscripcion_id
                )}" (${moveSheetParticipants[0].sexo})`
              : `Sin asignar (${moveSheetParticipants[0].sexo})`
            : "Elegí el grupo destino o quitalos de su grupo actual"
        }
      >
        {moveSheetParticipants && moveSheetParticipants.length > 0 && (
          <div className="space-y-3">
            {columns.length > 5 && (
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 text-stone-400" />
                <input
                  type="text"
                  value={sheetGroupFilter}
                  onChange={(e) => setSheetGroupFilter(e.target.value)}
                  placeholder="Filtrar grupo destino..."
                  className="h-10 w-full rounded-xl border border-stone-200 bg-surface-light pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-100"
                />
              </div>
            )}

            {filteredSheetColumns.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 py-6 text-center text-xs text-stone-500 dark:border-stone-700">
                {columns.length === 0
                  ? "Creá un grupo primero para poder asignar participantes."
                  : "Ningún grupo coincide con ese filtro."}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredSheetColumns.map((col, idx) => {
                  const evaluation = evaluateTarget(col, moveSheetParticipants);
                  const roomSex = isRoom ? getRoomSex(col) : null;
                  const teamColor = isTeam
                    ? resolveTeamColor(col.color, idx)
                    : null;

                  return (
                    <button
                      key={col.nombre_grupo}
                      type="button"
                      disabled={isBusy || evaluation.disabled}
                      onClick={() =>
                        executeAssignBatch(
                          moveSheetParticipants,
                          col,
                          selectedIds.size > 0
                        )
                      }
                      className={cn(
                        "flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition",
                        evaluation.disabled
                          ? "cursor-not-allowed border-stone-200/70 bg-surface-subtle/50 opacity-65 dark:border-stone-800 dark:bg-surface-darkSubtle/50"
                          : "border-stone-200 bg-surface-light hover:border-pine-500 hover:bg-pine-50/40 active:scale-[0.99] dark:border-stone-700 dark:bg-surface-darkSubtle dark:hover:border-pine-500"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {teamColor && (
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: teamColor }}
                          />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                            {col.nombre_grupo}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                            <span>
                              {col.members.length}
                              {col.cupo_maximo
                                ? ` / ${col.cupo_maximo} camas`
                                : " integrantes"}
                            </span>
                            {isRoom && roomSex && (
                              <span>
                                ·{" "}
                                {roomSex === "F"
                                  ? "Solo F"
                                  : roomSex === "M"
                                  ? "Solo M"
                                  : "Otro"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "shrink-0 rounded-xl px-2.5 py-1 text-xs font-bold",
                          evaluation.alreadyHere
                            ? "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"
                            : evaluation.disabled
                            ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                            : "bg-pine-50 text-pine-700 dark:bg-pine-900/50 dark:text-pine-300"
                        )}
                      >
                        {evaluation.disabled
                          ? evaluation.reason
                          : evaluation.hasMovingFromAnotherGroup
                          ? "Mover aquí"
                          : "Asignar aquí"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {sheetAssignedCount > 0 && (
              <div className="border-t border-stone-200/80 pt-3 dark:border-stone-800">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    executeRemoveBatch(
                      moveSheetParticipants,
                      selectedIds.size > 0
                    )
                  }
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50/80 px-4 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                >
                  <UserMinus className="h-4 w-4" />
                  {sheetAssignedCount === 1
                    ? "Quitar del grupo (volver a Sin Asignar)"
                    : `Quitar ${sheetAssignedCount} del grupo (volver a Sin Asignar)`}
                </button>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Group Management Drawer / Modal */}
      {(() => {
        const managingCol = managingGroupName
          ? columns.find((c) => c.nombre_grupo === managingGroupName) ?? null
          : null;
        const mQuery = normalizeSearch(manageAddSearch);
        const availableToAdd = managingCol
          ? unassigned
              .filter(
                (p) =>
                  !mQuery ||
                  normalizeSearch(p.nombre_completo).includes(mQuery) ||
                  p.dni.includes(mQuery)
              )
              .slice(0, 20)
          : [];

        return (
          <BottomSheet
            open={Boolean(managingCol)}
            onClose={() => setManagingGroupName(null)}
            title={managingCol ? managingCol.nombre_grupo : "Gestionar grupo"}
            subtitle={
              managingCol
                ? managingCol.cupo_maximo != null
                  ? `${managingCol.members.length} / ${managingCol.cupo_maximo} lugares ocupados`
                  : `${managingCol.members.length} integrantes`
                : undefined
            }
            maxWidthClass="md:max-w-xl"
          >
            {managingCol && (
              <div className="space-y-4">
                {canEdit && onRenameTeam && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setManagingGroupName(null);
                        onRenameTeam(
                          managingCol.nombre_grupo,
                          managingCol.color
                        );
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar nombre / color
                    </button>
                  </div>
                )}

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                    Integrantes ({managingCol.members.length})
                  </h4>
                  {managingCol.members.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-stone-200 py-4 text-center text-xs text-stone-400 dark:border-stone-800">
                      Todavía no hay integrantes en este grupo.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {managingCol.members.map((m) => (
                        <div
                          key={m.inscripcion_id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-surface-subtle/50 px-3 py-2 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-stone-900 dark:text-stone-100">
                              {m.nombre_completo}
                            </p>
                            <p className="text-[11px] text-stone-500">
                              {m.rol_evento} · {m.sexo} · DNI {m.dni}
                            </p>
                          </div>
                          {canEdit && (
                            <div className="flex shrink-0 items-center gap-1">
                              {isTeam && onToggleCaptain && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onToggleCaptain(m, managingCol.nombre_grupo)
                                  }
                                  title={
                                    m.es_capitan
                                      ? "Quitar capitanía"
                                      : "Designar capitán"
                                  }
                                  className={cn(
                                    "flex h-7 w-7 items-center justify-center rounded-lg border transition",
                                    m.es_capitan
                                      ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/40"
                                      : "border-stone-200 text-stone-400 hover:text-amber-600 dark:border-stone-700"
                                  )}
                                >
                                  <Crown className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => executeRemoveBatch([m], false)}
                                title="Quitar del grupo"
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 text-stone-400 hover:border-red-300 hover:text-red-600 dark:border-stone-700"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="border-t border-stone-200/80 pt-3 dark:border-stone-800">
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-stone-500">
                      Agregar desde Sin Asignar ({unassigned.length})
                    </h4>
                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                      <input
                        type="text"
                        value={manageAddSearch}
                        onChange={(e) => setManageAddSearch(e.target.value)}
                        placeholder="Buscar participante sin asignar..."
                        className="h-9 w-full rounded-xl border border-stone-200 bg-surface-light pl-8 pr-3 text-xs focus:border-pine-500 focus:outline-none dark:border-stone-700 dark:bg-surface-darkSubtle"
                      />
                    </div>
                    {availableToAdd.length === 0 ? (
                      <p className="py-3 text-center text-xs text-stone-400">
                        No hay participantes disponibles con ese criterio.
                      </p>
                    ) : (
                      <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                        {availableToAdd.map((p) => (
                          <div
                            key={p.inscripcion_id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 px-3 py-2 text-xs dark:border-stone-800"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-stone-900 dark:text-stone-100">
                                {p.nombre_completo}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                {p.rol_evento} · {p.sexo}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                executeAssignBatch([p], managingCol, false)
                              }
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-pine-600 px-2.5 text-[11px] font-bold text-white hover:bg-pine-700 disabled:opacity-50"
                            >
                              <UserPlus className="h-3 w-3" />
                              Agregar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </BottomSheet>
        );
      })()}
    </div>
  );
}
