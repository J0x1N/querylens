import { useState } from "react";
import { useElementSize } from "../hooks/useElementSize";
import type { HistogramBin } from "../types";
import { formatNumber } from "../utils/format";
import { axisTicks } from "../utils/scale";

const LEFT = 26;
const HEIGHT = 120;
const TOP = 6;

export function Histogram({ bins, label }: { bins: HistogramBin[]; label: string }) {
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  const [hovered, setHovered] = useState<number | null>(null);
  const highest = Math.max(...bins.map((bin) => bin.count));
  const ticks = axisTicks(highest, 3).filter(Number.isInteger);
  const max = Math.max(ticks[ticks.length - 1], highest);
  const slot = Math.max(0, width - LEFT) / bins.length;
  const barWidth = Math.max(1, Math.min(24, slot - 2));
  const y = (count: number) => TOP + HEIGHT * (1 - count / max);
  const center = (index: number) => LEFT + slot * (index + 0.5);

  return (
    <figure className="chart">
      <figcaption>Number of runs by execution time (ms)</figcaption>
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <svg width={width} height={HEIGHT + TOP + 20} role="img" aria-label={label} className="chart-series-1">
            {ticks.map((tick) => (
              <g key={tick}>
                <line className="chart-grid" x1={LEFT} x2={width} y1={y(tick)} y2={y(tick)} />
                <text className="chart-tick" x={LEFT - 7} y={y(tick) + 3.5} textAnchor="end">{tick}</text>
              </g>
            ))}
            {bins.map((bin, index) => {
              const height = (bin.count / max) * HEIGHT;
              const radius = Math.min(4, height, barWidth / 2);
              const left = center(index) - barWidth / 2;
              const base = TOP + HEIGHT;
              return (
                <g key={index} onPointerEnter={() => setHovered(index)} onPointerLeave={() => setHovered(null)}>
                  <rect x={LEFT + slot * index} y={TOP} width={slot} height={HEIGHT} fill="transparent" />
                  {bin.count > 0 && (
                    <path
                      className="chart-mark"
                      d={`M${left},${base} V${base - height + radius} Q${left},${base - height} ${left + radius},${base - height} H${left + barWidth - radius} Q${left + barWidth},${base - height} ${left + barWidth},${base - height + radius} V${base} Z`}
                    />
                  )}
                </g>
              );
            })}
            <text className="chart-tick" x={LEFT} y={HEIGHT + TOP + 15}>{formatNumber(bins[0].from_ms, 3)}</text>
            <text className="chart-tick" x={width} y={HEIGHT + TOP + 15} textAnchor="end">{formatNumber(bins[bins.length - 1].to_ms, 3)}</text>
          </svg>
        )}
        {hovered !== null && (
          <div className="chart-tooltip" style={{ left: Math.min(Math.max(center(hovered), 80), width - 80), top: Math.max(26, y(bins[hovered].count) - 4) }}>
            {formatNumber(bins[hovered].from_ms, 3)}–{formatNumber(bins[hovered].to_ms, 3)} ms: {bins[hovered].count} {bins[hovered].count === 1 ? "run" : "runs"}
          </div>
        )}
      </div>
    </figure>
  );
}
