import { useState } from "react";
import { GripVertical, UserPlus } from "lucide-react";
import { TeamCard } from "@/components/subgroups/TeamCard";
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
  onAssignMember: (
    participant: BoardParticipant,
    targetGroupName: string,
    options?: {
      es_capitan?: boolean;
      cupo_maximo?: number | null;
      color?: string | null;
    }
  ) => void;
  onToggleCaptain?: (
    participant: BoardParticipant,
    groupName: string
  ) => void;
  onRenameTeam?: (currentName: string, currentColor?: string | null) => void;
}

/**
 * Tactile Drag & Drop board with 1-Tap mobile assignment fallback.
 * Delegates group column rendering to TeamCard with vibrant team colors & captain badges.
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
      color: col.color,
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
              <strong>{selectedForTap.nombre_completo}</strong> (
              {selectedForTap.sexo})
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
                      canEdit && setSelectedForTap(isSelected ? null : p)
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
          {columns.map((col, idx) => {
            const roomSex = isRoom ? getRoomSex(col) : null;
            const isSexConflict =
              isRoom &&
              selectedForTap !== null &&
              roomSex !== null &&
              selectedForTap.sexo !== roomSex;
            const isFull =
              isRoom &&
              col.cupo_maximo != null &&
              col.members.length >= col.cupo_maximo;

            return (
              <TeamCard
                key={col.nombre_grupo}
                col={col}
                columnIndex={idx}
                isRoom={isRoom}
                isTeam={isTeam}
                canEdit={canEdit}
                isDropTarget={dragOverGroup === col.nombre_grupo}
                selectedForTap={selectedForTap}
                roomSex={roomSex}
                isSexConflict={isSexConflict}
                isFull={isFull}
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
                onDragStartMember={(id) => setDraggingId(id)}
                onDragEndMember={() => {
                  setDraggingId(null);
                  setDragOverGroup(null);
                }}
                onTapAssign={() => {
                  if (!selectedForTap) return;
                  onAssignMember(selectedForTap, col.nombre_grupo, {
                    es_capitan: false,
                    cupo_maximo: col.cupo_maximo,
                    color: col.color,
                  });
                  setSelectedForTap(null);
                }}
                onToggleCaptain={onToggleCaptain}
                onRenameTeam={onRenameTeam}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
