import { useState } from "react";
import { DatabaseSchemaPanel } from "../components/DatabaseSchemaPanel";
import { ExecutionPlan, type ResultTab } from "../components/ExecutionPlan";
import { QueryAnalyzer } from "../components/QueryAnalyzer";
import { VisualFlowPanel } from "../components/VisualFlowPanel";
import type { CompletedAnalysis, DatabaseSchema, IndexSuggestion } from "../types";

interface AnalyzerViewProps {
  query: string;
  onQueryChange: (query: string) => void;
  analysis: CompletedAnalysis | null;
  error: string | null;
  running: boolean;
  onAnalyze: () => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  schema: DatabaseSchema | null;
  schemaError: string | null;
  wrapLines: boolean;
  onTestIndex: (query: string, suggestion: IndexSuggestion) => void;
}

export function AnalyzerView({
  query, onQueryChange, analysis, error, running, onAnalyze, selectedId, onSelect,
  schema, schemaError, wrapLines, onTestIndex,
}: AnalyzerViewProps) {
  const [activeTab, setActiveTab] = useState<ResultTab>("plan");

  function selectFromFlow(id: string) {
    onSelect(id);
    // Show the details next to the diagram unless the tab already displays them.
    if (activeTab !== "flow") setActiveTab("plan");
  }

  return (
    <div className="dashboard-grid">
      <QueryAnalyzer
        query={query}
        onQueryChange={onQueryChange}
        analysis={analysis}
        error={error}
        running={running}
        wrapLines={wrapLines}
        onAnalyze={onAnalyze}
      />
      <DatabaseSchemaPanel schema={schema} error={schemaError} />
      <ExecutionPlan
        analysis={analysis}
        error={error}
        running={running}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        selectedId={selectedId}
        onSelect={onSelect}
        onTestIndex={(suggestion) => analysis && onTestIndex(analysis.query, suggestion)}
      />
      <VisualFlowPanel result={analysis?.result ?? null} selectedId={selectedId} onSelect={selectFromFlow} />
    </div>
  );
}
