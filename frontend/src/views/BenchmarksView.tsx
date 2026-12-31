import { useEffect, useRef, useState, type FormEvent } from "react";
import { benchmarkExportUrl, deleteBenchmark, errorMessage, fetchBenchmark, listBenchmarks, runBenchmark } from "../api";
import { DeleteButton, EmptyState, ErrorNotice } from "../components/Feedback";
import { Histogram } from "../components/Histogram";
import { Icon } from "../components/Icon";
import { PlanFlow } from "../components/PlanFlow";
import { SqlEditor } from "../components/SqlEditor";
import { useRemote } from "../hooks/useRemote";
import type { Benchmark, BenchmarkRequest, LabInfo, Volume } from "../types";
import { formatDate, formatNumber, formatPercent } from "../utils/format";

const DEFAULT_LABEL = "Server default";

function describeSettings({ settings, iterations, warmup }: BenchmarkRequest): string {
  return [
    `${iterations} iterations`,
    `${warmup} warm-up`,
    `work_mem ${settings.work_mem_mb === null ? "default" : `${settings.work_mem_mb} MB`}`,
    `parallel workers ${settings.max_parallel_workers ?? "default"}`,
    `JIT ${settings.jit === null ? "default" : settings.jit ? "on" : "off"}`,
  ].join(" · ");
}

function BenchmarkDetail({ benchmark, busy, onRerun }: { benchmark: Benchmark; busy: boolean; onRerun: () => void }) {
  return (
    <section className="panel card" aria-labelledby="benchmark-title">
      <div className="card-heading">
        <div>
          <h2 id="benchmark-title">{benchmark.request.name}</h2>
          <p>{formatDate(benchmark.created_at)} · PostgreSQL {benchmark.postgres_version} · {describeSettings(benchmark.request)}</p>
        </div>
        <div className="button-row">
          <a className="small-button" href={benchmarkExportUrl(benchmark.id, "csv")} download><Icon name="download" size={13} /> CSV</a>
          <a className="small-button" href={benchmarkExportUrl(benchmark.id, "json")} download><Icon name="download" size={13} /> JSON</a>
          <button className="small-button" type="button" onClick={onRerun} disabled={busy}><Icon name="rerun" size={13} /> Run again</button>
        </div>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr>
            <th scope="col">Volume</th><th scope="col" className="numeric">Sales rows</th>
            <th scope="col" className="numeric">Median</th><th scope="col" className="numeric">Mean</th>
            <th scope="col" className="numeric">95th percentile</th><th scope="col" className="numeric">Min</th><th scope="col" className="numeric">Max</th>
            <th scope="col" className="numeric">Std. deviation</th><th scope="col" className="numeric" title="Standard deviation divided by the mean">Variation</th>
          </tr></thead>
          <tbody>
            {benchmark.results.map(({ volume, sales_rows, statistics }) => (
              <tr key={volume}>
                <td>{volume}</td><td className="numeric">{formatNumber(sales_rows)}</td>
                {[statistics.median_ms, statistics.mean_ms, statistics.p95_ms, statistics.min_ms, statistics.max_ms, statistics.stdev_ms].map((value, index) => (
                  <td key={index} className="numeric">{formatNumber(value, 3)} ms</td>
                ))}
                <td className="numeric">{formatPercent(statistics.variation)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="volume-grid">
        {benchmark.results.map((result) => (
          <section key={result.volume} className="comparison-side" aria-label={`${result.volume} volume`}>
            <h3>{result.volume} · median {formatNumber(result.statistics.median_ms, 3)} ms</h3>
            {!result.complete && <p className="table-note">Stopped after {result.samples_ms.length} iterations because the time budget ran out.</p>}
            <Histogram bins={result.histogram} label={`Distribution of ${result.samples_ms.length} execution times on the ${result.volume} volume`} />
            <div className="comparison-flow"><PlanFlow root={result.analysis.root} findings={result.analysis.findings} label={`${result.volume} volume: execution flow`} /></div>
          </section>
        ))}
      </div>
      {benchmark.results.length > 1 && <p className="table-note">Each histogram has its own time axis.</p>}
      <details className="comparison-findings"><summary>Query</summary><pre className="sql-block" tabIndex={0}>{benchmark.request.query}</pre></details>
    </section>
  );
}

interface BenchmarksViewProps {
  lab: LabInfo | null;
  labError: string | null;
  initialQuery: string;
  wrapLines: boolean;
}

export function BenchmarksView({ lab, labError, initialQuery, wrapLines }: BenchmarksViewProps) {
  const history = useRemote(listBenchmarks);
  const [query, setQuery] = useState(initialQuery);
  const [name, setName] = useState("");
  const [volumes, setVolumes] = useState<Volume[]>(["small", "medium", "large"]);
  const [iterations, setIterations] = useState(20);
  const [warmup, setWarmup] = useState(2);
  const [workMem, setWorkMem] = useState("");
  const [workers, setWorkers] = useState("");
  const [jit, setJit] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [benchmark, setBenchmark] = useState<Benchmark | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (benchmark) detailRef.current?.scrollIntoView({ block: "start" });
  }, [benchmark]);

  async function execute(request: BenchmarkRequest) {
    setRunning(true);
    setError(null);
    try {
      setBenchmark(await runBenchmark(request));
      await history.reload();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setRunning(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void execute({
      name: name.trim() || `Benchmark: ${volumes.join(", ")}`,
      query,
      volumes,
      iterations,
      warmup,
      settings: {
        work_mem_mb: workMem === "" ? null : Number(workMem),
        max_parallel_workers: workers === "" ? null : Number(workers),
        jit: jit === "" ? null : jit === "on",
      },
    });
  }

  async function handleOpen(id: string) {
    try {
      setBenchmark(await fetchBenchmark(id));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteBenchmark(id);
      if (benchmark?.id === id) setBenchmark(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
    await history.reload();
  }

  return (
    <div className="page">
      <header className="page-heading">
        <h1>Benchmarks</h1>
        <p>Repeat a query with fixed settings and compare how its time varies between runs and data volumes.</p>
      </header>
      {labError && <ErrorNotice title="The lab is unavailable" message={`${labError} If the database was created with an earlier version, recreate it as described in the README.`} />}
      <form className="panel card form" onSubmit={handleSubmit}>
        <div className="form-columns">
          <div className="field"><span>Query</span>
            <SqlEditor value={query} onChange={setQuery} label="Benchmark query" height="230px" wrapLines={wrapLines} disabled={running} />
          </div>
          <div className="form-stack">
            <fieldset className="field column-picker">
              <legend>Data volumes</legend>
              {lab?.volumes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={volumes.includes(item.id)}
                  onClick={() => setVolumes((current) => lab.volumes.map((entry) => entry.id).filter((id) => (id === item.id ? !current.includes(id) : current.includes(id))))}
                >
                  {item.id} · {formatNumber(item.sales_rows)} sales
                </button>
              ))}
            </fieldset>
            <div className="field-row">
              <label className="field"><span>Iterations</span>
                <input type="number" min={3} max={200} required value={iterations || ""} onChange={(event) => setIterations(event.target.valueAsNumber || 0)} />
              </label>
              <label className="field"><span>Warm-up runs</span>
                <input type="number" min={0} max={20} required value={Number.isNaN(warmup) ? "" : warmup} onChange={(event) => setWarmup(event.target.valueAsNumber)} />
              </label>
            </div>
            <div className="field-row">
              <label className="field"><span>work_mem (MB)</span>
                <input type="number" min={1} max={256} placeholder={DEFAULT_LABEL} value={workMem} onChange={(event) => setWorkMem(event.target.value)} />
              </label>
              <label className="field"><span>Parallel workers</span>
                <select value={workers} onChange={(event) => setWorkers(event.target.value)}>
                  <option value="">{DEFAULT_LABEL}</option>
                  {[0, 1, 2, 3, 4].map((count) => <option key={count}>{count}</option>)}
                </select>
              </label>
              <label className="field"><span>JIT</span>
                <select value={jit} onChange={(event) => setJit(event.target.value)}>
                  <option value="">{DEFAULT_LABEL}</option><option value="on">On</option><option value="off">Off</option>
                </select>
              </label>
            </div>
            <label className="field"><span>Name (optional)</span>
              <input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
            </label>
            <button className="run-button" type="submit" disabled={running || !lab || !query.trim() || volumes.length === 0}>
              {running ? <span className="spinner" /> : <Icon name="benchmark" size={15} />}
              <span>{running ? "Measuring…" : "Run Benchmark"}</span>
            </button>
            {lab && <p className="table-note">A run stops after about {lab.budget_seconds} seconds and keeps the iterations completed so far.</p>}
          </div>
        </div>
        {error && <ErrorNotice title="The benchmark did not finish" message={error} />}
      </form>

      <div ref={detailRef} aria-live="polite">
        {benchmark && <BenchmarkDetail key={benchmark.id} benchmark={benchmark} busy={running} onRerun={() => void execute(benchmark.request)} />}
      </div>

      <section className="panel card" aria-labelledby="benchmark-history">
        <h2 id="benchmark-history">History</h2>
        {history.error && <ErrorNotice title="The history could not be loaded" message={history.error} />}
        {history.data?.length === 0 && <EmptyState icon="benchmark" title="No benchmarks yet">Results appear here after the first run.</EmptyState>}
        {!!history.data?.length && (
          <div className="table-scroll">
            <table className="data-table">
              <thead><tr>
                <th scope="col">Benchmark</th><th scope="col">Median by volume</th><th scope="col">Settings</th><th scope="col">Date</th><th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr></thead>
              <tbody>
                {history.data.map((item) => (
                  <tr key={item.id} className={item.id === benchmark?.id ? "row--active" : undefined}>
                    <td><button className="link-button" type="button" onClick={() => void handleOpen(item.id)}>{item.request.name}</button></td>
                    <td>{item.results.map((result) => `${result.volume} ${formatNumber(result.statistics.median_ms, 3)} ms`).join(" · ")}</td>
                    <td>{describeSettings(item.request)}</td>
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
