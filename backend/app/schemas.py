from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator

Query = Annotated[str, Field(min_length=1, max_length=50_000)]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
Identifier = Annotated[str, Field(min_length=1, max_length=63)]
Volume = Literal["small", "medium", "large"]
Severity = Literal["info", "warning", "critical"]


class AnalyzeRequest(BaseModel):
    query: str = Field(min_length=1, max_length=50_000)


# Execution plans


class PlanCondition(BaseModel):
    label: str
    value: str


class PlanNode(BaseModel):
    id: str = "0"
    node_type: str
    relation_name: str | None = None
    schema_name: str | None = None
    alias: str | None = None
    index_name: str | None = None
    join_type: str | None = None
    strategy: str | None = None
    subplan_name: str | None = None
    parallel_aware: bool = False
    startup_cost: float | None = None
    total_cost: float | None = None
    estimated_rows: int | None = None
    actual_rows: int | None = None
    actual_loops: int | None = None
    actual_startup_time_ms: float | None = None
    actual_total_time_ms: float | None = None
    # Derived from PostgreSQL's per-loop values.
    total_rows: int | None = None
    total_time_ms: float | None = None
    self_time_ms: float | None = None
    self_time_share: float | None = None
    rows_removed_by_filter: int | None = None
    rows_removed_by_join_filter: int | None = None
    rows_removed_by_index_recheck: int | None = None
    heap_fetches: int | None = None
    shared_hit_blocks: int | None = None
    shared_read_blocks: int | None = None
    temp_read_blocks: int | None = None
    temp_written_blocks: int | None = None
    sort_method: str | None = None
    sort_space_kb: int | None = None
    sort_space_type: str | None = None
    hash_batches: int | None = None
    peak_memory_kb: int | None = None
    workers_planned: int | None = None
    workers_launched: int | None = None
    conditions: list[PlanCondition] = Field(default_factory=list)
    explanation: str | None = None
    children: list["PlanNode"] = Field(default_factory=list)


class IndexSuggestion(BaseModel):
    table: Identifier
    columns: list[Identifier] = Field(min_length=1, max_length=5)


class Finding(BaseModel):
    rule: str
    severity: Severity
    node_id: str
    title: str
    explanation: str
    evidence: list[str]
    recommendation: str | None = None
    index_suggestion: IndexSuggestion | None = None


class AnalyzeResponse(BaseModel):
    planning_time_ms: float | None
    execution_time_ms: float | None
    root: PlanNode
    findings: list[Finding] = Field(default_factory=list)
    raw_plan: list[dict] | None = None


class ResultColumn(BaseModel):
    name: str
    type: str


class RowsResponse(BaseModel):
    columns: list[ResultColumn]
    rows: list[list[str | None]]
    truncated: bool
    row_limit: int


class FormatResponse(BaseModel):
    query: str


class HealthResponse(BaseModel):
    service: str
    database: str
    database_name: str | None = None
    postgres_version: str | None = None


# Database schema


class ColumnInfo(BaseModel):
    name: str
    type: str
    nullable: bool
    default: str | None
    is_primary_key: bool


class IndexInfo(BaseModel):
    name: str
    method: str
    columns: list[str]
    is_unique: bool
    is_primary: bool
    size_bytes: int
    definition: str


class TableInfo(BaseModel):
    schema_name: str
    name: str
    estimated_rows: int | None
    total_bytes: int
    columns: list[ColumnInfo]
    indexes: list[IndexInfo]


class RelationshipInfo(BaseModel):
    name: str
    from_table: str
    from_columns: list[str]
    to_table: str
    to_columns: list[str]


class SchemaResponse(BaseModel):
    database_name: str
    tables: list[TableInfo]
    relationships: list[RelationshipInfo]


# Lab: experiments


class VolumeInfo(BaseModel):
    id: Volume
    sales_rows: int


class LabResponse(BaseModel):
    volumes: list[VolumeInfo]
    tables: list[TableInfo]
    budget_seconds: int


class IndexSpec(BaseModel):
    table: Identifier
    columns: list[Identifier] = Field(min_length=1, max_length=5)
    include: list[Identifier] = Field(default_factory=list, max_length=5)
    method: Literal["btree", "hash", "brin"] = "btree"


class ExperimentRequest(BaseModel):
    name: Name
    query: Query
    volume: Volume = "medium"
    index: IndexSpec
    runs: int = Field(default=5, ge=1, le=10)


class Measurement(BaseModel):
    execution_times_ms: list[float]
    median_ms: float
    analysis: AnalyzeResponse


Verdict = Literal["faster", "slower", "inconclusive", "not_used"]


class ExperimentSummary(BaseModel):
    id: UUID
    created_at: datetime
    request: ExperimentRequest
    ddl: str
    index_size_bytes: int
    build_time_ms: float
    index_used: bool
    verdict: Verdict
    before_median_ms: float
    after_median_ms: float


class Experiment(ExperimentSummary):
    before: Measurement
    after: Measurement


# Lab: benchmarks


class BenchmarkSettings(BaseModel):
    work_mem_mb: int | None = Field(default=None, ge=1, le=256)
    max_parallel_workers: int | None = Field(default=None, ge=0, le=4)
    jit: bool | None = None


class BenchmarkRequest(BaseModel):
    name: Name
    query: Query
    volumes: list[Volume] = Field(min_length=1, max_length=3)
    iterations: int = Field(default=20, ge=3, le=200)
    warmup: int = Field(default=2, ge=0, le=20)
    settings: BenchmarkSettings = Field(default_factory=BenchmarkSettings)

    @field_validator("volumes")
    @classmethod
    def _unique_volumes(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))


class Statistics(BaseModel):
    min_ms: float
    max_ms: float
    mean_ms: float
    median_ms: float
    p95_ms: float
    stdev_ms: float
    variation: float | None


class HistogramBin(BaseModel):
    from_ms: float
    to_ms: float
    count: int


class VolumeResult(BaseModel):
    volume: Volume
    sales_rows: int
    samples_ms: list[float]
    statistics: Statistics
    histogram: list[HistogramBin]
    complete: bool
    analysis: AnalyzeResponse


class VolumeSummary(BaseModel):
    volume: Volume
    sales_rows: int
    statistics: Statistics
    complete: bool


class BenchmarkSummary(BaseModel):
    id: UUID
    created_at: datetime
    postgres_version: str
    request: BenchmarkRequest
    results: list[VolumeSummary]


class Benchmark(BenchmarkSummary):
    results: list[VolumeResult]


# Library


class SavedQueryRequest(BaseModel):
    name: Name
    description: str = Field(default="", max_length=500)
    query: Query


class SavedQuery(SavedQueryRequest):
    id: UUID
    created_at: datetime


class Scenario(BaseModel):
    format: Literal["querylens-scenario"] = "querylens-scenario"
    version: Literal[1] = 1
    exported_at: datetime
    queries: list[SavedQuery] = Field(default_factory=list, max_length=1_000)
    experiments: list[Experiment] = Field(default_factory=list, max_length=1_000)
    benchmarks: list[Benchmark] = Field(default_factory=list, max_length=1_000)


class ImportResponse(BaseModel):
    imported: int
    skipped: int
