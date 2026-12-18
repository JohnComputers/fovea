"use client";

import { useMemo, type PointerEvent } from "react";
import { AXIS_BOTTOM, AXIS_LEFT, ChartTooltip, PAD_TOP, PLOT_HEIGHT, useChartNavigation, useElementWidth, type ChartDatum } from "./BarChart";
import { labelStep, niceTicks } from "./stats";

const SIDE_PAD = 12;

type LineChartProps = {
  /** One entry per day; null where there is no value. Lines join the days that have one. */
  data: readonly ChartDatum[];
  label: string;
  formatTick: (value: number) => string;
};

export function LineChart({ data, label, formatTick }: LineChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const indices = useMemo(() => data.flatMap((datum, index) => (datum.value === null ? [] : [index])), [data]);
  const { active, setActive, handleKeyDown, handleFocus, handleBlur } = useChartNavigation(indices);

  const valueAt = (index: number) => data[index]?.value ?? 0;
  const values = indices.length > 0 ? indices.map(valueAt) : [0];
  const ticks = niceTicks(Math.min(...values) * 0.9, Math.max(...values) * 1.05);
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const base = PAD_TOP + PLOT_HEIGHT;
  const height = base + AXIS_BOTTOM;
  const plotLeft = AXIS_LEFT + SIDE_PAD;
  const plotRight = Math.max(plotLeft, width - SIDE_PAD);
  const step = labelStep(data.length, plotRight - plotLeft);
  const xOf = (index: number) => (data.length > 1 ? plotLeft + ((plotRight - plotLeft) * index) / (data.length - 1) : (plotLeft + plotRight) / 2);
  const yOf = (value: number) => base - ((value - low) / (high - low)) * PLOT_HEIGHT;
  const path = indices.map((index, n) => `${n === 0 ? "M" : "L"}${xOf(index)},${yOf(valueAt(index))}`).join("");
  const last = indices[indices.length - 1] ?? 0;
  const lastX = xOf(last);
  const activeDatum = active === null ? undefined : data[active];

  const handlePointer = (event: PointerEvent<SVGRectElement>) => {
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left + AXIS_LEFT;
    const nearest = indices.reduce((best, index) => (Math.abs(xOf(index) - x) < Math.abs(xOf(best) - x) ? index : best), indices[0]);
    setActive(nearest);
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
      {width > 0 && indices.length > 0 && (
        <svg width={width} height={height} aria-hidden className="block overflow-visible">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={AXIS_LEFT} x2={width} y1={yOf(tick)} y2={yOf(tick)} className="stroke-line" strokeWidth={1} shapeRendering="crispEdges" />
              <text x={AXIS_LEFT - 8} y={yOf(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                {formatTick(tick)}
              </text>
            </g>
          ))}
          {data.map((datum, index) =>
            (data.length - 1 - index) % step === 0 ? (
              <text key={datum.key} x={xOf(index)} y={base + 18} textAnchor="middle" className="fill-muted text-[11px]">
                {datum.label}
              </text>
            ) : null,
          )}
          {activeDatum && active !== null && (
            <line x1={xOf(active)} x2={xOf(active)} y1={PAD_TOP} y2={base} className="stroke-faint" strokeWidth={1} shapeRendering="crispEdges" />
          )}
          <path d={path} fill="none" className="stroke-chart" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={lastX} cy={yOf(valueAt(last))} r={4} className="fill-chart stroke-surface" strokeWidth={2} />
          {activeDatum && active !== null && active !== last && (
            <circle cx={xOf(active)} cy={yOf(valueAt(active))} r={4} className="fill-chart stroke-surface" strokeWidth={2} />
          )}
          {active === null && (
            <text
              x={lastX}
              y={yOf(valueAt(last)) - 12}
              textAnchor={lastX > width - 48 ? "end" : "middle"}
              className="fill-ink text-[11px] font-medium"
            >
              {data[last].valueText}
            </text>
          )}
          <rect
            x={AXIS_LEFT}
            y={0}
            width={Math.max(0, width - AXIS_LEFT)}
            height={base}
            fill="transparent"
            onPointerDown={handlePointer}
            onPointerMove={handlePointer}
            onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          />
        </svg>
      )}
      {activeDatum && active !== null && <ChartTooltip x={xOf(active)} y={yOf(valueAt(active))} width={width} datum={activeDatum} />}
      <p className="sr-only" aria-live="polite">
        {activeDatum ? `${activeDatum.longLabel}: ${activeDatum.valueText}` : ""}
      </p>
    </div>
  );
}
