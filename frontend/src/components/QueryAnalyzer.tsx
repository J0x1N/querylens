import { useCallback, useRef, useState, type FormEvent } from "react";
import { errorMessage, formatQuery, saveQuery } from "../api";
import { EXAMPLE_QUERIES } from "../examples";
import type { CompletedAnalysis } from "../types";
import { ErrorNotice } from "./Feedback";
import { Icon } from "./Icon";
import { MetricsPanel } from "./MetricsPanel";
import { SqlEditor } from "./SqlEditor";

interface QueryAnalyzerProps {
  query: string;
  onQueryChange: (query: string) => void;
  analysis: CompletedAnalysis | null;
  error: string | null;
  running: boolean;
  wrapLines: boolean;
  onAnalyze: () => void;
}

function SaveDialog({ query, onClose }: { query: string; onClose: (saved: boolean) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const open = useCallback((element: HTMLDialogElement | null) => {
    if (element && !element.open) element.showModal();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      await saveQuery({ name, description, query });
      onClose(true);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <dialog className="dialog" ref={open} onClose={() => onClose(false)} aria-labelledby="save-title">
      <form className="form" onSubmit={(event) => void handleSubmit(event)}>
        <h2 id="save-title">Save query</h2>
        <label className="field"><span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required autoFocus />
        </label>
        <label className="field"><span>Description (optional)</span>
          <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} />
        </label>
        {error && <ErrorNotice title="The query was not saved" message={error} />}
        <div className="button-row button-row--end">
          <button className="small-button" type="button" onClick={() => onClose(false)}>Cancel</button>
          <button className="small-button small-button--primary" type="submit" disabled={!name.trim()}>Save</button>
        </div>
      </form>
    </dialog>
  );
}

export function QueryAnalyzer({
  query, onQueryChange, analysis, error, running, wrapLines, onAnalyze,
}: QueryAnalyzerProps) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formatError, setFormatError] = useState<string | null>(null);
  const latestQuery = useRef(query);
  latestQuery.current = query;
  const canRun = !running && query.trim() !== "";
  const submit = useCallback(() => {
    if (canRun) onAnalyze();
  }, [canRun, onAnalyze]);

  function changeQuery(next: string) {
    setNotice(null);
    setFormatError(null);
    onQueryChange(next);
  }

  async function handleFormat() {
    try {
      const formatted = await formatQuery(query);
      // Keep whatever was typed while the request was in flight.
      if (latestQuery.current === query) changeQuery(formatted);
    } catch (caught) {
      setFormatError(errorMessage(caught));
    }
  }

  return (
    <section className="analyzer-panel" aria-labelledby="analyzer-title">
      <div className="analyzer-heading">
        <div>
          <h1 id="analyzer-title">Query Analyzer</h1>
          <p>Write a query, analyze its execution plan and understand how PostgreSQL runs it.</p>
        </div>
        <select
          className="example-select"
          aria-label="Load an example query"
          value=""
          disabled={running}
          onChange={(event) => changeQuery(EXAMPLE_QUERIES[Number(event.target.value)].query)}
        >
          <option value="" disabled>Example queries</option>
          {EXAMPLE_QUERIES.map((example, index) => <option key={example.name} value={index}>{example.name}</option>)}
        </select>
      </div>

      <div className="analyzer-body">
        <div className="editor-column">
          <SqlEditor value={query} onChange={changeQuery} onSubmit={submit} label="SQL query editor" height="328px" wrapLines={wrapLines} disabled={running} />
          <div className="editor-foot">
            <span className="execution-note"><span className="info-mark">i</span> EXPLAIN ANALYZE executes the query</span>
            <span role="status">{notice}</span>
            <span>{query.length.toLocaleString("en-US")} characters</span>
          </div>
          {formatError && <ErrorNotice title="The query could not be formatted" message={formatError} />}
          {error && !running && <ErrorNotice title="Analysis failed" message={error} />}
          {running && <div className="analyzer-running" aria-live="polite"><span className="spinner" /> PostgreSQL is analyzing the query…</div>}
        </div>
        <div className="analyzer-controls">
          <div className="editor-actions">
            <button className="run-button" type="button" onClick={submit} disabled={!canRun}>
              {running ? <span className="spinner" /> : <Icon name="play" size={15} />}
              <span>{running ? "Analyzing…" : "Run Analysis"}<small>Ctrl / ⌘ + Enter</small></span>
            </button>
            <button className="secondary-button" type="button" onClick={() => void handleFormat()} disabled={!canRun}><Icon name="format" size={14} /> Format</button>
            <button className="secondary-button" type="button" onClick={() => setSaving(true)} disabled={!canRun}><Icon name="bookmark" size={14} /> Save</button>
          </div>
          <MetricsPanel analysis={analysis} />
        </div>
      </div>
      {saving && (
        <SaveDialog
          query={query}
          onClose={(saved) => {
            setSaving(false);
            if (saved) setNotice("Saved to Saved Queries");
          }}
        />
      )}
    </section>
  );
}
