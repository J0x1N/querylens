import type { IconName } from "../components/Icon";
import type { Finding, PlanNode, Severity } from "../types";
import { formatNumber } from "./format";

export function nodeKind(nodeType: string): { className: string; icon: IconName } {
  const name = nodeType.toLowerCase();
  if (name.includes("scan")) return { className: "scan", icon: "scan" };
  if (name.includes("join") || name === "nested loop") return { className: "join", icon: "join" };
  if (name.includes("agg") || name === "group") return { className: "aggregate", icon: "aggregate" };
  if (name.includes("sort")) return { className: "sort", icon: "sort" };
  if (name.includes("limit")) return { className: "limit", icon: "limit" };
  return { className: "other", icon: "other" };
}

/** The operation name as EXPLAIN prints it in text format. */
export function nodeTitle(node: PlanNode): string {
  if (node.node_type !== "Aggregate") return `${node.parallel_aware ? "Parallel " : ""}${node.node_type}`;
  if (node.strategy === "Hashed") return "HashAggregate";
  if (node.strategy === "Sorted") return "GroupAggregate";
  if (node.strategy === "Mixed") return "MixedAggregate";
  return "Aggregate";
}

/** PostgreSQL rounds the rows per loop, so totals over several loops are approximate. */
export function formatRows(node: PlanNode): string {
  return `${(node.actual_loops ?? 1) > 1 ? "≈" : ""}${formatNumber(node.total_rows)}`;
}

export function flattenPlan(root: PlanNode): PlanNode[] {
  return [root, ...root.children.flatMap(flattenPlan)];
}

/** Ids encode the path from the root: "0.1.0" descends from "0.1" and "0". */
export function ancestorIds(id: string): string[] {
  const parts = id.split(".");
  return parts.slice(1).map((_, index) => parts.slice(0, index + 1).join("."));
}

const SEVERITY_RANK: Record<Severity, number> = { info: 0, warning: 1, critical: 2 };

export function worstSeverity(findings: Finding[], nodeId: string): Severity | null {
  return findings
    .filter((finding) => finding.node_id === nodeId)
    .reduce<Severity | null>(
      (worst, { severity }) =>
        worst === null || SEVERITY_RANK[severity] > SEVERITY_RANK[worst] ? severity : worst,
      null,
    );
}

export const FLOW_NODE = { width: 192, height: 66, gapX: 20, gapY: 38 };

export interface PlacedNode {
  node: PlanNode;
  x: number;
  y: number;
}

export interface PlanLayout {
  nodes: PlacedNode[];
  edges: Array<{ from: PlacedNode; to: PlacedNode }>;
  width: number;
  height: number;
}

/**
 * Places leaves on top and the root at the bottom, following the direction in
 * which rows flow. Every subtree gets its own horizontal band, so nodes never
 * overlap.
 */
export function layoutPlan(root: PlanNode): PlanLayout {
  const { width, height, gapX, gapY } = FLOW_NODE;
  const nodes: PlacedNode[] = [];
  const edges: PlanLayout["edges"] = [];
  let maxDepth = 0;

  function bandWidth(node: PlanNode): number {
    const children = node.children.reduce(
      (sum, child, index) => sum + bandWidth(child) + (index > 0 ? gapX : 0),
      0,
    );
    return Math.max(width, children);
  }

  function place(node: PlanNode, left: number, depth: number): PlacedNode {
    maxDepth = Math.max(maxDepth, depth);
    const band = bandWidth(node);
    const childrenWidth = node.children.reduce(
      (sum, child, index) => sum + bandWidth(child) + (index > 0 ? gapX : 0),
      0,
    );
    let childLeft = left + (band - childrenWidth) / 2;
    const children = node.children.map((child) => {
      const placedChild = place(child, childLeft, depth + 1);
      childLeft += bandWidth(child) + gapX;
      return placedChild;
    });
    const center = children.length
      ? (children[0].x + children[children.length - 1].x) / 2
      : left + (band - width) / 2;
    const placed: PlacedNode = { node, x: center, y: depth };
    nodes.push(placed);
    children.forEach((child) => edges.push({ from: child, to: placed }));
    return placed;
  }

  place(root, 0, 0);
  nodes.forEach((item) => {
    item.y = (maxDepth - item.y) * (height + gapY);
  });
  return {
    nodes,
    edges,
    width: Math.max(...nodes.map((item) => item.x)) + width,
    height: (maxDepth + 1) * height + maxDepth * gapY,
  };
}
