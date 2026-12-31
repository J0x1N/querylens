import csv
import io
import json
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Response

from app import store
from app.errors import api_error, handle_query_errors
from app.lab import describe_lab, run_benchmark, run_experiment
from app.schemas import (
    Benchmark,
    BenchmarkRequest,
    BenchmarkSummary,
    Experiment,
    ExperimentRequest,
    ExperimentSummary,
    LabResponse,
)

router = APIRouter(prefix="/api", tags=["lab"])
LAB = "lab database"


@router.get("/lab", response_model=LabResponse)
def lab() -> LabResponse:
    with handle_query_errors(LAB):
        return describe_lab()


@router.post("/experiments", response_model=Experiment, status_code=201)
def create_experiment(request: ExperimentRequest) -> Experiment:
    with handle_query_errors(LAB):
        experiment = run_experiment(request)
        store.add("experiment", experiment)
        return experiment


@router.get("/experiments", response_model=list[ExperimentSummary])
def list_experiments() -> list[ExperimentSummary]:
    return [
        ExperimentSummary.model_validate_json(payload)
        for payload in store.list_payloads("experiment")
    ]


@router.get("/experiments/{experiment_id}", response_model=Experiment)
def get_experiment(experiment_id: UUID) -> Experiment:
    payload = store.get_payload("experiment", str(experiment_id))
    if payload is None:
        raise api_error(404, "This experiment no longer exists.")
    return Experiment.model_validate_json(payload)


@router.delete("/experiments/{experiment_id}", status_code=204)
def delete_experiment(experiment_id: UUID) -> None:
    if not store.delete("experiment", str(experiment_id)):
        raise api_error(404, "This experiment no longer exists.")


@router.post("/benchmarks", response_model=Benchmark, status_code=201)
def create_benchmark(request: BenchmarkRequest) -> Benchmark:
    with handle_query_errors(LAB):
        benchmark = run_benchmark(request)
        store.add("benchmark", benchmark)
        return benchmark


@router.get("/benchmarks", response_model=list[BenchmarkSummary])
def list_benchmarks() -> list[BenchmarkSummary]:
    return [
        BenchmarkSummary.model_validate_json(payload)
        for payload in store.list_payloads("benchmark")
    ]


@router.get("/benchmarks/{benchmark_id}", response_model=Benchmark)
def get_benchmark(benchmark_id: UUID) -> Benchmark:
    payload = store.get_payload("benchmark", str(benchmark_id))
    if payload is None:
        raise api_error(404, "This benchmark no longer exists.")
    return Benchmark.model_validate_json(payload)


@router.delete("/benchmarks/{benchmark_id}", status_code=204)
def delete_benchmark(benchmark_id: UUID) -> None:
    if not store.delete("benchmark", str(benchmark_id)):
        raise api_error(404, "This benchmark no longer exists.")


def _to_csv(benchmark: Benchmark) -> str:
    """One row per measured iteration, with the configuration repeated in each."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "benchmark_id",
            "created_at",
            "postgres_version",
            "volume",
            "sales_rows",
            "work_mem_mb",
            "max_parallel_workers",
            "jit",
            "iteration",
            "execution_time_ms",
        ]
    )
    options = benchmark.request.settings
    for result in benchmark.results:
        for iteration, sample in enumerate(result.samples_ms, start=1):
            writer.writerow(
                [
                    benchmark.id,
                    benchmark.created_at.isoformat(),
                    benchmark.postgres_version,
                    result.volume,
                    result.sales_rows,
                    options.work_mem_mb if options.work_mem_mb is not None else "default",
                    (
                        options.max_parallel_workers
                        if options.max_parallel_workers is not None
                        else "default"
                    ),
                    "default" if options.jit is None else ("on" if options.jit else "off"),
                    iteration,
                    sample,
                ]
            )
    return output.getvalue()


@router.get("/benchmarks/{benchmark_id}/export")
def export_benchmark(benchmark_id: UUID, format: Literal["json", "csv"] = "json") -> Response:
    benchmark = get_benchmark(benchmark_id)
    if format == "csv":
        content, media_type = _to_csv(benchmark), "text/csv"
    else:
        content = json.dumps(benchmark.model_dump(mode="json"), indent=2, ensure_ascii=False)
        media_type = "application/json"
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="querylens-benchmark-{benchmark_id}.{format}"'
            )
        },
    )
