import { useEffect, useRef, useState, type FormEvent } from "react";
import { deleteExperiment, errorMessage, fetchExperiment, listExperiments, runExperiment } from "../api";
import { DeleteButton, EmptyState, ErrorNotice } from "../components/Feedback";
import { FindingsList } from "../components/FindingsList";
import { Icon } from "../components/Icon";
import { PlanFlow } from "../components/PlanFlow";
import { RunStrip } from "../components/RunStrip";
import { SqlEditor } from "../components/SqlEditor";
import { useRemote } from "../hooks/useRemote";
import type { Experiment, ExperimentRequest, IndexMethod, LabInfo, Verdict, Volume } from "../types";
import { formatBytes, formatChange, formatDate, formatNumber } from "../utils/format";
import { flattenPlan } from "../utils/plan";

const VERDICTS: Record<Verdict, { label: string; description: string }> = {
  faster: { label: "Faster", description: "Every run with the index was faster than every run without it." },
  slower: { label: "Slower", description: "Every run with the index was slower than every run without it." },
  inconclusive: { label: "Inconclusive", description: "The index was used, but the measured times overlap. The difference may be noise." },
  not_used: { label: "Index not used", description: "The planner ignored the index, so any difference in time is noise." },
};

function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return <span className={`verdict verdict--${verdict}`}>{VERDICTS[verdict].label}</span>;
}

function changeText(verdict: Verdict, before: number, after: number): string {
  return verdict === "faster" || verdict === "slower" ? formatChange(before, after) : "—";
}

interface ColumnPickerProps {
  legend: string;
  columns: string[];
  selected: string[];
  unavailable: string[];
  onChange: (columns: string[]) => void;
}

function ColumnPicker({ legend, columns, selected, unavailable, onChange }: ColumnPickerProps) {
  return (
    <fieldset className="field column-picker">
      <legend>{legend}</legend>
      {columns.map((column) => {
        const position = selected.indexOf(column);
        return (
          <button
            key={column}
            type="button"
            className="chip"
            aria-pressed={position >= 0}
            disabled={unavailable.includes(column) || (position < 0 && selected.length >= 5)}
            onClick={() => onChange(position >= 0 ? selected.filter((item) => item !== column) : [...selected, column])}
          >
            {position >= 0 && <b>{position + 1}</b>}{column}
          </button>
        );
      })}
    </fieldset>
  );
}

function PlanSide({ title, measurement }: { title: string; measurement: Experiment["before"] }) {
  const { root, findings } = measurement.analysis;
  const pages = (root.shared_hit_blocks ?? 0) + (root.shared_read_blocks ?? 0);
  return (
    <section className="comparison-side" aria-label={title}>
      <h3>{title}</h3>
      <dl className="stat-row">
        <div><dt>Median time</dt><dd>{formatNumber(measurement.median_ms, 3)} ms</dd></div>
        <div><dt>Estimated cost</dt><dd>{formatNumber(root.total_cost, 2)}</dd></div>
        <div><dt>Pages accessed</dt><dd>{formatNumber(pages)}</dd></div>
        <div><dt>Operations</dt><dd>{flattenPlan(root).length}</dd></div>
      </dl>
      <div className="comparison-flow"><PlanFlow root={root} findings={findings} label={`${title}: execution flow`} /></div>
      <details className="comparison-findings">
        <summary>Findings ({findings.length})</summary>
        <FindingsList findings={findings} />
      </details>
    </section>
  );
}

function ExperimentDetail({ experiment, busy, onRerun, onOpen }: {
  experiment: Experiment;
  busy: boolean;
  onRerun: () => void;
  onOpen: () => void;
}) {
  const { request, verdict, before, after } = experiment;
  return (
    <section className="panel card" aria-labelledby="experiment-title">
      <div className="card-heading">
        <div>
          <h2 id="experiment-title">{request.name}</h2>
          <p>{formatDate(experiment.created_at)} · {request.volume} volume · {before.execution_times_ms.length} runs without and {after.execution_times_ms.length} with the index</p>
        </div>
        <div className="button-row">
          <button className="small-button" type="button" onClick={onOpen}><Icon name="query" size={13} /> Open in analyzer</button>
          <button className="small-button" type="button" onClick={onRerun} disabled={busy}><Icon name="rerun" size={13} /> Run again</button>
        </div>
      </div>
      <div className="verdict-banner">
        <VerdictBadge verdict={verdict} />
        <strong>{changeText(verdict, experiment.before_median_ms, experiment.after_median_ms)}</strong>
        <p>{VERDICTS[verdict].description}</p>
      </div>
      <pre className="sql-block" tabIndex={0}>{experiment.ddl};</pre>
      <p className="table-note">
        The index took {formatNumber(experiment.build_time_ms, 1)} ms to build and used {formatBytes(experiment.index_size_bytes)}. It was removed when the experiment ended.
      </p>
      <RunStrip
        series={[
          { label: "Before", values: before.execution_times_ms, median: before.median_ms, className: "chart-series-1" },
          { label: "After", values: after.execution_times_ms, median: after.median_ms, className: "chart-series-2" },
        ]}
      />
      <div className="comparison">
        <PlanSide title="Before: without the index" measurement={before} />
        <PlanSide title="After: with the index" measurement={after} />
      </div>
      <details className="comparison-findings"><summary>Query</summary><pre className="sql-block" tabIndex={0}>{request.query}</pre></details>
    </section>
  );
}

export type ExperimentDraft = Pick<ExperimentRequest, "query"> & { table: string; columns: string[] };

interface ExperimentsViewProps {
  lab: LabInfo | null;
  labError: string | null;
  draft: ExperimentDraft;
  wrapLines: boolean;
  onOpenQuery: (query: string) => void;
}

export function ExperimentsView({ lab, labError, draft, wrapLines, onOpenQuery }: ExperimentsViewProps) {
  const history = useRemote(listExperiments);
  const [query, setQuery] = useState(draft.query);
  const [name, setName] = useState("");
  const [volume, setVolume] = useState<Volume>("medium");
  const [table, setTable] = useState(draft.table);
  const [columns, setColumns] = useState(draft.columns);
  const [include, setInclude] = useState<string[]>([]);
  const [method, setMethod] = useState<IndexMethod>("btree");
  const [runs, setRuns] = useState(5);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [experiment, setExperiment] = useState<Experiment | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const activeTable = lab?.tables.find((item) => item.name === table) ?? lab?.tables[0];
  const columnNames = activeTable?.columns.map((column) => column.name) ?? [];
  const defaultName = `${activeTable?.name ?? ""} (${columns.join(", ")})`;

  useEffect(() => {
    if (experiment) detailRef.current?.scrollIntoView({ block: "start" });
  }, [experiment]);

  async function execute(request: ExperimentRequest) {
    setRunning(true);
    setError(null);
    try {
      setExperiment(await runExperiment(request));
      await history.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRunning(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!activeTable) return;
    void execute({
      name: name.trim() || defaultName.slice(0, 120),
      query,
      volume,
      index: { table: activeTable.name, columns, include: method === "btree" ? include : [], method },
      runs,
    });
  }

  async function handleOpen(id: string) {
    try {
      setExperiment(await fetchExperiment(id));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteExperiment(id);
      if (experiment?.id === id) setExperiment(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    await history.reload();
  }

  return (
    <div className="page">
      <header className="page-heading">
        <h1>Experiments</h1>
        <p>Measure a query before and after adding an index. Everything runs on a separate lab database, and the index is always removed.</p>
      </header>
      {labError && <ErrorNotice title="The lab is unavailable" message={`${labError} If the database was created with an earlier version, recreate it as described in the README.`} />}
      <form className="panel card form" onSubmit={handleSubmit}>
        <div className="form-columns">
          <div className="field"><span>Query</span>
            <SqlEditor value={query} onChange={setQuery} label="Experiment query" height="230px" wrapLines={wrapLines} disabled={running} />
          </div>
          <div className="form-stack">
            <div className="field-row">
              <label className="field"><span>Table</span>
                <select value={activeTable?.name ?? ""} disabled={!lab} onChange={(event) => { setTable(event.target.value); setColumns([]); setInclude([]); }}>
                  {lab?.tables.map((item) => <option key={item.name}>{item.name}</option>)}
                </select>
              </label>
              <label className="field"><span>Index type</span>
                <select value={method} onChange={(event) => setMethod(event.target.value as IndexMethod)}>
                  <option value="btree">B-tree</option><option value="hash">Hash</option><option value="brin">BRIN</option>
                </select>
              </label>
            </div>
            <ColumnPicker legend="Indexed columns, in order" columns={columnNames} selected={columns} unavailable={include} onChange={setColumns} />
            {method === "btree" && (
              <ColumnPicker legend="Included columns (optional)" columns={columnNames} selected={include} unavailable={columns} onChange={setInclude} />
            )}
            <div className="field-row">
              <label className="field"><span>Data volume</span>
                <select value={volume} onChange={(event) => setVolume(event.target.value as Volume)}>
                  {lab?.volumes.map((item) => <option key={item.id} value={item.id}>{item.id} ({formatNumber(item.sales_rows)} sales)</option>)}
                </select>
              </label>
              <label className="field"><span>Runs per side</span>
                <input type="number" min={1} max={10} required value={runs || ""} onChange={(event) => setRuns(event.target.valueAsNumber || 0)} />
              </label>
            </div>
            <label className="field"><span>Name (optional)</span>
              <input value={name} maxLength={120} placeholder={columns.length ? defaultName : ""} onChange={(event) => setName(event.target.value)} />
            </label>
            <button className="run-button" type="submit" disabled={running || !lab || !query.trim() || columns.length === 0}>
              {running ? <span className="spinner" /> : <Icon name="experiment" size={15} />}
              <span>{running ? "Measuring…" : "Run Experiment"}</span>
            </button>
            {columns.length === 0 && <p className="table-note">Choose at least one column to index.</p>}
          </div>
        </div>
        {error && <ErrorNotice title="The experiment did not finish" message={error} />}
      </form>

      <div ref={detailRef} aria-live="polite">
        {experiment && (
          <ExperimentDetail
            key={experiment.id}
            experiment={experiment}
            busy={running}
            onRerun={() => void execute(experiment.request)}
            onOpen={() => onOpenQuery(experiment.request.query)}
          />
        )}
      </div>

      <section className="panel card" aria-labelledby="experiment-history">
        <h2 id="experiment-history">History</h2>
        {history.error && <ErrorNotice title="The history could not be loaded" message={history.error} />}
        {history.data?.length === 0 && <EmptyState icon="experiment" title="No experiments yet">Results appear here after the first run.</EmptyState>}
        {!!history.data?.length && (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr>
                <th scope="col">Experiment</th><th scope="col">Volume</th><th scope="col">Result</th>
                <th scope="col" className="numeric">Before</th><th scope="col" className="numeric">After</th>
                <th scope="col" className="numeric">Change</th><th scope="col">Date</th><th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr></thead>
              <tbody>
                {history.data.map((item) => (
                  <tr key={item.id} className={item.id === experiment?.id ? "row--active" : undefined}>
                    <td><button className="link-button" type="button" onClick={() => void handleOpen(item.id)}>{item.request.name}</button></td>
                    <td>{item.request.volume}</td>
                    <td><VerdictBadge verdict={item.verdict} /></td>
                    <td className="numeric">{formatNumber(item.before_median_ms, 3)} ms</td>
                    <td className="numeric">{formatNumber(item.after_median_ms, 3)} ms</td>
                    <td className="numeric">{changeText(item.verdict, item.before_median_ms, item.after_median_ms)}</td>
                    <td>{formatDate(item.created_at)}</td>
                    <td><DeleteButton label={item.request.name} onDelete={() => void handleDelete(item.id)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
