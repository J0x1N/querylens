import { useState, type ChangeEvent, type Dispatch, type SetStateAction } from "react";
import { errorMessage, fetchScenario, importScenario } from "../api";
import { ErrorNotice } from "../components/Feedback";
import { Icon } from "../components/Icon";
import type { Preferences } from "../hooks/usePreferences";
import type { ApiHealth } from "../types";

interface SettingsViewProps {
  preferences: Preferences;
  onPreferencesChange: Dispatch<SetStateAction<Preferences>>;
  health: ApiHealth | null;
}

export function SettingsView({ preferences, onPreferencesChange, health }: SettingsViewProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);

  async function handleExport() {
    setMessage(null);
    setError(null);
    try {
      const content = JSON.stringify(await fetchScenario(), null, 2);
      const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `querylens-scenario-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError({ title: "The export failed", message: errorMessage(caught) });
    }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setMessage(null);
    setError(null);
    try {
      let scenario: unknown;
      try {
        scenario = JSON.parse(await file.text());
      } catch {
        throw new Error("The file is not valid JSON.");
      }
      const { imported, skipped } = await importScenario(scenario);
      setMessage(`Imported ${imported} ${imported === 1 ? "item" : "items"}.${skipped ? ` Skipped ${skipped} already present.` : ""}`);
    } catch (caught) {
      setError({ title: "Nothing was imported", message: errorMessage(caught) });
    } finally {
      input.value = "";
    }
  }

  return (
    <div className="page">
      <header className="page-heading"><h1>Settings</h1><p>Editor preferences and your QueryLens data.</p></header>
      <section className="panel card form" aria-labelledby="editor-settings">
        <h2 id="editor-settings">Editor</h2>
        <label className="field field--inline"><span>Font size</span>
          <input
            type="range" min={11} max={18} step={0.5} value={preferences.editorFontSize}
            onChange={(event) => { const editorFontSize = event.target.valueAsNumber; onPreferencesChange((current) => ({ ...current, editorFontSize })); }}
          />
          <output>{preferences.editorFontSize} px</output>
        </label>
        <label className="field field--inline">
          <input type="checkbox" checked={preferences.wrapLines} onChange={(event) => { const wrapLines = event.target.checked; onPreferencesChange((current) => ({ ...current, wrapLines })); }} />
          <span>Wrap long lines</span>
        </label>
        <p className="table-note">Preferences are kept in this browser.</p>
      </section>
      <section className="panel card" aria-labelledby="data-settings">
        <h2 id="data-settings">Scenarios</h2>
        <p className="card-text">
          A scenario file contains your saved queries, experiments and benchmarks, with their configuration and measured results. Import it in another QueryLens to run them again there.
        </p>
        <div className="button-row">
          <button className="small-button small-button--primary" type="button" onClick={() => void handleExport()}><Icon name="download" size={13} /> Export scenario</button>
          <label className="small-button file-button"><Icon name="upload" size={13} /> Import scenario
            <input className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void handleImport(event)} />
          </label>
        </div>
        <p className="table-note" role="status">{message}</p>
        {error && <ErrorNotice title={error.title} message={error.message} />}
      </section>
      <section className="panel card" aria-labelledby="connection-settings">
        <h2 id="connection-settings">Connection</h2>
        <dl className="stat-row">
          <div><dt>Database</dt><dd>{health?.database_name ?? "Unavailable"}</dd></div>
          <div><dt>PostgreSQL</dt><dd>{health?.postgres_version ?? "Unavailable"}</dd></div>
        </dl>
        <p className="table-note">The connection is configured with environment variables on the server.</p>
      </section>
    </div>
  );
}
