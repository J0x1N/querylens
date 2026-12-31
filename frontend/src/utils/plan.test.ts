import { describe, expect, it } from "vitest";
import type { Finding, PlanNode } from "../types";
import { FLOW_NODE, ancestorIds, flattenPlan, formatRows, layoutPlan, nodeTitle, worstSeverity } from "./plan";

function node(id: string, children: PlanNode[] = [], extra: Partial<PlanNode> = {}): PlanNode {
  return { id, node_type: "Seq Scan", children, conditions: [], ...extra } as PlanNode;
}

const plan = node("0", [
  node("0.0", [node("0.0.0"), node("0.0.1"), node("0.0.2")]),
  node("0.1", [node("0.1.0")]),
]);

describe("layoutPlan", () => {
  const layout = layoutPlan(plan);

  it("never overlaps two nodes", () => {
    layout.nodes.forEach((a, index) => {
      layout.nodes.slice(index + 1).forEach((b) => {
        const apart = Math.abs(a.x - b.x) >= FLOW_NODE.width || Math.abs(a.y - b.y) >= FLOW_NODE.height;
        expect(apart, `${a.node.id} and ${b.node.id}`).toBe(true);
      });
    });
  });

  it("keeps every node inside the canvas", () => {
    layout.nodes.forEach(({ x, y }) => {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + FLOW_NODE.width).toBeLessThanOrEqual(layout.width);
      expect(y + FLOW_NODE.height).toBeLessThanOrEqual(layout.height);
    });
  });

  it("points every edge down, from input to consumer", () => {
    expect(layout.edges).toHaveLength(flattenPlan(plan).length - 1);
    layout.edges.forEach(({ from, to }) => expect(from.y).toBeLessThan(to.y));
  });
});

it("derives ancestors from a node id", () => {
  expect(ancestorIds("0.1.0")).toEqual(["0", "0.1"]);
  expect(ancestorIds("0")).toEqual([]);
});

it("names nodes like EXPLAIN does", () => {
  expect(nodeTitle(node("0", [], { node_type: "Aggregate", strategy: "Hashed" }))).toBe("HashAggregate");
  expect(nodeTitle(node("0", [], { parallel_aware: true }))).toBe("Parallel Seq Scan");
});

it("marks row totals over several loops as approximate", () => {
  expect(formatRows(node("0", [], { total_rows: 51, actual_loops: 3 }))).toBe("≈51");
  expect(formatRows(node("0", [], { total_rows: 50, actual_loops: 1 }))).toBe("50");
});

it("picks the worst severity of a node", () => {
  const findings = [
    { node_id: "0", severity: "info" },
    { node_id: "0", severity: "critical" },
    { node_id: "0.1", severity: "warning" },
  ] as Finding[];
  expect(worstSeverity(findings, "0")).toBe("critical");
  expect(worstSeverity(findings, "0.0")).toBeNull();
});
