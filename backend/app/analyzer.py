from typing import Any

import psycopg

from app.config import settings
from app.database import connect
from app.schemas import ResultColumn, RowsResponse

MAX_CELL_LENGTH = 2_000


def _begin_read_only(connection: psycopg.Connection) -> None:
    connection.execute("SET TRANSACTION READ ONLY")
    connection.execute(
        "SELECT set_config('statement_timeout', %s, true)",
        (f"{settings.statement_timeout_ms}ms",),
    )


def explain_query(query: str) -> list[dict[str, Any]]:
    with connect() as connection:
        with connection.transaction():
            _begin_read_only(connection)
            return connection.execute(
                f"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) {query}"
            ).fetchone()[0]


def _to_cell(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    text = str(value)
    return text if len(text) <= MAX_CELL_LENGTH else f"{text[:MAX_CELL_LENGTH]}…"


def fetch_rows(query: str) -> RowsResponse:
    """Run the query through a cursor and return at most the configured rows.

    Values are sent as text so bigint and numeric keep their exact digits.
    """
    limit = settings.result_row_limit
    with connect() as connection:
        with connection.transaction():
            _begin_read_only(connection)
            with connection.cursor(name="querylens_rows") as cursor:
                cursor.execute(query)
                rows = cursor.fetchmany(limit + 1)
                types = connection.adapters.types
                columns = []
                for column in cursor.description or []:
                    info = types.get(column.type_code)
                    columns.append(
                        ResultColumn(
                            name=column.name,
                            type=info.name if info else str(column.type_code),
                        )
                    )
    return RowsResponse(
        columns=columns,
        rows=[[_to_cell(value) for value in row] for row in rows[:limit]],
        truncated=len(rows) > limit,
        row_limit=limit,
    )
