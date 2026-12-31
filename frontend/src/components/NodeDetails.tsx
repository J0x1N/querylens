import type { Finding, PlanNode } from "../types";
import { formatNumber, formatPercent } from "../utils/format";
import { formatRows } from "../utils/plan";
import { SeverityIcon } from "./FindingsList";

function blocks(value: number): string {
  return `${formatNumber(value)} (${formatNumber((value * 8) / 1024, 1)} MB)`;
}

function measurements(node: PlanNode): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ["Time in this node", node.self_time_ms === null ? null : `${formatNumber(node.self_time_ms, 3)} ms (${formatPercent(node.self_time_share)})`],
    ["Time including inputs", node.total_time_ms === null ? null : `${formatNumber(node.total_time_ms, 3)} ms`],
    ["Rows returned", node.total_rows === null ? null : formatRows(node)],
    ["Rows per loop (est. / actual)", node.actual_rows === null ? null : `${formatNumber(node.estimated_rows)} / ${formatNumber(node.actual_rows)}`],
    ["Loops", node.actual_loops === null ? null : node.actual_loops === 0 ? "Never executed" : formatNumber(node.actual_loops)],
    ["Cost (startup / total)", node.total_cost === null ? null : `${formatNumber(node.startup_cost, 2)} / ${formatNumber(node.total_cost, 2)}`],
    ["Rows removed by filter", node.rows_removed_by_filter === null ? null : formatNumber(node.rows_removed_by_filter)],
    ["Rows removed by join filter", node.rows_removed_by_join_filter === null ? null : formatNumber(node.rows_removed_by_join_filter)],
    ["Rows removed by recheck", node.rows_removed_by_index_recheck === null ? null : formatNumber(node.rows_removed_by_index_recheck)],
    ["Heap fetches", node.heap_fetches === null ? null : formatNumber(node.heap_fetches)],
    ["Pages found in cache", node.shared_hit_blocks === null ? null : blocks(node.shared_hit_blocks)],
    ["Pages read from outside cache", node.shared_read_blocks === null ? null : blocks(node.shared_read_blocks)],
    ["Temporary pages read / written", node.temp_read_blocks || node.temp_written_blocks ? `${formatNumber(node.temp_read_blocks)} / ${formatNumber(node.temp_written_blocks)}` : null],
    ["Sort", node.sort_method === null ? null : `${node.sort_method}, ${formatNumber(node.sort_space_kb)} kB (${node.sort_space_type?.toLowerCase()})`],
    ["Hash batches", node.hash_batches === null ? null : formatNumber(node.hash_batches)],
    ["Peak memory", node.peak_memory_kb === null ? null : `${formatNumber(node.peak_memory_kb)} kB`],
    ["Workers (planned / launched)", node.workers_planned === null ? null : `${node.workers_planned} / ${node.workers_launched ?? "—"}`],
  ];
  return rows.filter((row): row is [string, string] => row[1] !== null);
}

export function NodeDetails({ node, findings }: { node: PlanNode; findings: Finding[] }) {
  return (
    <div className="node-panel">
      {node.explanation && <p className="node-explanation">{node.explanation}</p>}
      {findings.filter((finding) => finding.node_id === node.id).map((finding) => (
        <p className="node-finding" key={finding.rule}>
          <SeverityIcon severity={finding.severity} /> {finding.title}
        </p>
      ))}
      <dl className="node-measurements">
        {measurements(node).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {node.conditions.length > 0 && (
        <dl className="node-conditions">
          {node.conditions.map((condition) => (
            <div key={condition.label}><dt>{condition.label}</dt><dd><code>{condition.value}</code></dd></div>
          ))}
        </dl>
      )}
      {node.shared_hit_blocks !== null && node.children.length > 0 && (
        <p className="node-footnote">Page counts include the nodes below this one.</p>
      )}
    </div>
  );
}
