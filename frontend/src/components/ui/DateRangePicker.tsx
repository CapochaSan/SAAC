import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DateRangeValue {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
}

interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  onChange: (value: DateRangeValue) => void;
  disabled?: boolean;
  className?: string;
}

const WEEKDAYS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"];
const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];
const MONTHS_SHORT_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
const WEEKDAYS_SHORT_ES = ["Dom.", "Lun.", "Mar.", "Mié.", "Jue.", "Vie.", "Sáb."];

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseISO(iso?: string | null): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatReadableDate(iso?: string | null): string {
  const d = parseISO(iso);
  if (!d) return "Elegir fecha";
  return `${WEEKDAYS_SHORT_ES[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT_ES[d.getMonth()]} ${d.getFullYear()}`;
}

function diffDaysInclusive(startIso?: string, endIso?: string): number {
  const s = parseISO(startIso);
  const e = parseISO(endIso);
  if (!s || !e || e < s) return 0;
  return Math.round((e.getTime() - s.getTime()) / (24 * 60 * 60 * 1000)) + 1;
}

function formatDurationLabel(startIso?: string, endIso?: string): string {
  const days = diffDaysInclusive(startIso, endIso);
  if (days <= 0) return "";
  if (days === 1) return "1 día";
  const nights = days - 1;
  return `${days} días · ${nights} ${nights === 1 ? "noche" : "noches"}`;
}

function buildMonthCells(year: number, monthIndex: number): Array<string | null> {
  const first = new Date(year, monthIndex, 1);
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();
  // Lunes = 0 ... Domingo = 6
  const leadEmpty = (first.getDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: leadEmpty }, () => null);
  for (let day = 1; day <= totalDays; day += 1) {
    cells.push(toISO(new Date(year, monthIndex, day)));
  }
  return cells;
}

export function DateRangePicker({
  startDate,
  endDate,
  startTime = "09:00",
  endTime = "18:00",
  onChange,
  disabled = false,
  className,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [draftStartTime, setDraftStartTime] = useState(startTime || "09:00");
  const [draftEndTime, setDraftEndTime] = useState(endTime || "18:00");
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [viewMonth, setViewMonth] = useState(() => {
    const base = parseISO(startDate) ?? new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraftStart(startDate);
    setDraftEnd(endDate);
    setDraftStartTime(startTime || "09:00");
    setDraftEndTime(endTime || "18:00");
    setHoverDate(null);
    const base = parseISO(startDate) ?? new Date();
    setViewMonth({ year: base.getFullYear(), month: base.getMonth() });
  }, [open, startDate, endDate, startTime, endTime]);

  useEffect(() => {
    if (!open || isMobile) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open, isMobile]);

  const durationLabel = formatDurationLabel(startDate, endDate);
  const draftDurationLabel = formatDurationLabel(
    draftStart,
    draftEnd || (hoverDate && hoverDate >= draftStart ? hoverDate : "")
  );

  const secondMonth = useMemo(() => {
    const d = new Date(viewMonth.year, viewMonth.month + 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [viewMonth]);

  const goPrev = () => {
    const d = new Date(viewMonth.year, viewMonth.month - 1, 1);
    setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  const goNext = () => {
    const d = new Date(viewMonth.year, viewMonth.month + 1, 1);
    setViewMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  const handleDayClick = (iso: string) => {
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(iso);
      setDraftEnd("");
      return;
    }
    if (iso < draftStart) {
      setDraftStart(iso);
      setDraftEnd("");
      return;
    }
    setDraftEnd(iso);
  };

  const handleApply = () => {
    if (!draftStart) return;
    const finalEnd = draftEnd && draftEnd >= draftStart ? draftEnd : draftStart;
    onChange({
      startDate: draftStart,
      endDate: finalEnd,
      startTime: draftStartTime || "09:00",
      endTime: draftEndTime || "18:00",
    });
    setOpen(false);
  };

  const handleClear = () => {
    setDraftStart("");
    setDraftEnd("");
    setHoverDate(null);
  };

  const previewEnd =
    draftEnd || (hoverDate && draftStart && hoverDate >= draftStart ? hoverDate : "");

  const renderMonth = (year: number, month: number) => {
    const cells = buildMonthCells(year, month);
    return (
      <div className="min-w-0 flex-1">
        <p className="mb-2 text-center text-[14px] font-semibold text-[var(--text)]">
          {MONTHS_ES[month]} {year}
        </p>
        <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[11px] font-semibold text-[var(--text-muted)]">
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5">
          {cells.map((iso, idx) => {
            if (!iso) {
              return <div key={`empty-${year}-${month}-${idx}`} className="h-11 md:h-9" />;
            }
            const dayNum = Number(iso.slice(8, 10));
            const isStart = draftStart === iso;
            const isEnd = previewEnd === iso && Boolean(draftStart);
            const isInRange =
              Boolean(draftStart) &&
              Boolean(previewEnd) &&
              iso > draftStart &&
              iso < previewEnd;
            const isSelectedEdge = isStart || isEnd;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => handleDayClick(iso)}
                onMouseEnter={() => {
                  if (!isMobile && draftStart && !draftEnd) setHoverDate(iso);
                }}
                onMouseLeave={() => {
                  if (!isMobile) setHoverDate(null);
                }}
                className={cn(
                  "flex min-h-[44px] items-center justify-center text-[14px] tabular-nums transition md:min-h-[36px]",
                  isSelectedEdge
                    ? "rounded-lg bg-[var(--primary)] font-semibold text-white"
                    : isInRange
                      ? "bg-[var(--primary)]/15 font-medium text-[var(--text)]"
                      : "rounded-lg text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                )}
              >
                {dayNum}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const pickerBody = (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className="text-[13px] font-semibold text-[var(--text)]">
            {draftStart && !draftEnd
              ? "2. Elegí la fecha de fin"
              : "1. Elegí la fecha de inicio · 2. Elegí la fecha de fin"}
          </p>
          {draftDurationLabel ? (
            <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--primary)]">
              Duración: {draftDurationLabel}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Mes anterior"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Mes siguiente"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-5 md:flex-row">
        {renderMonth(viewMonth.year, viewMonth.month)}
        {!isMobile ? renderMonth(secondMonth.year, secondMonth.month) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3">
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
            Hora de inicio
          </span>
          <input
            type="time"
            value={draftStartTime}
            onChange={(e) => setDraftStartTime(e.target.value)}
            className="ios-time-input h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] tabular-nums text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
            Hora de fin
          </span>
          <input
            type="time"
            value={draftEndTime}
            onChange={(e) => setDraftEndTime(e.target.value)}
            className="ios-time-input h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-[15px] tabular-nums text-[var(--text)] focus:border-[var(--primary)] focus:outline-none"
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleClear}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border)] px-4 text-[14px] font-medium text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]"
        >
          Limpiar
        </button>
        <button
          type="button"
          disabled={!draftStart}
          onClick={handleApply}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--primary)] px-5 text-[14px] font-semibold text-white transition hover:opacity-95 disabled:opacity-50"
        >
          Aplicar
        </button>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition hover:border-[var(--primary)] focus:border-[var(--primary)] focus:outline-none disabled:opacity-60"
      >
        <div className="flex items-center justify-between gap-2 pb-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
            Fechas y horarios del campamento
          </span>
          {durationLabel ? (
            <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--primary)]">
              {durationLabel}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-2 divide-x divide-[var(--border)]">
          <div className="pr-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Inicio
            </p>
            <p className="mt-0.5 text-[14px] font-semibold tabular-nums text-[var(--text)]">
              {formatReadableDate(startDate)}
            </p>
            <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
              {startTime || "09:00"} hs
            </p>
          </div>
          <div className="pl-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Fin
            </p>
            <p className="mt-0.5 text-[14px] font-semibold tabular-nums text-[var(--text)]">
              {formatReadableDate(endDate)}
            </p>
            <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
              {endTime || "18:00"} hs
            </p>
          </div>
        </div>
      </button>

      {open && !isMobile ? (
        <div className="absolute left-0 top-full z-50 mt-2 w-[620px] max-w-[92vw] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          {pickerBody}
        </div>
      ) : null}

      {open && isMobile && typeof document !== "undefined"
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Seleccionar fechas y horarios"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
            >
              <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)] px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[15px] font-semibold text-[var(--text)]">
                    Fechas y horarios
                  </span>
                  <button
                    type="button"
                    aria-label="Cerrar selector"
                    onClick={() => setOpen(false)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-muted)]"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
                {pickerBody}
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
