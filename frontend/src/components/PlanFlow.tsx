import { useMemo, useState } from "react";
import { useElementSize } from "../hooks/useElementSize";
import type { Finding, PlanNode } from "../types";
import { formatPercent } from "../utils/format";
import { FLOW_NODE, formatRows, layoutPlan, nodeKind, nodeTitle, worstSeverity } from "../utils/plan";
import { SeverityIcon } from "./FindingsList";
import { Icon } from "./Icon";

const MIN_SCALE = 0.4;
const MAX_SCALE = 1.6;
const PADDING = 12;

interface PlanFlowProps {
  root: PlanNode;
  findings: Finding[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  label: string;
}

function edgeWidth(rows: number | null): number {
  return rows ? Math.min(6, 1.2 + Math.log10(rows) * 0.8) : 1.2;
}

/** Diagram of the received plan. Rows flow from the scans on top to the result. */
export function PlanFlow({ root, findings, selectedId = null, onSelect, label }: PlanFlowProps) {
  const [viewportRef, viewport] = useElementSize<HTMLDivElement>();
  const [zoom, setZoom] = useState<number | null>(null);
  const layout = useMemo(() => layoutPlan(root), [root]);
  const { width, height } = FLOW_NODE;

  const fit = viewport.width
    ? Math.min(
      1,
      Math.max(
        MIN_SCALE,
        Math.min(
          (viewport.width - PADDING * 2) / layout.width,
          (viewport.height - PADDING * 2) / layout.height,
        ),
      ),
    )
    : 1;
  const scale = zoom ?? fit;
  const canvasWidth = layout.width * scale;
  const canvasHeight = layout.height * scale;

  function changeZoom(factor: number) {
    setZoom(Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * factor)));
  }

  return (
    <div className="flow">
      <div className="flow-viewport" ref={viewportRef} role="group" aria-label={label}>
        <div
          className="flow-canvas"
          style={{ width: canvasWidth, height: canvasHeight, margin: `${PADDING}px auto` }}
        >
          <div style={{ width: layout.width, height: layout.height, transform: `scale(${scale})`, transformOrigin: "0 0", position: "relative" }}>
            <svg className="flow-edges" width={layout.width} height={layout.height} aria-hidden="true">
              {layout.edges.map(({ from, to }) => {
                const x1 = from.x + width / 2;
                const y1 = from.y + height;
                const x2 = to.x + width / 2;
                const y2 = to.y - 7;
                const middle = (y1 + y2) / 2;
                return (
                  <g key={from.node.id}>
                    <path
                      d={`M${x1},${y1} C${x1},${middle} ${x2},${middle} ${x2},${y2}`}
                      strokeWidth={edgeWidth(from.node.total_rows)}
                    />
                    <polygon points={`${x2 - 5},${y2} ${x2 + 5},${y2} ${x2},${y2 + 7}`} />
                  </g>
                );
              })}
            </svg>
            {layout.nodes.map(({ node, x, y }) => {
              const kind = nodeKind(node.node_type);
              const severity = worstSeverity(findings, node.id);
              const share = node.self_time_share ?? 0;
              return (
                <button
                  key={node.id}
                  type="button"
                  className={`flow-node plan-tree-item--${kind.className}${node.id === selectedId ? " flow-node--selected" : ""}`}
                  style={{ left: x, top: y, width, height }}
                  aria-pressed={onSelect ? node.id === selectedId : undefined}
                  disabled={!onSelect}
                  onClick={() => onSelect?.(node.id)}
                >
                  <span className="node-glyph"><Icon name={kind.icon} size={15} /></span>
                  <span className="flow-node-text">
                    <strong>{nodeTitle(node)}{severity && <SeverityIcon severity={severity} />}</strong>
                    {(node.relation_name ?? node.index_name) && <span>{node.relation_name ?? node.index_name}</span>}
                    <span>{node.actual_loops === 0 ? "Never executed" : `${formatRows(node)} ${node.total_rows === 1 ? "row" : "rows"} · ${formatPercent(node.self_time_share)}`}</span>
                  </span>
                  <span className="flow-node-share" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flow-toolbar">
        <span>Percentages and bars show each node's share of the time.</span>
        <div className="button-row">
          <button className="icon-button" type="button" aria-label="Zoom out" onClick={() => changeZoom(0.8)}><Icon name="zoomOut" size={13} /></button>
          <button className="icon-button" type="button" aria-label="Zoom in" onClick={() => changeZoom(1.25)}><Icon name="zoomIn" size={13} /></button>
          <button className="icon-button" type="button" aria-label="Fit to panel" onClick={() => setZoom(null)}><Icon name="fit" size={13} /></button>
        </div>
      </div>
    </div>
  );
}
