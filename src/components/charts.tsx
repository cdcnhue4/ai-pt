"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

// Single-series SVG charts, hand-rolled to avoid a charting dependency.
// Specs follow the dataviz guide: ≤24px bars with a 4px rounded top, 2px lines,
// ≥8px dots with a 2px surface ring, hairline grid, text in text tokens only,
// a hover/focus tooltip on every mark, and a table view for every chart.

/**
 * Plain data only: charts are client components fed from server components,
 * so formatting arrives as precomputed strings rather than formatter functions.
 * `display` is the value as shown in a direct label (e.g. "70,3 kg").
 */
export type ChartPoint = { label: string; value: number; display: string; tooltip: string };

const HEIGHT = 200;
const PAD = { top: 16, right: 12, bottom: 28, left: 44 };

/**
 * Container width via ResizeObserver; 0 until measured, so SSR renders an empty,
 * fixed-height box. The SVG is absolutely positioned so its pixel width never
 * props the container open (it must be able to shrink on rotate/resize).
 */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** 3–5 round tick values covering [min, max]. */
function niceTicks(min: number, max: number, count = 4) {
  if (max === min) max = min + 1;
  const raw = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)!;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

export function compact(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}K`;
  return n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}

function Frame({
  title,
  data,
  valueHeader,
  children,
}: {
  title: string;
  data: ChartPoint[];
  valueHeader: string;
  children: ReactNode;
}) {
  return (
    <figure className="space-y-2">
      {children}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Xem dạng bảng</summary>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">{title}</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Thời điểm</th>
              <th className="py-1 text-right font-medium">{valueHeader}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {data.map((d, i) => (
              <tr key={i} className="border-t border-border">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right">{d.value.toLocaleString("vi-VN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  // Kept inside the chart box horizontally.
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
      style={{ left, top: y - 8 }}
    >
      {children}
    </div>
  );
}

function GridAndAxis({ ticks, y, width }: { ticks: number[]; y: (v: number) => number; width: number }) {
  return (
    <g>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
          <text
            x={PAD.left - 6}
            y={y(t)}
            dy="0.32em"
            textAnchor="end"
            className="fill-muted-foreground text-[11px] tabular-nums"
          >
            {compact(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Labels near the chart edges align to the edge instead of centering past it and getting clipped. */
function edgeAnchor(x: number, width: number) {
  if (x > width - PAD.right - 20) return "end";
  if (x < PAD.left + 20) return "start";
  return "middle";
}

/** Every nth label so ticks never collide (~44px per label). */
function labelStride(count: number, plotWidth: number) {
  return Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plotWidth / 44))));
}

export function BarChart({ title, data, valueHeader }: { title: string; data: ChartPoint[]; valueHeader: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const ticks = niceTicks(0, Math.max(...data.map((d) => d.value), 1));
  const top = ticks.at(-1)!;
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.min(24, band * 0.6);
  const stride = labelStride(data.length, plotW);

  return (
    <Frame title={title} data={data} valueHeader={valueHeader}>
      <div ref={ref} className="relative" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={title} className="absolute inset-0">
            <GridAndAxis ticks={ticks} y={y} width={width} />
            {data.map((d, i) => {
              const cx = PAD.left + band * i + band / 2;
              const h = Math.max(0, y(0) - y(d.value));
              const r = Math.min(4, h, barW / 2);
              const x0 = cx - barW / 2;
              const yTop = y(0) - h;
              return (
                <g
                  key={i}
                  tabIndex={0}
                  aria-label={d.tooltip}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  className="outline-none"
                >
                  {/* Whole band is the hit target, not just the painted bar. */}
                  <rect x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} fill="transparent" />
                  {h > 0 && (
                    <path
                      d={`M${x0},${y(0)} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${y(0)} Z`}
                      fill="var(--chart)"
                      opacity={active === null || active === i ? 1 : 0.45}
                    />
                  )}
                  {i % stride === (data.length - 1) % stride && (
                    <text
                      x={cx}
                      y={HEIGHT - 8}
                      textAnchor={edgeAnchor(cx, width)}
                      className="fill-muted-foreground text-[11px]"
                    >
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {active !== null && width > 0 && (
          <Tooltip x={PAD.left + band * active + band / 2} y={y(data[active].value)} width={width}>
            {data[active].tooltip}
          </Tooltip>
        )}
      </div>
    </Frame>
  );
}

export function LineChart({ title, data, valueHeader }: { title: string; data: ChartPoint[]; valueHeader: string }) {
  const { ref, width } = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const values = data.map((d) => d.value);
  // Not zero-based: a body-weight line from 0 would be flat. Pad the range a little.
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.15, 1);
  const ticks = niceTicks(lo - pad, hi + pad);
  const yMin = ticks[0];
  const yMax = ticks.at(-1)!;
  const y = (v: number) => PAD.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const x = (i: number) => PAD.left + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
  const stride = labelStride(data.length, plotW);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const last = data.length - 1;
  // A line arriving from above leaves the space below the end point free, and vice versa.
  const arrivesFromAbove = last > 0 && data[last - 1].value > data[last].value;
  const below = y(data[last].value) + 20;
  const endLabelY = arrivesFromAbove && below < PAD.top + plotH ? below : y(data[last].value) - 12;

  /** Crosshair: snap to the nearest point along X. */
  function onMove(event: PointerEvent<SVGRectElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left + PAD.left;
    let nearest = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(nearest) - px)) nearest = i;
    setActive(nearest);
  }

  return (
    <Frame title={title} data={data} valueHeader={valueHeader}>
      <div
        ref={ref}
        className="relative outline-none"
        style={{ height: HEIGHT }}
        tabIndex={0}
        aria-label={`${title}. Dùng phím mũi tên để xem từng điểm.`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? -1) + 1));
          if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? data.length) - 1));
        }}
        onBlur={() => setActive(null)}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={title} className="absolute inset-0">
            <GridAndAxis ticks={ticks} y={y} width={width} />
            <path d={`${path} L${x(last)},${y(yMin)} L${x(0)},${y(yMin)} Z`} fill="var(--chart)" opacity={0.1} />
            <path
              d={path}
              fill="none"
              stroke="var(--chart)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {data.map((d, i) =>
              i % stride === last % stride ? (
                <text
                  key={i}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor={edgeAnchor(x(i), width)}
                  className="fill-muted-foreground text-[11px]"
                >
                  {d.label}
                </text>
              ) : null,
            )}
            {active !== null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={PAD.top}
                y2={PAD.top + plotH}
                stroke="var(--muted-foreground)"
                strokeWidth={1}
              />
            )}
            {/* Dots only where they help: few points, the hovered one, and the end. */}
            {data.map((d, i) =>
              data.length <= 12 || i === active || i === last ? (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(d.value)}
                  r={i === active ? 6 : 4}
                  fill="var(--chart)"
                  stroke="var(--card)"
                  strokeWidth={2}
                />
              ) : null,
            )}
            {/* Selective direct label: the latest value only, on the side the line doesn't come from. */}
            <text
              x={data.length === 1 ? x(last) : x(last) - 8}
              y={endLabelY}
              textAnchor={data.length === 1 ? "middle" : "end"}
              className="fill-foreground text-xs font-semibold"
            >
              {data[last].display}
            </text>
            <rect
              x={PAD.left}
              y={PAD.top}
              width={plotW}
              height={plotH}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setActive(null)}
            />
          </svg>
        )}
        {active !== null && width > 0 && (
          <Tooltip x={x(active)} y={y(data[active].value)} width={width}>
            {data[active].tooltip}
          </Tooltip>
        )}
      </div>
    </Frame>
  );
}
