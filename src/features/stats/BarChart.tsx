"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { clamp } from "@/lib/settings";
import { labelStep, niceTicks } from "./stats";

export interface ChartDatum {
  key: string;
  /** Short axis label, e.g. "Mon" or "Dec 12". */
  label: string;
  /** Full label for the tooltip and table, e.g. "Mon, Dec 12". */
  longLabel: string;
  value: number | null;
  /** The value as people read it, e.g. "23 min". */
  valueText: string;
  /** Optional second line, e.g. "4,210 words". */
  detail?: string;
}

export const AXIS_LEFT = 40;
export const PAD_TOP = 24;
export const PLOT_HEIGHT = 168;
export const AXIS_BOTTOM = 28;
const MAX_BAR_WIDTH = 24;
const BAR_GAP = 2;
const BAR_RADIUS = 4;

export function useElementWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Arrow keys walk through the points that have values; focus shows the latest. */
export function useChartNavigation(indices: readonly number[]) {
  const [active, setActive] = useState<number | null>(null);
  const last = indices[indices.length - 1] ?? null;

  const handleKeyDown = (event: KeyboardEvent) => {
    const position = active === null ? indices.length - 1 : indices.indexOf(active);
    let next: number | null | undefined;
    if (event.key === "ArrowLeft") next = indices[clamp(position - 1, 0, indices.length - 1)];
    else if (event.key === "ArrowRight") next = indices[clamp(position + 1, 0, indices.length - 1)];
    else if (event.key === "Home") next = indices[0];
    else if (event.key === "End") next = last;
    else if (event.key === "Escape") next = null;
    else return;
    event.preventDefault();
    setActive(next ?? null);
  };

  return {
    active,
    setActive,
    handleKeyDown,
    // A tap focuses the chart after pointerdown picked a point: keep that point.
    handleFocus: () => setActive((current) => current ?? last),
    handleBlur: () => setActive(null),
  };
}

export function ChartTooltip({ x, y, width, datum }: { x: number; y: number; width: number; datum: ChartDatum }) {
  const left = clamp(x, 64, Math.max(64, width - 64));
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-ink px-3 py-2 text-center text-bg shadow-card"
      style={{ left, top: Math.max(0, y - 12) }}
    >
      <p className="text-sm font-semibold whitespace-nowrap">{datum.valueText}</p>
      <p className="text-xs whitespace-nowrap opacity-80">{datum.longLabel}</p>
      {datum.detail && <p className="text-xs whitespace-nowrap opacity-80">{datum.detail}</p>}
    </div>
  );
}

/** The table twin of a chart, so no value depends on hovering. */
export function ChartTable({ caption, valueHeading, rows }: { caption: string; valueHeading: string; rows: readonly ChartDatum[] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted hover:text-ink">Show as a table</summary>
      {rows.length === 0 ? (
        <p className="mt-2 text-muted">Nothing to show for this period.</p>
      ) : (
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-muted">
              <th scope="col" className="py-1 font-medium">
                Day
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {valueHeading}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-line">
                <th scope="row" className="py-1.5 font-normal">
                  {row.longLabel}
                </th>
                <td className="py-1.5 text-right tabular-nums">
                  {row.valueText}
                  {row.detail && <span className="text-muted"> · {row.detail}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

/** Rounded at the data end, square at the baseline. */
function barPath(x: number, top: number, width: number, base: number): string {
  const radius = Math.min(BAR_RADIUS, width / 2, base - top);
  return `M${x},${base}V${top + radius}Q${x},${top} ${x + radius},${top}H${x + width - radius}Q${x + width},${top} ${x + width},${top + radius}V${base}Z`;
}

type BarChartProps = {
  data: readonly ChartDatum[];
  /** Accessible name, e.g. "Minutes read per day". */
  label: string;
  formatTick: (value: number) => string;
};

export function BarChart({ data, label, formatTick }: BarChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const indices = useMemo(() => data.map((_, index) => index), [data]);
  const { active, setActive, handleKeyDown, handleFocus, handleBlur } = useChartNavigation(indices);

  const values = data.map((datum) => datum.value ?? 0);
  const ticks = niceTicks(0, Math.max(0, ...values));
  const top = ticks[ticks.length - 1];
  const base = PAD_TOP + PLOT_HEIGHT;
  const height = base + AXIS_BOTTOM;
  const plotWidth = Math.max(0, width - AXIS_LEFT);
  const band = data.length > 0 ? plotWidth / data.length : 0;
  const barWidth = Math.max(1, Math.min(MAX_BAR_WIDTH, band - BAR_GAP));
  const step = labelStep(data.length, plotWidth);
  const peak = values.reduce((best, value, index) => (value > 0 && value >= values[best] ? index : best), 0);
  const yOf = (value: number) => base - (value / top) * PLOT_HEIGHT;
  const centerOf = (index: number) => AXIS_LEFT + band * (index + 0.5);
  const activeDatum = active === null ? undefined : data[active];

  const handlePointer = (event: PointerEvent<SVGRectElement>) => {
    if (band <= 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setActive(clamp(Math.floor((event.clientX - bounds.left) / band), 0, data.length - 1));
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each day.`}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className="relative touch-pan-y rounded-xl outline-offset-4"
      style={{ height }}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden className="block overflow-visible">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={AXIS_LEFT} x2={width} y1={yOf(tick)} y2={yOf(tick)} className="stroke-line" strokeWidth={1} shapeRendering="crispEdges" />
              <text x={AXIS_LEFT - 8} y={yOf(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {data.map((datum, index) => {
            const value = values[index];
            if (value <= 0) return null;
            const x = centerOf(index) - barWidth / 2;
            return (
              <path
                key={datum.key}
                d={barPath(x, Math.min(yOf(value), base - 1), barWidth, base)}
                className={index === active ? "fill-accent-strong" : "fill-chart"}
              />
            );
          })}
          {active === null && values[peak] > 0 && (
            <text x={centerOf(peak)} y={yOf(values[peak]) - 7} textAnchor="middle" className="fill-ink text-[11px] font-medium">
              {data[peak].valueText}
            </text>
          )}
          {data.map((datum, index) =>
            (data.length - 1 - index) % step === 0 ? (
              <text key={datum.key} x={centerOf(index)} y={base + 18} textAnchor="middle" className="fill-muted text-[11px]">
                {datum.label}
              </text>
            ) : null,
          )}
          <rect
            x={AXIS_LEFT}
            y={0}
            width={plotWidth}
            height={base}
            fill="transparent"
            onPointerDown={handlePointer}
            onPointerMove={handlePointer}
            onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          />
        </svg>
      )}
      {activeDatum && active !== null && <ChartTooltip x={centerOf(active)} y={yOf(values[active])} width={width} datum={activeDatum} />}
      <p className="sr-only" aria-live="polite">
        {activeDatum ? `${activeDatum.longLabel}: ${activeDatum.valueText}` : ""}
      </p>
    </div>
  );
}
