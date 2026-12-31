import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalyzeResult, Finding, PlanNode } from "../types";
import { formatNumber } from "../utils/format";
import { ancestorIds, flattenPlan, formatRows, nodeKind, nodeTitle, worstSeverity } from "../utils/plan";
import { SeverityIcon } from "./FindingsList";
import { Icon } from "./Icon";
import { NodeDetails } from "./NodeDetails";

interface TreeNodeProps {
  node: PlanNode;
  findings: Finding[];
  collapsedIds: Set<string>;
  selectedId: string | null;
  onToggle: (id: string) => void;
  onSelect: (id: string | null) => void;
}

function PlanTreeNode({ node, findings, collapsedIds, selectedId, onToggle, onSelect }: TreeNodeProps) {
  const ref = useRef<HTMLElement>(null);
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsedIds.has(node.id);
  const isSelected = selectedId === node.id;
  const kind = nodeKind(node.node_type);
  const title = nodeTitle(node);
  const severity = worstSeverity(findings, node.id);
  const details = [
    node.relation_name && node.alias && node.alias !== node.relation_name
      ? `${node.relation_name} ${node.alias}`
      : node.relation_name,
    node.index_name,
    node.join_type && `${node.join_type} join`,
    node.subplan_name,
  ].filter(Boolean).join(" · ");

  useEffect(() => {
    if (!isSelected || !ref.current) return;
    // Scroll only the plan panel; scrollIntoView would also move the page.
    const panel = ref.current.closest<HTMLElement>(".plan-tree-wrap");
    if (!panel) return;
    const offset = ref.current.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    if (offset < 0 || offset > panel.clientHeight - 120) {
      panel.scrollTo({ top: panel.scrollTop + offset - 34 });
    }
  }, [isSelected]);

  return (
    <li className={`plan-tree-item plan-tree-item--${kind.className}`}>
      <article className={`plan-node${isSelected ? " plan-node--selected" : ""}`} ref={ref}>
        <div className="plan-node-summary">
          {hasChildren ? (
            <button
              className="node-disclosure"
              type="button"
              aria-label={`${isCollapsed ? "Expand" : "Collapse"} the inputs of ${title}`}
              aria-expanded={!isCollapsed}
              onClick={() => onToggle(node.id)}
            >
              <Icon name={isCollapsed ? "chevronRight" : "chevronDown"} size={15} />
            </button>
          ) : <span className="node-disclosure-spacer" />}
          <button
            className="node-select"
            type="button"
            aria-expanded={isSelected}
            onClick={() => onSelect(isSelected ? null : node.id)}
          >
            <span className="node-glyph"><Icon name={kind.icon} size={15} /></span>
            <span className="node-name-wrap">
              <strong className="node-name">{title}{severity && <SeverityIcon severity={severity} />}</strong>
              {details && <span className="node-detail">{details}</span>}
            </span>
          </button>
        </div>
        <div className="node-stats">
          <span><small>Actual time</small><b>{node.total_time_ms === null ? "—" : `${formatNumber(node.total_time_ms, 3)} ms`}</b></span>
          <span><small>Rows</small><b>{formatRows(node)}</b></span>
          <span><small>Cost (est.)</small><b>{formatNumber(node.total_cost, 2)}</b></span>
        </div>
        {isSelected && <NodeDetails node={node} findings={findings} />}
      </article>
      {hasChildren && !isCollapsed && (
        <ul className="plan-children">
          {node.children.map((child) => (
            <PlanTreeNode
              key={child.id}
              node={child}
              findings={findings}
              collapsedIds={collapsedIds}
              selectedId={selectedId}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

interface PlanTreeProps {
  result: AnalyzeResult;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function PlanTree({ result, selectedId, onSelect }: PlanTreeProps) {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const branchIds = useMemo(
    () => flattenPlan(result.root).filter((node) => node.children.length > 0).map((node) => node.id),
    [result],
  );
  const allCollapsed = branchIds.length > 0 && branchIds.every((id) => collapsedIds.has(id));

  // A node selected elsewhere must be visible, so its ancestors are expanded.
  useEffect(() => {
    if (!selectedId) return;
    setCollapsedIds((current) => {
      const next = new Set(current);
      ancestorIds(selectedId).forEach((id) => next.delete(id));
      return next.size === current.size ? current : next;
    });
  }, [selectedId]);

  function toggleNode(id: string) {
    setCollapsedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <div className="plan-tree-wrap">
      <div className="plan-tree-toolbar">
        <span><i /> Select a node to see its details</span>
        {branchIds.length > 0 && (
          <button
            type="button"
            className="tree-toggle"
            onClick={() => setCollapsedIds(allCollapsed ? new Set() : new Set(branchIds))}
          >
            <Icon name={allCollapsed ? "expand" : "collapse"} size={14} />
            {allCollapsed ? "Expand all" : "Collapse all"}
          </button>
        )}
      </div>
      <ul className="plan-tree-list">
        <PlanTreeNode
          node={result.root}
          findings={result.findings}
          collapsedIds={collapsedIds}
          selectedId={selectedId}
          onToggle={toggleNode}
          onSelect={onSelect}
        />
      </ul>
    </div>
  );
}
