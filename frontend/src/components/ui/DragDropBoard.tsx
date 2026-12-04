import { useState } from "react";
import {
  Crown,
  GripVertical,
  Pencil,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/StatusBadge";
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
  cupo_maximo?: number | null;
  sexo_permitido?: Sexo | null;
  members: BoardParticipant[];
}

export interface DragDropBoardProps {
  tipoGrupo: TipoGrupo;
  unassigned: BoardParticipant[];
  columns: BoardColumn[];
  canEdit: boolean;
  onAssignMember: (
    participant: BoardParticipant,
    targetGroupName: string,
    options?: { es_capitan?: boolean; cupo_maximo?: number | null }
  ) => void;
  onToggleCaptain?: (
    participant: BoardParticipant,
    groupName: string
  ) => void;
  onRenameTeam?: (currentName: string) => void;
}

/**
 * Tactile Drag & Drop board with 1-Tap mobile assignment fallback.
 * Visually enforces gender balance on Teams and strict sex segregation + bed capacity on Rooms.
 */
export function DragDropBoard({
  tipoGrupo,
  unassigned,
  columns,
  canEdit,
  onAssignMember,
  onToggleCaptain,
  onRenameTeam,
}: DragDropBoardProps) {
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);
  const [selectedForTap, setSelectedForTap] = useState<BoardParticipant | null>(
    null
  );

  const isRoom = tipoGrupo === "HABITACION";
  const isTeam = tipoGrupo === "EQUIPO_COMPETICION";

  const findParticipantById = (id: number): BoardParticipant | undefined => {
    const fromUnassigned = unassigned.find((p) => p.inscripcion_id === id);
    if (fromUnassigned) return fromUnassigned;
    for (const col of columns) {
      const found = col.members.find((m) => m.inscripcion_id === id);
      if (found) return found;
    }
    return undefined;
  };

  const getRoomSex = (col: BoardColumn): Sexo | null => {
    if (col.sexo_permitido) return col.sexo_permitido;
    return col.members[0]?.sexo ?? null;
  };

  const handleDrop = (targetGroup: string, col: BoardColumn) => {
    setDragOverGroup(null);
    if (!canEdit || draggingId === null) return;
    const participant = findParticipantById(draggingId);
    setDraggingId(null);
    if (!participant) return;
    onAssignMember(participant, targetGroup, {
      es_capitan: false,
      cupo_maximo: col.cupo_maximo,
    });
  };

  return (
    <div className="space-y-4">
      {/* 1-Tap Assignment Banner for Mobile / Touch */}
      {canEdit && selectedForTap && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pine-300 bg-pine-50 px-4 py-3 text-xs dark:border-pine-800 dark:bg-pine-900/40">
          <div className="flex items-center gap-2 font-semibold text-pine-900 dark:text-pine-100">
            <UserPlus className="h-4 w-4 shrink-0" />
            <span>
              Tocá un grupo destino para asignar a{" "}
              <strong>{selectedForTap.nombre_completo}</strong> ({selectedForTap.sexo})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedForTap(null)}
            className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-100 dark:bg-stone-800 dark:text-stone-200"
          >
            Cancelar
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Unassigned pool */}
        <div className="rounded-2xl border border-stone-200 bg-surface-light p-4 dark:border-stone-800 dark:bg-surface-dark lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Sin Asignar ({unassigned.length})
            </h4>
            <span className="text-[11px] text-stone-400">
              Arrastrá o tocá 1 vez
            </span>
          </div>

          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {unassigned.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-200 py-6 text-center text-xs text-stone-400 dark:border-stone-800">
                Todos los participantes filtrados están asignados.
              </p>
            ) : (
              unassigned.map((p) => {
                const isSelected =
                  selectedForTap?.inscripcion_id === p.inscripcion_id;
                return (
                  <div
                    key={p.inscripcion_id}
                    draggable={canEdit}
                    onDragStart={() => setDraggingId(p.inscripcion_id)}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDragOverGroup(null);
                    }}
                    onClick={() =>
                      canEdit &&
                      setSelectedForTap(isSelected ? null : p)
                    }
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition select-none",
                      canEdit && "cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-pine-600 bg-pine-50 dark:border-pine-500 dark:bg-pine-900/40"
                        : "border-stone-200/80 bg-surface-subtle/60 hover:border-stone-300 dark:border-stone-800 dark:bg-surface-darkSubtle"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {canEdit && (
                        <GripVertical className="h-4 w-4 shrink-0 text-stone-400" />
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
        </div>

        {/* Formed group columns */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8">
          {columns.map((col) => {
            const countM = col.members.filter((m) => m.sexo === "M").length;
            const countF = col.members.filter((m) => m.sexo === "F").length;
            const total = col.members.length;
            const roomSex = isRoom ? getRoomSex(col) : null;
            const isSexConflict =
              isRoom &&
              selectedForTap !== null &&
              roomSex !== null &&
              selectedForTap.sexo !== roomSex;
            const isFull =
              isRoom &&
              col.cupo_maximo != null &&
              total >= col.cupo_maximo;
            const isDropTarget = dragOverGroup === col.nombre_grupo;

            return (
              <div
                key={col.nombre_grupo}
                onDragOver={(e) => {
                  if (!canEdit) return;
                  e.preventDefault();
                  setDragOverGroup(col.nombre_grupo);
                }}
                onDragLeave={() => setDragOverGroup(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(col.nombre_grupo, col);
                }}
                className={cn(
                  "flex flex-col rounded-2xl border bg-surface-light p-4 transition dark:bg-surface-dark",
                  isDropTarget
                    ? "border-pine-600 ring-2 ring-pine-500/20"
                    : "border-stone-200 dark:border-stone-800"
                )}
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h4 className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
                        {col.nombre_grupo}
                      </h4>
                      {isTeam && canEdit && onRenameTeam && (
                        <button
                          type="button"
                          onClick={() => onRenameTeam(col.nombre_grupo)}
                          title={`Renombrar "${col.nombre_grupo}"`}
                          aria-label={`Renombrar ${col.nombre_grupo}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-pine-700 dark:hover:bg-stone-800 dark:hover:text-pine-400"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        <Users className="h-3.5 w-3.5" />
                        {total}
                        {col.cupo_maximo ? ` / ${col.cupo_maximo} camas` : " integrantes"}
                      </span>
                      {isRoom && roomSex && (
                        <StatusBadge
                          label={roomSex === "F" ? "Solo Femenino" : roomSex === "M" ? "Solo Masculino" : "Otro"}
                          variant={roomSex === "F" ? "terracotta" : "pine"}
                        />
                      )}
                      {isTeam && (
                        <span className="text-[11px] font-semibold text-stone-600 dark:text-stone-300">
                          · M: {countM} / F: {countF}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 1-Tap Assign button for mobile */}
                  {canEdit && selectedForTap && (
                    <button
                      type="button"
                      disabled={isSexConflict || isFull}
                      onClick={() => {
                        onAssignMember(selectedForTap, col.nombre_grupo, {
                          es_capitan: false,
                          cupo_maximo: col.cupo_maximo,
                        });
                        setSelectedForTap(null);
                      }}
                      className={cn(
                        "shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition",
                        isSexConflict || isFull
                          ? "cursor-not-allowed bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                          : "bg-pine-600 text-white hover:bg-pine-700"
                      )}
                    >
                      {isSexConflict
                        ? "Sexo distinto"
                        : isFull
                        ? "Llena"
                        : "+ Asignar"}
                    </button>
                  )}
                </div>

                {/* Gender balance visual bar for Teams */}
                {isTeam && total > 0 && (
                  <div className="mb-3 flex h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                    <div
                      style={{ width: `${(countM / total) * 100}%` }}
                      className="bg-pine-600 transition-all"
                      title={`Masculino: ${countM}`}
                    />
                    <div
                      style={{ width: `${(countF / total) * 100}%` }}
                      className="bg-terracotta-500 transition-all"
                      title={`Femenino: ${countF}`}
                    />
                  </div>
                )}

                {/* Room capacity visual bar */}
                {isRoom && col.cupo_maximo && (
                  <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
                    <div
                      style={{
                        width: `${Math.min(100, (total / col.cupo_maximo) * 100)}%`,
                      }}
                      className={cn(
                        "h-full transition-all",
                        isFull ? "bg-amber-500" : "bg-pine-600"
                      )}
                    />
                  </div>
                )}

                {/* Member list */}
                <div className="flex-1 space-y-2">
                  {col.members.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 py-5 text-center text-xs text-stone-400 dark:border-stone-800">
                      {isRoom && (
                        <ShieldAlert className="mb-1 h-4 w-4 text-stone-400" />
                      )}
                      Soltá participantes aquí
                    </div>
                  ) : (
                    col.members.map((m) => (
                      <div
                        key={m.inscripcion_id}
                        draggable={canEdit}
                        onDragStart={() => setDraggingId(m.inscripcion_id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverGroup(null);
                        }}
                        className="flex items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-surface-subtle/50 px-3 py-2 text-xs dark:border-stone-800 dark:bg-surface-darkSubtle"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {canEdit && (
                            <GripVertical className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                          )}
                          <span className="truncate font-semibold text-stone-900 dark:text-stone-100">
                            {m.nombre_completo}
                          </span>
                          {m.es_capitan && (
                            <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                              <Crown className="h-3 w-3" /> C
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-medium text-stone-500">
                            {m.sexo}
                          </span>
                          {isTeam && canEdit && onToggleCaptain && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleCaptain(m, col.nombre_grupo)
                              }
                              title={
                                m.es_capitan
                                  ? "Quitar capitanía"
                                  : "Designar Capitán (C)"
                              }
                              className={cn(
                                "rounded-lg p-1 transition",
                                m.es_capitan
                                  ? "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300"
                                  : "text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 dark:hover:bg-stone-700"
                              )}
                            >
                              <Crown className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
