import type { CompletedAnalysis, IndexSuggestion } from "../types";
import { flattenPlan } from "../utils/plan";
import { EmptyState } from "./Feedback";
import { FindingsList } from "./FindingsList";
import { Icon } from "./Icon";
import { NodeDetails } from "./NodeDetails";
import { PlanFlow } from "./PlanFlow";
import { PlanTree } from "./PlanTree";
import { ResultsTable } from "./ResultsTable";
import { Tabs } from "./Tabs";

export type ResultTab = "plan" | "flow" | "findings" | "rows" | "raw";

const HEADINGS: Record<ResultTab, [string, string]> = {
  plan: ["Execution Plan", "Hierarchical view of how PostgreSQL executes your query."],
  flow: ["Visual Flow", "Rows flow from the scans on top to the final result."],
  findings: ["Findings", "Rules evaluated on the measured plan, with the evidence behind each one."],
  rows: ["Results", "Rows returned by the query."],
  raw: ["Raw JSON", "The unmodified output of EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)."],
};

interface ExecutionPlanProps {
  analysis: CompletedAnalysis | null;
  error: string | null;
  running: boolean;
  activeTab: ResultTab;
  onTabChange: (tab: ResultTab) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTestIndex: (suggestion: IndexSuggestion) => void;
}

export function ExecutionPlan({
  analysis, error, running, activeTab, onTabChange, selectedId, onSelect, onTestIndex,
}: ExecutionPlanProps) {
  const [title, description] = HEADINGS[activeTab];
  const result = analysis?.result ?? null;
  const planKey = result ? JSON.stringify(result.root) : "";
  const selectedNode = result && flattenPlan(result.root).find((node) => node.id === selectedId);

  return (
    <section className="results-panel" aria-label="Analysis results">
      <Tabs
        label="Analysis results"
        active={activeTab}
        onChange={onTabChange}
        className="result-tabs"
        tabClassName="result-tab"
        panelClassName="panel plan-content-panel"
        items={[
          { id: "plan", label: <><Icon name="execution" size={15} /> Execution Plan</> },
          { id: "flow", label: <><Icon name="flow" size={15} /> Visual Flow</> },
          { id: "findings", label: <><Icon name="findings" size={15} /> Findings{result && ` (${result.findings.length})`}</> },
          { id: "rows", label: <><Icon name="results" size={15} /> Results</> },
          { id: "raw", label: <><Icon name="raw" size={15} /> Raw JSON</> },
        ]}
      >
        <div className="results-heading">
          <div><h2>{title}</h2><p>{description}</p></div>
          {result && !running && <span className="result-badge"><span /> COMPLETE</span>}
          {running && <span className="running-badge"><span className="spinner" /> RUNNING</span>}
        </div>
        <div className="results-content">
          {running && <div className="result-state"><span className="large-spinner" /><strong>Analyzing query</strong><span>Waiting for the PostgreSQL execution plan…</span></div>}
          {!running && error && <div className="plan-empty-state plan-error-state"><span className="error-icon">!</span><strong>Analysis failed</strong><p>{error}</p></div>}
          {!running && !error && !analysis && <EmptyState icon="execution" title="Ready to analyze">Run your read-only query to view the real plan from PostgreSQL.</EmptyState>}
          {!running && !error && analysis && result && (
            <>
              {activeTab === "plan" && (
                <>
                  <PlanTree key={planKey} result={result} selectedId={selectedId} onSelect={onSelect} />
                  <p className="cost-note"><Icon name="info" size={13} /> Costs are planner estimates in arbitrary units, not elapsed time.</p>
                </>
              )}
              {activeTab === "flow" && (
                <div className="flow-with-details">
                  <PlanFlow key={planKey} root={result.root} findings={result.findings} selectedId={selectedId} onSelect={onSelect} label="Execution flow, large view" />
                  {selectedNode
                    ? <NodeDetails node={selectedNode} findings={result.findings} />
                    : <p className="node-panel node-panel--empty">Select a node to see its details.</p>}
                </div>
              )}
              {activeTab === "findings" && (
                <div className="scroll-area">
                  <FindingsList
                    findings={result.findings}
                    onTestIndex={onTestIndex}
                    onShowNode={(id) => { onSelect(id); onTabChange("plan"); }}
                  />
                </div>
              )}
              {activeTab === "rows" && <ResultsTable key={planKey} query={analysis.query} />}
              {activeTab === "raw" && <pre className="raw-json-view" tabIndex={0} aria-label="Raw PostgreSQL plan JSON">{JSON.stringify(result.raw_plan, null, 2)}</pre>}
            </>
          )}
        </div>
      </Tabs>
    </section>
  );
}
