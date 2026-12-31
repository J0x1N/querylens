import { useState } from "react";
import { useElementSize } from "../hooks/useElementSize";
import { formatNumber } from "../utils/format";
import { axisTicks } from "../utils/scale";

interface Series {
  label: string;
  values: number[];
  median: number;
  className: string;
}

const LABEL_WIDTH = 58;
const ROW_HEIGHT = 38;
const RIGHT_SPACE = 16;

/** Every measured run as a dot on one shared time axis; the bar marks the median. */
export function RunStrip({ series }: { series: Series[] }) {
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  const [hovered, setHovered] = useState<{ x: number; y: number; text: string } | null>(null);
  const ticks = axisTicks(Math.max(...series.flatMap((item) => item.values)));
  const max = ticks[ticks.length - 1];
  const plotWidth = Math.max(0, width - LABEL_WIDTH - RIGHT_SPACE);
  const x = (value: number) => LABEL_WIDTH + (value / max) * plotWidth;
  const plotHeight = series.length * ROW_HEIGHT;

  return (
    <figure className="chart">
      <figcaption>Execution time of every run (ms). The vertical bar is the median.</figcaption>
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <svg width={width} height={plotHeight + 22} role="img" aria-label={series.map((item) => `${item.label}: median ${formatNumber(item.median, 3)} ms`).join(". ")}>
            {ticks.map((tick) => (
              <g key={tick}>
                <line className="chart-grid" x1={x(tick)} x2={x(tick)} y1={0} y2={plotHeight} />
                <text className="chart-tick" x={x(tick)} y={plotHeight + 15} textAnchor="middle">{formatNumber(tick, 3)}</text>
              </g>
            ))}
            {series.map((item, row) => {
              const y = row * ROW_HEIGHT + ROW_HEIGHT / 2;
              return (
                <g key={item.label} className={item.className}>
                  <text className="chart-label" x={0} y={y + 4}>{item.label}</text>
                  <rect className="chart-mark" x={x(item.median) - 1.5} y={y - 12} width={3} height={24} rx={1.5} />
                  {item.values.map((value, index) => (
                    <g
                      key={index}
                      onPointerEnter={() => setHovered({ x: x(value), y: y - 10, text: `${item.label}, run ${index + 1}: ${formatNumber(value, 3)} ms` })}
                      onPointerLeave={() => setHovered(null)}
                    >
                      <circle cx={x(value)} cy={y} r={11} fill="transparent" />
                      <circle className="chart-dot" cx={x(value)} cy={y} r={4.5} />
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>
        )}
        {hovered && <div className="chart-tooltip" style={{ left: Math.min(Math.max(hovered.x, 80), width - 80), top: hovered.y }}>{hovered.text}</div>}
      </div>
      <details className="chart-data">
        <summary>Show values</summary>
        <table className="data-table">
          <thead><tr><th scope="col">Run</th>{series.map((item) => <th key={item.label} scope="col" className="numeric">{item.label} (ms)</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: Math.max(...series.map((item) => item.values.length)) }, (_, index) => (
              <tr key={index}><td>{index + 1}</td>{series.map((item) => <td key={item.label} className="numeric">{formatNumber(item.values[index] ?? null, 3)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
