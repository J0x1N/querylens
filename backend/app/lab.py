"""Experiments and benchmarks on the isolated lab database.

Queries always run in read-only transactions. An experiment's index is created
in a transaction that is always rolled back, so nothing survives a run even if
the process stops halfway.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
import statistics
import threading
import time
from uuid import uuid4

import psycopg
from psycopg import sql

from app.config import settings
from app.database import connect_lab
from app.errors import api_error
from app.findings import find_issues, uses_index
from app.plan_parser import parse_explain_result
from app.schema_catalog import read_schema
from app.schemas import (
    AnalyzeResponse,
    Benchmark,
    BenchmarkRequest,
    Experiment,
    ExperimentRequest,
    IndexSpec,
    LabResponse,
    Measurement,
    TableInfo,
    Verdict,
    VolumeInfo,
    VolumeResult,
)
from app.sql_validation import SQLValidationError, validate_lab_query
from app.stats import build_histogram, summarize

VOLUMES = ("small", "medium", "large")

# Parallel runs would compete for the same resources and distort each other.
_run_lock = threading.Lock()


@contextmanager
def _exclusive_run() -> Iterator[None]:
    if not _run_lock.acquire(blocking=False):
        raise api_error(409, "Another lab run is in progress. Wait for it to finish.")
    try:
        yield
    finally:
        _run_lock.release()


def _use_volume(connection: psycopg.Connection, volume: str) -> None:
    connection.execute("SELECT set_config('search_path', %s, true)", (volume,))
    connection.execute(
        "SELECT set_config('statement_timeout', %s, true)",
        (f"{settings.statement_timeout_ms}ms",),
    )


def _count_sales(connection: psycopg.Connection) -> int:
    return connection.execute("SELECT count(*) FROM sales").fetchone()[0]


def describe_lab() -> LabResponse:
    with connect_lab() as connection:
        volumes = []
        for volume in VOLUMES:
            with connection.transaction():
                _use_volume(connection, volume)
                volumes.append(VolumeInfo(id=volume, sales_rows=_count_sales(connection)))
        tables = read_schema(connection, "medium").tables
    return LabResponse(
        volumes=volumes, tables=tables, budget_seconds=settings.lab_budget_seconds
    )


def _analyze(
    connection: psycopg.Connection, query: str, tables: list[TableInfo]
) -> AnalyzeResponse:
    document = connection.execute(
        f"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {query}"
    ).fetchone()[0]
    analysis = parse_explain_result(document)
    analysis.findings = find_issues(
        analysis,
        lambda: {table.name: [index.columns for index in table.indexes] for table in tables},
    )
    analysis.raw_plan = None  # Keeps the stored history small.
    return analysis


def _measure(
    connection: psycopg.Connection,
    query: str,
    runs: int,
    tables: list[TableInfo],
    deadline: float,
) -> Measurement:
    _analyze(connection, query, tables)  # Warm-up: fills the cache, not measured.
    analyses = []
    for _ in range(runs):
        analyses.append(_analyze(connection, query, tables))
        if time.monotonic() > deadline:
            break
    times = [analysis.execution_time_ms or 0.0 for analysis in analyses]
    median = statistics.median(times)
    representative = min(
        analyses, key=lambda analysis: abs((analysis.execution_time_ms or 0.0) - median)
    )
    return Measurement(
        execution_times_ms=times, median_ms=round(median, 4), analysis=representative
    )


def validate_index(spec: IndexSpec, tables: list[TableInfo]) -> None:
    table = next((item for item in tables if item.name == spec.table), None)
    if table is None:
        raise SQLValidationError(f"Table {spec.table} does not exist in the lab.")
    known = {column.name for column in table.columns}
    requested = spec.columns + spec.include
    unknown = [column for column in requested if column not in known]
    if unknown:
        raise SQLValidationError(f"{spec.table} has no column named {unknown[0]}.")
    if len(set(requested)) != len(requested):
        raise SQLValidationError("Each column can appear only once in the index.")
    if spec.method == "hash" and len(spec.columns) > 1:
        raise SQLValidationError("Hash indexes support a single column.")
    if spec.method != "btree" and spec.include:
        raise SQLValidationError("Only B-tree indexes support included columns here.")


def build_index_ddl(spec: IndexSpec, index_name: str) -> sql.Composed:
    ddl = sql.SQL("CREATE INDEX {} ON {} USING {} ({})").format(
        sql.Identifier(index_name),
        sql.Identifier(spec.table),
        sql.SQL(spec.method),
        sql.SQL(", ").join(map(sql.Identifier, spec.columns)),
    )
    if spec.include:
        ddl += sql.SQL(" INCLUDE ({})").format(
            sql.SQL(", ").join(map(sql.Identifier, spec.include))
        )
    return ddl


def judge(before: list[float], after: list[float], index_used: bool) -> Verdict:
    """Only call a difference when the measured ranges do not overlap."""
    if not index_used:
        return "not_used"
    if max(after) < min(before):
        return "faster"
    if min(after) > max(before):
        return "slower"
    return "inconclusive"


def run_experiment(request: ExperimentRequest) -> Experiment:
    query = validate_lab_query(request.query)
    index_name = f"querylens_exp_{uuid4().hex[:8]}"
    half_budget = settings.lab_budget_seconds / 2

    with _exclusive_run(), connect_lab() as connection:
        with connection.transaction():
            connection.execute("SET TRANSACTION READ ONLY")
            _use_volume(connection, request.volume)
            tables = read_schema(connection, request.volume).tables
            validate_index(request.index, tables)
            ddl = build_index_ddl(request.index, index_name)
            before = _measure(
                connection, query, request.runs, tables, time.monotonic() + half_budget
            )

        with connection.transaction(force_rollback=True):
            _use_volume(connection, request.volume)
            started = time.perf_counter()
            connection.execute(ddl)
            build_time_ms = (time.perf_counter() - started) * 1000
            # From here on the transaction cannot write again.
            connection.execute("SET TRANSACTION READ ONLY")
            size = connection.execute(
                "SELECT pg_relation_size(%s::regclass)", (index_name,)
            ).fetchone()[0]
            tables = read_schema(connection, request.volume).tables
            after = _measure(
                connection, query, request.runs, tables, time.monotonic() + half_budget
            )

        used = uses_index(after.analysis.root, index_name)
        return Experiment(
            id=uuid4(),
            created_at=datetime.now(timezone.utc),
            request=request,
            ddl=ddl.as_string(connection),
            index_size_bytes=size,
            build_time_ms=round(build_time_ms, 3),
            index_used=used,
            verdict=judge(before.execution_times_ms, after.execution_times_ms, used),
            before_median_ms=before.median_ms,
            after_median_ms=after.median_ms,
            before=before,
            after=after,
        )


def _apply_settings(connection: psycopg.Connection, request: BenchmarkRequest) -> None:
    options = request.settings
    values = {
        "work_mem": f"{options.work_mem_mb}MB" if options.work_mem_mb else None,
        "max_parallel_workers_per_gather": (
            None if options.max_parallel_workers is None else str(options.max_parallel_workers)
        ),
        "jit": None if options.jit is None else ("on" if options.jit else "off"),
    }
    for name, value in values.items():
        if value is not None:
            connection.execute("SELECT set_config(%s, %s, true)", (name, value))


def _benchmark_volume(
    connection: psycopg.Connection,
    request: BenchmarkRequest,
    query: str,
    volume: str,
    deadline: float,
) -> VolumeResult:
    # TIMING OFF avoids the per-node clock overhead, so samples stay closer to
    # the real execution time. The final EXPLAIN collects the detailed plan.
    statement = f"EXPLAIN (ANALYZE, TIMING OFF, BUFFERS OFF, FORMAT JSON) {query}"
    with connection.transaction():
        connection.execute("SET TRANSACTION READ ONLY")
        _use_volume(connection, volume)
        _apply_settings(connection, request)
        sales_rows = _count_sales(connection)
        for _ in range(request.warmup):
            connection.execute(statement)
            if time.monotonic() > deadline:
                break
        samples: list[float] = []
        while len(samples) < request.iterations:
            document = connection.execute(statement).fetchone()[0]
            samples.append(document[0]["Execution Time"])
            if time.monotonic() > deadline:
                break
        analysis = _analyze(connection, query, read_schema(connection, volume).tables)
    return VolumeResult(
        volume=volume,
        sales_rows=sales_rows,
        samples_ms=samples,
        statistics=summarize(samples),
        histogram=build_histogram(samples),
        complete=len(samples) == request.iterations,
        analysis=analysis,
    )


def run_benchmark(request: BenchmarkRequest) -> Benchmark:
    query = validate_lab_query(request.query)
    share = settings.lab_budget_seconds / len(request.volumes)
    with _exclusive_run(), connect_lab() as connection:
        version = connection.execute(
            "SELECT current_setting('server_version')"
        ).fetchone()[0]
        connection.commit()
        results = [
            _benchmark_volume(connection, request, query, volume, time.monotonic() + share)
            for volume in request.volumes
        ]
    return Benchmark(
        id=uuid4(),
        created_at=datetime.now(timezone.utc),
        postgres_version=version,
        request=request,
        results=results,
    )
