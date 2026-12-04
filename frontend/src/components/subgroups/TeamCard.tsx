import {
  Check,
  Crown,
  GripVertical,
  Palette,
  Pencil,
  ShieldAlert,
  Users,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import type { BoardColumn, BoardParticipant } from "@/components/ui/DragDropBoard";
import type { Sexo } from "@/types/saac";

export const TEAM_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: "Rojo Fuego", hex: "#EF4444" },
  { name: "Azul Rey", hex: "#3B82F6" },
  { name: "Verde Esmeralda", hex: "#10B981" },
  { name: "Ámbar Dorado", hex: "#F59E0B" },
  { name: "Violeta", hex: "#8B5CF6" },
  { name: "Rosa", hex: "#EC4899" },
  { name: "Cian", hex: "#06B6D4" },
  { name: "Terracota", hex: "#C85A32" },
];

export function resolveTeamColor(
  color: string | null | undefined,
  fallbackIndex = 0
): string {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color.trim())) {
    return color.trim();
  }
  return TEAM_COLOR_PRESETS[fallbackIndex % TEAM_COLOR_PRESETS.length].hex;
}

interface TeamColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
}

export function TeamColorPicker({ value, onChange }: TeamColorPickerProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300">
          <Palette className="h-3.5 w-3.5" />
          Color del Equipo
        </label>
        <span className="font-mono text-[11px] font-bold text-stone-500">
          {value.toUpperCase()}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TEAM_COLOR_PRESETS.map((preset) => {
          const selected = value.toLowerCase() === preset.hex.toLowerCase();
          return (
            <button
              key={preset.hex}
              type="button"
              onClick={() => onChange(preset.hex)}
              title={preset.name}
              aria-label={`Color ${preset.name}`}
              style={{ backgroundColor: preset.hex }}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-xl text-white transition-transform hover:scale-105",
                selected && "ring-2 ring-stone-900 ring-offset-2 dark:ring-white dark:ring-offset-surface-dark"
              )}
            >
              {selected && <Check className="h-4 w-4 stroke-[3]" />}
            </button>
          );
        })}

        {/* Custom color input */}
        <label
          title="Elegir color personalizado"
          className="relative flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-surface-subtle px-2.5 text-[11px] font-semibold text-stone-700 hover:border-stone-300 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300"
        >
          <span
            className="h-4 w-4 rounded-full border border-black/15"
            style={{ backgroundColor: value }}
          />
          <span>Personalizado</span>
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#EF4444"}
            onChange={(e) => onChange(e.target.value)}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}

interface TeamCardProps {
  col: BoardColumn;
  columnIndex: number;
  isRoom: boolean;
  isTeam: boolean;
  canEdit: boolean;
  isDropTarget: boolean;
  selectedForTap: BoardParticipant | null;
  roomSex: Sexo | null;
  isSexConflict: boolean;
  isFull: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  onDragStartMember: (id: number) => void;
  onDragEndMember: () => void;
  onTapAssign: () => void;
  onToggleCaptain?: (participant: BoardParticipant, groupName: string) => void;
  onRenameTeam?: (currentName: string, currentColor?: string | null) => void;
}

export function TeamCard({
  col,
  columnIndex,
  isRoom,
  isTeam,
  canEdit,
  isDropTarget,
  selectedForTap,
  roomSex,
  isSexConflict,
  isFull,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragStartMember,
  onDragEndMember,
  onTapAssign,
  onToggleCaptain,
  onRenameTeam,
}: TeamCardProps) {
  const countM = col.members.filter((m) => m.sexo === "M").length;
  const countF = col.members.filter((m) => m.sexo === "F").length;
  const total = col.members.length;
  const teamColor = isTeam ? resolveTeamColor(col.color, columnIndex) : null;

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={
        teamColor
          ? {
              borderColor: isDropTarget ? teamColor : `${teamColor}55`,
              boxShadow: isDropTarget ? `0 0 0 2px ${teamColor}33` : undefined,
            }
          : undefined
      }
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border bg-surface-light p-4 transition dark:bg-surface-dark",
        !teamColor &&
          (isDropTarget
            ? "border-pine-600 ring-2 ring-pine-500/20"
            : "border-stone-200 dark:border-stone-800")
      )}
    >
      {/* Dynamic Team Color Top Accent Bar */}
      {teamColor && (
        <div
          aria-hidden="true"
          style={{ backgroundColor: teamColor }}
          className="absolute inset-x-0 top-0 h-1.5"
        />
      )}

      <div className={cn("mb-3 flex items-start justify-between gap-2", teamColor && "pt-1")}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {teamColor && (
              <span
                aria-hidden="true"
                style={{ backgroundColor: teamColor }}
                className="h-3 w-3 shrink-0 rounded-full shadow-sm"
              />
            )}
            <h4 className="truncate text-sm font-extrabold text-stone-900 dark:text-stone-100">
              {col.nombre_grupo}
            </h4>
            {canEdit && onRenameTeam && (
              <button
                type="button"
                onClick={() => onRenameTeam(col.nombre_grupo, teamColor)}
                title={
                  isTeam
                    ? `Editar nombre y color de "${col.nombre_grupo}"`
                    : `Renombrar "${col.nombre_grupo}"`
                }
                aria-label={`Editar ${col.nombre_grupo}`}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-stone-200/80 bg-surface-subtle px-2 text-[11px] font-semibold text-stone-600 transition hover:border-pine-500 hover:text-stone-900 dark:border-stone-700 dark:bg-surface-darkSubtle dark:text-stone-300 dark:hover:text-white"
              >
                <Pencil className="h-3 w-3" />
                <span className="hidden xs:inline">
                  {isTeam ? "Color / Editar" : "Editar"}
                </span>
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
                label={
                  roomSex === "F"
                    ? "Solo Femenino"
                    : roomSex === "M"
                    ? "Solo Masculino"
                    : "Otro"
                }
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
            onClick={onTapAssign}
            style={
              teamColor && !isSexConflict && !isFull
                ? { backgroundColor: teamColor }
                : undefined
            }
            className={cn(
              "shrink-0 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition",
              isSexConflict || isFull
                ? "cursor-not-allowed bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                : "bg-pine-600 text-white hover:opacity-90"
            )}
          >
            {isSexConflict ? "Sexo distinto" : isFull ? "Llena" : "+ Asignar"}
          </button>
        )}
      </div>

      {/* Gender balance visual bar for Teams */}
      {isTeam && total > 0 && (
        <div className="mb-3 flex h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800">
          <div
            style={{
              width: `${(countM / total) * 100}%`,
              backgroundColor: teamColor || "#1F5E4B",
            }}
            className="transition-all"
            title={`Masculino: ${countM}`}
          />
          <div
            style={{
              width: `${(countF / total) * 100}%`,
              backgroundColor: teamColor ? `${teamColor}75` : "#C85A32",
            }}
            className="transition-all"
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
            {isRoom && <ShieldAlert className="mb-1 h-4 w-4 text-stone-400" />}
            Soltá participantes aquí
          </div>
        ) : (
          col.members.map((m) => (
            <div
              key={m.inscripcion_id}
              draggable={canEdit}
              onDragStart={() => onDragStartMember(m.inscripcion_id)}
              onDragEnd={onDragEndMember}
              style={
                m.es_capitan && teamColor
                  ? {
                      borderColor: `${teamColor}70`,
                      backgroundColor: `${teamColor}12`,
                    }
                  : undefined
              }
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
                  <span
                    style={
                      teamColor
                        ? { backgroundColor: teamColor, color: "#FFFFFF" }
                        : undefined
                    }
                    className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                  >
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
                    onClick={() => onToggleCaptain(m, col.nombre_grupo)}
                    title={
                      m.es_capitan
                        ? "Quitar capitanía"
                        : "Designar Capitán (C)"
                    }
                    style={
                      m.es_capitan && teamColor
                        ? { backgroundColor: `${teamColor}22`, color: teamColor }
                        : undefined
                    }
                    className={cn(
                      "rounded-lg p-1 transition",
                      m.es_capitan
                        ? "bg-amber-100 text-amber-700"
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
}
