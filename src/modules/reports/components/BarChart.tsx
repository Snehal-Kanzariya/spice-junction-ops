"use client";

import { useState } from "react";
import { rupees, rupeesShort } from "../format";

export interface Bar {
  key: string;
  label: string; // shown under the bar
  value: number; // paise
  detail?: string; // extra line in the tooltip
  highlight?: boolean;
}

/**
 * Simple single-series vertical bar chart drawn in SVG. One hue: highlighted
 * bars use the darker step. Tap or hover a bar to see its exact figure.
 */
export function BarChart({ bars, height = 260, ariaLabel }: { bars: Bar[]; height?: number; ariaLabel: string }) {
  const [active, setActive] = useState<string | null>(null);
  const W = 720;
  const H = height;
  const pad = { top: 28, right: 8, bottom: 34, left: 56 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const max = Math.max(...bars.map((b) => b.value), 0);
  const niceMax = niceCeil(max);
  const ticks = niceMax > 0 ? [0, niceMax / 2, niceMax] : [0];
  const slot = plotW / Math.max(bars.length, 1);
  const barW = Math.max(6, Math.min(44, slot - 6));
  const y = (v: number) => pad.top + plotH - (niceMax > 0 ? (v / niceMax) * plotH : 0);
  const peak = bars.reduce<Bar | null>((p, b) => (b.value > 0 && (!p || b.value > p.value) ? b : p), null);
  const activeBar = bars.find((b) => b.key === active) ?? null;
  // Skip some axis labels when there are many bars so they never collide.
  const labelEvery = bars.length > 14 ? 2 : 1;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} onMouseLeave={() => setActive(null)}>
        {/* Shaded band marks highlighted slots (e.g. the evening rush) even when they are empty */}
        {bars.map((b, i) =>
          b.highlight ? (
            <rect key={`band-${b.key}`} x={pad.left + slot * i} y={pad.top} width={slot} height={plotH} className="chart-band" />
          ) : null
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={pad.left - 8} y={y(t) + 5} textAnchor="end" className="chart-axis">
              {rupeesShort(t)}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const cx = pad.left + slot * i + slot / 2;
          const top = y(b.value);
          const h = pad.top + plotH - top;
          return (
            <g key={b.key}>
              {b.value > 0 && (
                <path
                  style={{ "--i": i } as React.CSSProperties}
                  d={roundedTopBar(cx - barW / 2, top, barW, h, Math.min(4, barW / 2, h))}
                  className={`chart-bar ${b.highlight ? "is-highlight" : ""} ${active === b.key ? "is-active" : ""}`}
                />
              )}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 10} textAnchor="middle" className="chart-axis">
                  {b.label}
                </text>
              )}
              {/* Large invisible hit area: easier to tap than the bar itself */}
              <rect
                x={cx - slot / 2}
                y={pad.top}
                width={slot}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setActive(b.key)}
                onClick={() => setActive(active === b.key ? null : b.key)}
              />
            </g>
          );
        })}
        <line x1={pad.left} x2={W - pad.right} y1={y(0)} y2={y(0)} className="chart-baseline" />
        {peak && !activeBar && (
          <text
            x={pad.left + slot * bars.indexOf(peak) + slot / 2}
            y={y(peak.value) - 8}
            textAnchor="middle"
            className="chart-peak"
          >
            {rupeesShort(peak.value)}
          </text>
        )}
        {activeBar && (
          <ChartTip
            x={pad.left + slot * bars.indexOf(activeBar) + slot / 2}
            y={y(activeBar.value)}
            W={W}
            title={activeBar.label}
            value={rupees(activeBar.value)}
            detail={activeBar.detail}
          />
        )}
      </svg>
    </div>
  );
}

function ChartTip({ x, y, W, title, value, detail }: { x: number; y: number; W: number; title: string; value: string; detail?: string }) {
  const w = 170;
  const h = detail ? 66 : 48;
  const left = Math.min(Math.max(x - w / 2, 4), W - w - 4);
  const top = Math.max(y - h - 10, 2);
  return (
    <g className="chart-tip" pointerEvents="none">
      <rect x={left} y={top} width={w} height={h} rx={8} />
      <text x={left + 12} y={top + 20} className="chart-tip-title">{title}</text>
      <text x={left + 12} y={top + 40} className="chart-tip-value">{value}</text>
      {detail && <text x={left + 12} y={top + 58} className="chart-tip-title">{detail}</text>}
    </g>
  );
}

function roundedTopBar(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Rounds up to a tidy axis maximum (e.g. 1,234 rupees -> 1,500). */
function niceCeil(paise: number): number {
  if (paise <= 0) return 0;
  const r = paise / 100;
  const mag = Math.pow(10, Math.floor(Math.log10(r)));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * mag >= r) ?? 10;
  return step * mag * 100;
}
