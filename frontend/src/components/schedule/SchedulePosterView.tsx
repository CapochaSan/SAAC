import {
  BookOpen,
  Flame,
  Flashlight,
  Music,
  Pencil,
  Shirt,
  Sparkles,
  Trophy,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScheduleActivityDTO } from "@/types/saac";

export interface PosterHitoDef {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const POSTER_HITOS: PosterHitoDef[] = [
  { id: "Flame", label: "Fogón", Icon: Flame },
  { id: "Flashlight", label: "Nocturno", Icon: Flashlight },
  { id: "Shirt", label: "Remera / Color", Icon: Shirt },
  { id: "Waves", label: "Pileta / Agua", Icon: Waves },
  { id: "Sparkles", label: "Especial", Icon: Sparkles },
  { id: "Music", label: "Adoración", Icon: Music },
  { id: "Trophy", label: "Deportes", Icon: Trophy },
  { id: "BookOpen", label: "Palabra", Icon: BookOpen },
];

const HITO_MAP = new Map(POSTER_HITOS.map((h) => [h.id, h]));

const WEEKDAYS_SHORT = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const MONTHS_SHORT = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
];

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatPosterDayBadge(iso: string, dayIndex: number): string {
  const d = parseIso(iso);
  if (Number.isNaN(d.getTime())) return `DÍA ${dayIndex + 1}`;
  return `DÍA ${dayIndex + 1} · ${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

function formatTime(hhmm: string, mode: "24h" | "ampm"): string {
  if (mode === "24h") return hhmm;
  const [hRaw, mRaw] = hhmm.split(":");
  const h = Number(hRaw);
  const m = mRaw ?? "00";
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m} ${suffix}`;
}

interface PosterRow {
  horaInicio: string;
  horaFin: string;
  items: ScheduleActivityDTO[];
}

function groupRows(activities: ScheduleActivityDTO[]): PosterRow[] {
  const sorted = [...activities].sort((a, b) =>
    `${a.hora_inicio}-${a.hora_fin}`.localeCompare(`${b.hora_inicio}-${b.hora_fin}`)
  );
  const rows: PosterRow[] = [];
  for (const act of sorted) {
    const prev = rows[rows.length - 1];
    if (
      prev &&
      prev.horaInicio === act.hora_inicio &&
      prev.horaFin === act.hora_fin
    ) {
      prev.items.push(act);
    } else {
      rows.push({
        horaInicio: act.hora_inicio,
        horaFin: act.hora_fin,
        items: [act],
      });
    }
  }
  return rows;
}

export interface SchedulePosterViewProps {
  campName: string;
  dayIso: string;
  dayIndex: number;
  activities: ScheduleActivityDTO[];
  hitos: string[];
  timeFormat: "24h" | "ampm";
  canEdit?: boolean;
  exportMode?: boolean;
  onEditActivity?: (act: ScheduleActivityDTO) => void;
  onOpenHitosEditor?: () => void;
}

export function SchedulePosterView({
  campName,
  dayIso,
  dayIndex,
  activities,
  hitos,
  timeFormat,
  canEdit = false,
  exportMode = false,
  onEditActivity,
  onOpenHitosEditor,
}: SchedulePosterViewProps) {
  const rows = groupRows(activities);
  const resolvedHitos = hitos
    .map((id) => HITO_MAP.get(id))
    .filter((x): x is PosterHitoDef => Boolean(x))
    .slice(0, 4);

  return (
    <div
      className={cn(
        "bg-[#FDFBF7] text-[#111827] border-2 border-[#111827]",
        exportMode ? "w-[794px] p-10" : "mx-auto w-full max-w-[794px] rounded-xl p-4 sm:p-8"
      )}
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b-2 border-[#111827] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#4B5563]">
            {campName}
          </p>
          <h2
            className={cn(
              "font-black uppercase leading-none tracking-tight text-[#111827]",
              exportMode ? "mt-1.5 text-[40px]" : "mt-1 text-[28px] sm:text-[36px]"
            )}
          >
            CRONOGRAMA DIARIO
          </h2>
        </div>

        <div className="shrink-0 self-start border-[1.5px] border-[#111827] bg-white px-3.5 py-2 sm:self-auto">
          <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#4B5563]">
            DÍA
          </span>
          <span className="block whitespace-nowrap text-[14px] font-black uppercase tabular-nums tracking-tight text-[#111827] sm:text-[15px]">
            {formatPosterDayBadge(dayIso, dayIndex)}
          </span>
        </div>
      </div>

      {/* Rows */}
      <div className="border-b-2 border-[#111827]">
        {rows.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-[14px] font-bold uppercase tracking-wider text-[#6B7280]">
              Sin actividades cargadas para este día
            </p>
          </div>
        ) : (
          rows.map((row, rIdx) => {
            const isParallel = row.items.length > 1;
            const timeLabel = `${formatTime(row.horaInicio, timeFormat)}`;
            const endLabel = `${formatTime(row.horaFin, timeFormat)}`;

            return (
              <div
                key={`${row.horaInicio}-${row.horaFin}-${rIdx}`}
                className={cn(
                  "flex items-stretch",
                  rIdx < rows.length - 1 && "border-b border-[#111827]"
                )}
              >
                {/* Left Time Column */}
                <div
                  className={cn(
                    "flex shrink-0 flex-col justify-center border-r-2 border-[#111827] py-3 pr-2.5 text-right tabular-nums",
                    exportMode ? "w-[124px] py-4 pr-4" : "w-[96px] sm:w-[118px] sm:pr-3.5"
                  )}
                >
                  <span
                    className={cn(
                      "font-black leading-tight text-[#111827]",
                      exportMode ? "text-[18px]" : "text-[15px] sm:text-[17px]"
                    )}
                  >
                    {timeLabel}
                  </span>
                  <span
                    className={cn(
                      "font-semibold leading-tight text-[#4B5563]",
                      exportMode ? "text-[13px]" : "text-[11px] sm:text-[12px]"
                    )}
                  >
                    {endLabel}
                  </span>
                </div>

                {/* Right Activity Column */}
                <div className="flex min-w-0 flex-1 flex-col justify-center divide-y divide-dashed divide-[#9CA3AF]">
                  {row.items.map((act) => {
                    const interactive = !exportMode && canEdit && Boolean(onEditActivity);
                    const metaParts: string[] = [];
                    if (isParallel) metaParts.push("EN PARALELO");
                    if (act.ubicacion) metaParts.push(act.ubicacion);
                    const content = (
                      <>
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "font-extrabold uppercase leading-snug tracking-tight text-[#111827]",
                              exportMode ? "text-[19px]" : "text-[15px] sm:text-[17px]"
                            )}
                          >
                            {act.titulo}
                          </p>
                          {metaParts.length > 0 ? (
                            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#4B5563]">
                              {metaParts.join(" · ")}
                            </p>
                          ) : null}
                        </div>
                        {interactive ? (
                          <Pencil
                            className="h-4 w-4 shrink-0 text-[#6B7280]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : null}
                      </>
                    );

                    if (interactive) {
                      return (
                        <button
                          key={act.id}
                          type="button"
                          onClick={() => onEditActivity?.(act)}
                          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-[#111827]/5 sm:px-4"
                        >
                          {content}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={act.id}
                        className={cn(
                          "flex items-center justify-between gap-3",
                          exportMode ? "px-5 py-4" : "px-3.5 py-2.5 sm:px-4"
                        )}
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Daily Hitos (0-4 monochrome circular icons) */}
      {(resolvedHitos.length > 0 || (!exportMode && canEdit)) ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4",
            exportMode ? "mt-6" : "mt-5"
          )}
        >
          <div className="flex flex-wrap items-center gap-4">
            {resolvedHitos.map(({ id, label, Icon }) => (
              <div key={id} className="flex flex-col items-center gap-1.5">
                <div
                  className={cn(
                    "flex items-center justify-center rounded-full border-2 border-[#111827] bg-white text-[#111827]",
                    exportMode ? "h-14 w-14" : "h-12 w-12"
                  )}
                >
                  <Icon
                    className={exportMode ? "h-6 w-6" : "h-5 w-5"}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#111827]">
                  {label}
                </span>
              </div>
            ))}
            {resolvedHitos.length === 0 && !exportMode && canEdit ? (
              <p className="text-[12px] font-medium text-[#6B7280]">
                Sin hitos destacados en este día (opcional, hasta 4 íconos).
              </p>
            ) : null}
          </div>

          {!exportMode && canEdit && onOpenHitosEditor ? (
            <button
              type="button"
              onClick={onOpenHitosEditor}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#111827]/30 bg-white px-3 text-[12px] font-semibold text-[#111827] hover:bg-[#111827]/5"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              Editar hitos del día
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
