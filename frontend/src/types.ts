export interface PlanCondition {
  label: string;
  value: string;
}

export interface PlanNode {
  id: string;
  node_type: string;
  relation_name: string | null;
  schema_name: string | null;
  alias: string | null;
  index_name: string | null;
  join_type: string | null;
  strategy: string | null;
  subplan_name: string | null;
  parallel_aware: boolean;
  startup_cost: number | null;
  total_cost: number | null;
  estimated_rows: number | null;
  actual_rows: number | null;
  actual_loops: number | null;
  actual_startup_time_ms: number | null;
  actual_total_time_ms: number | null;
  total_rows: number | null;
  total_time_ms: number | null;
  self_time_ms: number | null;
  self_time_share: number | null;
  rows_removed_by_filter: number | null;
  rows_removed_by_join_filter: number | null;
  rows_removed_by_index_recheck: number | null;
  heap_fetches: number | null;
  shared_hit_blocks: number | null;
  shared_read_blocks: number | null;
  temp_read_blocks: number | null;
  temp_written_blocks: number | null;
  sort_method: string | null;
  sort_space_kb: number | null;
  sort_space_type: string | null;
  hash_batches: number | null;
  peak_memory_kb: number | null;
  workers_planned: number | null;
  workers_launched: number | null;
  conditions: PlanCondition[];
  explanation: string | null;
  children: PlanNode[];
}

export type Severity = "info" | "warning" | "critical";

export interface IndexSuggestion {
  table: string;
  columns: string[];
}

export interface Finding {
  rule: string;
  severity: Severity;
  node_id: string;
  title: string;
  explanation: string;
  evidence: string[];
  recommendation: string | null;
  index_suggestion: IndexSuggestion | null;
}

export interface AnalyzeResult {
  planning_time_ms: number | null;
  execution_time_ms: number | null;
  root: PlanNode;
  findings: Finding[];
  raw_plan: unknown[] | null;
}

/** An analysis together with the exact query that produced it. */
export interface CompletedAnalysis {
  query: string;
  result: AnalyzeResult;
}

export interface RowsResult {
  columns: Array<{ name: string; type: string }>;
  rows: Array<Array<string | null>>;
  truncated: boolean;
  row_limit: number;
}

export interface ApiHealth {
  service: string;
  database: string;
  database_name: string | null;
  postgres_version: string | null;
}

export interface ColumnInfo {
  name: string;
  type: string;
  nullable: boolean;
  default: string | null;
  is_primary_key: boolean;
}

export interface IndexInfo {
  name: string;
  method: string;
  columns: string[];
  is_unique: boolean;
  is_primary: boolean;
  size_bytes: number;
  definition: string;
}

export interface TableInfo {
  schema_name: string;
  name: string;
  estimated_rows: number | null;
  total_bytes: number;
  columns: ColumnInfo[];
  indexes: IndexInfo[];
}

export interface RelationshipInfo {
  name: string;
  from_table: string;
  from_columns: string[];
  to_table: string;
  to_columns: string[];
}

export interface DatabaseSchema {
  database_name: string;
  tables: TableInfo[];
  relationships: RelationshipInfo[];
}

export type Volume = "small" | "medium" | "large";
export type IndexMethod = "btree" | "hash" | "brin";

export interface LabInfo {
  volumes: Array<{ id: Volume; sales_rows: number }>;
  tables: TableInfo[];
  budget_seconds: number;
}

export interface ExperimentRequest {
  name: string;
  query: string;
  volume: Volume;
  index: { table: string; columns: string[]; include: string[]; method: IndexMethod };
  runs: number;
}

export interface Measurement {
  execution_times_ms: number[];
  median_ms: number;
  analysis: AnalyzeResult;
}

export type Verdict = "faster" | "slower" | "inconclusive" | "not_used";

export interface ExperimentSummary {
  id: string;
  created_at: string;
  request: ExperimentRequest;
  ddl: string;
  index_size_bytes: number;
  build_time_ms: number;
  index_used: boolean;
  verdict: Verdict;
  before_median_ms: number;
  after_median_ms: number;
}

export interface Experiment extends ExperimentSummary {
  before: Measurement;
  after: Measurement;
}

export interface BenchmarkRequest {
  name: string;
  query: string;
  volumes: Volume[];
  iterations: number;
  warmup: number;
  settings: {
    work_mem_mb: number | null;
    max_parallel_workers: number | null;
    jit: boolean | null;
  };
}

export interface Statistics {
  min_ms: number;
  max_ms: number;
  mean_ms: number;
  median_ms: number;
  p95_ms: number;
  stdev_ms: number;
  variation: number | null;
}

export interface HistogramBin {
  from_ms: number;
  to_ms: number;
  count: number;
}

export interface VolumeSummary {
  volume: Volume;
  sales_rows: number;
  statistics: Statistics;
  complete: boolean;
}

export interface VolumeResult extends VolumeSummary {
  samples_ms: number[];
  histogram: HistogramBin[];
  analysis: AnalyzeResult;
}

export interface BenchmarkSummary {
  id: string;
  created_at: string;
  postgres_version: string;
  request: BenchmarkRequest;
  results: VolumeSummary[];
}

export interface Benchmark extends BenchmarkSummary {
  results: VolumeResult[];
}

export interface SavedQuery {
  id: string;
  created_at: string;
  name: string;
  description: string;
  query: string;
}
