import { useState } from "react";
import { formatARS } from "@/lib/format";

export interface DonutSegment {
  id: string;
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  title: string;
  subtitle?: string;
  segments: DonutSegment[];
  emptyText?: string;
  valueFormatter?: (value: number) => string;
}

export function DonutChart({
  title,
  subtitle,
  segments,
  emptyText = "Sin datos registrados todavía.",
  valueFormatter = formatARS,
}: DonutChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positiveSegments = segments.filter((s) => s.value > 0);
  const total = positiveSegments.reduce((acc, s) => acc + s.value, 0);

  const size = 180;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const activeSeg =
    positiveSegments.find((s) => s.id === hoveredId) ?? null;

  let cumulativeFraction = 0;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-extrabold text-stone-900 dark:text-stone-100">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {subtitle}
          </p>
        )}
      </div>

      {total <= 0 ? (
        <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-stone-200 text-xs text-stone-400 dark:border-stone-800">
          {emptyText}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 md:flex-row md:items-center md:gap-5">
          {/* SVG Interactive Donut */}
          <div className="relative h-[148px] w-[148px] shrink-0 md:h-[180px] md:w-[180px]">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="h-full w-full -rotate-90"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth={strokeWidth}
                className="text-stone-100 dark:text-stone-800"
              />
              {positiveSegments.map((seg) => {
                const fraction = seg.value / total;
                const dashLength = fraction * circumference;
                const dashOffset = -cumulativeFraction * circumference;
                cumulativeFraction += fraction;
                const isHovered = hoveredId === seg.id;

                return (
                  <circle
                    key={seg.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${Math.max(0, dashLength - 1.5)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      setHoveredId((prev) => (prev === seg.id ? null : seg.id))
                    }
                  />
                );
              })}
            </svg>

            {/* Center readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {activeSeg ? activeSeg.label : "Total"}
              </span>
              <span className="mt-0.5 text-xs font-semibold tabular-nums text-[var(--text)] md:text-sm">
                {valueFormatter(activeSeg ? activeSeg.value : total)}
              </span>
              {activeSeg && (
                <span className="text-[11px] font-semibold tabular-nums text-pine-700 dark:text-pine-400">
                  {((activeSeg.value / total) * 100).toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend */}
          <div className="w-full flex-1 divide-y divide-[var(--border)] md:divide-y-0 md:space-y-2">
            {segments.map((seg) => {
              const pct = total > 0 ? (seg.value / total) * 100 : 0;
              const isHovered = hoveredId === seg.id;
              return (
                <div
                  key={seg.id}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`flex items-center justify-between gap-2 px-1 py-2 text-[13px] transition md:rounded-xl md:px-2.5 md:py-1.5 md:text-xs ${
                    isHovered
                      ? "bg-[var(--surface-subtle)]"
                      : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full md:h-2.5 md:w-2.5"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="break-words font-medium text-[var(--text)]">
                      {seg.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 tabular-nums whitespace-nowrap">
                    <span className="font-semibold text-[var(--text)]">
                      {valueFormatter(seg.value)}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
