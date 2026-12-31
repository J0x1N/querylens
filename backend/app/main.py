import logging

from fastapi import FastAPI

from app.analyzer import explain_query, fetch_rows
from app.database import connect
from app.errors import api_error, handle_query_errors
from app.findings import IndexColumns, find_issues
from app.lab_routes import router as lab_router
from app.library_routes import router as library_router
from app.plan_parser import parse_explain_result
from app.schema_catalog import read_schema
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    FormatResponse,
    HealthResponse,
    RowsResponse,
    SchemaResponse,
)
from app.sql_validation import format_query, validate_read_query

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("querylens.api")

app = FastAPI(title="QueryLens API", version="2.0.0")
app.include_router(lab_router)
app.include_router(library_router)

DEMO = "demo database"


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    try:
        with connect() as connection:
            row = connection.execute(
                "SELECT current_database(), current_setting('server_version')"
            ).fetchone()
        return HealthResponse(
            service="ok",
            database="connected",
            database_name=row[0],
            postgres_version=row[1],
        )
    except Exception:
        logger.warning("Database health check failed")
        raise api_error(503, "The API is running but cannot connect to PostgreSQL.") from None


@app.get("/api/schema", response_model=SchemaResponse)
def schema() -> SchemaResponse:
    with handle_query_errors(DEMO), connect() as connection:
        return read_schema(connection)


def _load_index_columns() -> IndexColumns:
    with connect() as connection:
        tables = read_schema(connection).tables
    return {table.name: [index.columns for index in table.indexes] for table in tables}


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(request: AnalyzeRequest) -> AnalyzeResponse:
    with handle_query_errors(DEMO):
        query = validate_read_query(request.query)
        analysis = parse_explain_result(explain_query(query))
        analysis.findings = find_issues(analysis, _load_index_columns)
        return analysis


@app.post("/api/rows", response_model=RowsResponse)
def rows(request: AnalyzeRequest) -> RowsResponse:
    with handle_query_errors(DEMO):
        return fetch_rows(validate_read_query(request.query))


@app.post("/api/format", response_model=FormatResponse)
def format_sql(request: AnalyzeRequest) -> FormatResponse:
    with handle_query_errors(DEMO):
        return FormatResponse(query=format_query(request.query))
