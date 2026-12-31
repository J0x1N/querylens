import type { AnalyzeResult } from "../types";
import { EmptyState } from "./Feedback";
import { PlanFlow } from "./PlanFlow";

interface VisualFlowPanelProps {
  result: AnalyzeResult | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function VisualFlowPanel({ result, selectedId, onSelect }: VisualFlowPanelProps) {
  return (
    <section className="panel visual-flow-panel" aria-labelledby="flow-title">
      <div className="panel-heading">
        <div>
          <h2 id="flow-title">Visual Execution Flow</h2>
          <p>See the flow of data through the query plan.</p>
        </div>
      </div>
      {result ? (
        <PlanFlow
          key={JSON.stringify(result.root)}
          root={result.root}
          findings={result.findings}
          selectedId={selectedId}
          onSelect={onSelect}
          label="Execution flow"
        />
      ) : (
        <EmptyState icon="flow" title="No plan yet">Run an analysis to draw the plan PostgreSQL used.</EmptyState>
      )}
    </section>
  );
}
