from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter

from app import store
from app.errors import api_error
from app.schemas import (
    Benchmark,
    Experiment,
    ImportResponse,
    SavedQuery,
    SavedQueryRequest,
    Scenario,
)
from app.sql_validation import SQLValidationError, validate_lab_query, validate_read_query

router = APIRouter(prefix="/api", tags=["library"])


def _list_queries() -> list[SavedQuery]:
    return [SavedQuery.model_validate_json(item) for item in store.list_payloads("query")]


@router.get("/queries", response_model=list[SavedQuery])
def list_queries() -> list[SavedQuery]:
    return _list_queries()


@router.post("/queries", response_model=SavedQuery, status_code=201)
def save_query(request: SavedQueryRequest) -> SavedQuery:
    try:
        validate_read_query(request.query)
    except SQLValidationError as exc:
        raise api_error(422, str(exc)) from None
    saved = SavedQuery(
        **request.model_dump(), id=uuid4(), created_at=datetime.now(timezone.utc)
    )
    store.add("query", saved)
    return saved


@router.delete("/queries/{query_id}", status_code=204)
def delete_query(query_id: UUID) -> None:
    if not store.delete("query", str(query_id)):
        raise api_error(404, "This saved query no longer exists.")


@router.get("/scenario", response_model=Scenario)
def export_scenario() -> Scenario:
    return Scenario(
        exported_at=datetime.now(timezone.utc),
        queries=_list_queries(),
        experiments=[
            Experiment.model_validate_json(item) for item in store.list_payloads("experiment")
        ],
        benchmarks=[
            Benchmark.model_validate_json(item) for item in store.list_payloads("benchmark")
        ],
    )


@router.post("/scenario", response_model=ImportResponse)
def import_scenario(scenario: Scenario) -> ImportResponse:
    """Add the records of an exported file. Records already present are kept."""
    try:
        for saved in scenario.queries:
            validate_read_query(saved.query)
        for run in [*scenario.experiments, *scenario.benchmarks]:
            validate_lab_query(run.request.query)
    except SQLValidationError as exc:
        raise api_error(422, f"The file contains an invalid query. {exc}") from None

    records: list[tuple[store.Kind, store.Record]] = [
        *(("query", item) for item in scenario.queries),
        *(("experiment", item) for item in scenario.experiments),
        *(("benchmark", item) for item in scenario.benchmarks),
    ]
    imported = store.add_missing(records)
    return ImportResponse(imported=imported, skipped=len(records) - imported)
