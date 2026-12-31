import type {
  AnalyzeResult,
  ApiHealth,
  Benchmark,
  BenchmarkRequest,
  BenchmarkSummary,
  DatabaseSchema,
  Experiment,
  ExperimentRequest,
  ExperimentSummary,
  LabInfo,
  RowsResult,
  SavedQuery,
} from "./types";

interface ValidationIssue {
  loc?: Array<string | number>;
  msg?: string;
}

interface ApiError {
  detail?: string | { message?: string } | ValidationIssue[];
}

async function readError(response: Response): Promise<string> {
  try {
    const { detail } = (await response.json()) as ApiError;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) {
      const field = detail[0].loc?.slice(1).join(" › ");
      return field ? `${field}: ${detail[0].msg}` : detail[0].msg;
    }
    if (detail && !Array.isArray(detail) && detail.message) return detail.message;
  } catch {
    // The API may return a non-JSON gateway error.
  }
  return `The request failed (HTTP ${response.status}).`;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The QueryLens API is not reachable.");
  }
  if (!response.ok) throw new Error(await readError(response));
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export function errorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : "Something went wrong.";
}

export const fetchHealth = () => request<ApiHealth>("GET", "/health");
export const fetchSchema = () => request<DatabaseSchema>("GET", "/schema");
export const analyzeQuery = (query: string) => request<AnalyzeResult>("POST", "/analyze", { query });
export const fetchRows = (query: string) => request<RowsResult>("POST", "/rows", { query });
export const formatQuery = async (query: string) =>
  (await request<{ query: string }>("POST", "/format", { query })).query;

export const fetchLab = () => request<LabInfo>("GET", "/lab");
export const listExperiments = () => request<ExperimentSummary[]>("GET", "/experiments");
export const fetchExperiment = (id: string) => request<Experiment>("GET", `/experiments/${id}`);
export const runExperiment = (body: ExperimentRequest) => request<Experiment>("POST", "/experiments", body);
export const deleteExperiment = (id: string) => request<void>("DELETE", `/experiments/${id}`);

export const listBenchmarks = () => request<BenchmarkSummary[]>("GET", "/benchmarks");
export const fetchBenchmark = (id: string) => request<Benchmark>("GET", `/benchmarks/${id}`);
export const runBenchmark = (body: BenchmarkRequest) => request<Benchmark>("POST", "/benchmarks", body);
export const deleteBenchmark = (id: string) => request<void>("DELETE", `/benchmarks/${id}`);
export const benchmarkExportUrl = (id: string, format: "json" | "csv") =>
  `/api/benchmarks/${id}/export?format=${format}`;

export const listQueries = () => request<SavedQuery[]>("GET", "/queries");
export const saveQuery = (body: { name: string; description: string; query: string }) =>
  request<SavedQuery>("POST", "/queries", body);
export const deleteQuery = (id: string) => request<void>("DELETE", `/queries/${id}`);

export const fetchScenario = () => request<unknown>("GET", "/scenario");
export const importScenario = (scenario: unknown) =>
  request<{ imported: number; skipped: number }>("POST", "/scenario", scenario);
