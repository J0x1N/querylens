import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { analyzeQuery, errorMessage, fetchHealth, fetchLab, fetchSchema } from "./api";
import { Sidebar } from "./components/Sidebar";
import { TopBar, type ConnectionState } from "./components/TopBar";
import { EXAMPLE_QUERIES } from "./examples";
import { useHashRoute } from "./hooks/useHashRoute";
import { usePreferences } from "./hooks/usePreferences";
import { useRemote } from "./hooks/useRemote";
import type { ApiHealth, CompletedAnalysis, IndexSuggestion } from "./types";
import { AnalyzerView } from "./views/AnalyzerView";
import { BenchmarksView } from "./views/BenchmarksView";
import { ExperimentsView, type ExperimentDraft } from "./views/ExperimentsView";
import { SavedQueriesView } from "./views/SavedQueriesView";
import { SchemaView } from "./views/SchemaView";
import { SettingsView } from "./views/SettingsView";

function App() {
  const [route, navigate] = useHashRoute();
  const [preferences, setPreferences] = usePreferences();
  const [query, setQuery] = useState(EXAMPLE_QUERIES[0].query);
  const [analysis, setAnalysis] = useState<CompletedAnalysis | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [draft, setDraft] = useState<ExperimentDraft | null>(null);
  const [health, setHealth] = useState<ApiHealth | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>("checking");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { data: schema, error: schemaError, reload: reloadSchema } = useRemote(fetchSchema);
  const { data: lab, error: labError, reload: reloadLab } = useRemote(fetchLab);

  const checkHealth = useCallback(async () => {
    try {
      const response = await fetchHealth();
      setHealth(response);
      setConnectionState(response.database === "connected" ? "connected" : "disconnected");
    } catch {
      setHealth(null);
      setConnectionState("disconnected");
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const timer = window.setInterval(() => void checkHealth(), 20_000);
    return () => window.clearInterval(timer);
  }, [checkHealth]);

  // Recover the metadata when the database comes back after a failure.
  useEffect(() => {
    if (connectionState !== "connected") return;
    if (schemaError) void reloadSchema();
    if (labError) void reloadLab();
    // Only a connection change should trigger another attempt.
  }, [connectionState]);

  const handleAnalyze = useCallback(async () => {
    setRunning(true);
    setError(null);
    setAnalysis(null);
    setSelectedId(null);
    try {
      setAnalysis({ query, result: await analyzeQuery(query) });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRunning(false);
    }
  }, [query]);

  function openInAnalyzer(nextQuery: string) {
    setQuery(nextQuery);
    setAnalysis(null);
    setSelectedId(null);
    setError(null);
    navigate("analyzer");
  }

  function testIndex(testedQuery: string, suggestion: IndexSuggestion) {
    setDraft({ query: testedQuery, ...suggestion });
    navigate("experiments");
  }

  return (
    <div
      className="app-shell min-h-screen w-full"
      style={{ "--editor-font-size": `${preferences.editorFontSize}px` } as CSSProperties}
    >
      <TopBar
        connectionState={connectionState}
        health={health}
        onOpenSidebar={() => setMobileSidebarOpen(true)}
      />
      <div className="workspace-frame">
        <Sidebar
          route={route}
          onNavigate={(next) => {
            // Opening the page from the menu starts from the current query.
            if (next === "experiments") setDraft(null);
            setMobileSidebarOpen(false);
            navigate(next);
          }}
          connectionState={connectionState}
          health={health}
          schema={schema}
          mobileOpen={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
        />
        <main className="dashboard" id="workspace">
          {route === "analyzer" && (
            <AnalyzerView
              query={query}
              onQueryChange={setQuery}
              analysis={analysis}
              error={error}
              running={running}
              onAnalyze={handleAnalyze}
              selectedId={selectedId}
              onSelect={setSelectedId}
              schema={schema}
              schemaError={schemaError}
              wrapLines={preferences.wrapLines}
              onTestIndex={testIndex}
            />
          )}
          {route === "saved" && <SavedQueriesView onOpen={openInAnalyzer} />}
          {route === "experiments" && (
            <ExperimentsView
              lab={lab}
              labError={labError}
              draft={draft ?? { query, table: "sales", columns: [] }}
              wrapLines={preferences.wrapLines}
              onOpenQuery={openInAnalyzer}
            />
          )}
          {route === "benchmarks" && <BenchmarksView lab={lab} labError={labError} initialQuery={query} wrapLines={preferences.wrapLines} />}
          {route === "schema" && <SchemaView schema={schema} error={schemaError} onOpenQuery={openInAnalyzer} />}
          {route === "settings" && <SettingsView preferences={preferences} onPreferencesChange={setPreferences} health={health} />}
          <footer className="dashboard-footer">
            <span>QUERYLENS <i /> POSTGRESQL QUERY ANALYSIS</span>
            <span>Read-only queries <i /> 10 second execution limit</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default App;
