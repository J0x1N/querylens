"""Local persistence for saved queries and lab history.

SQLite keeps QueryLens data apart from the PostgreSQL databases being analyzed.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
import sqlite3
from typing import Literal

from app.config import settings
from app.schemas import Benchmark, Experiment, SavedQuery

Kind = Literal["query", "experiment", "benchmark"]
Record = SavedQuery | Experiment | Benchmark

_SCHEMA = """
CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS records_kind_idx ON records (kind, created_at DESC);
"""


@contextmanager
def _open() -> Iterator[sqlite3.Connection]:
    directory = Path(settings.data_dir)
    directory.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(directory / "querylens.db", timeout=5)
    try:
        connection.executescript(_SCHEMA)
        with connection:
            yield connection
    finally:
        connection.close()


def _values(kind: Kind, record: Record) -> tuple[str, str, str, str]:
    return (str(record.id), kind, record.created_at.isoformat(), record.model_dump_json())


def add(kind: Kind, record: Record) -> None:
    with _open() as connection:
        connection.execute("INSERT INTO records VALUES (?, ?, ?, ?)", _values(kind, record))


def add_missing(records: list[tuple[Kind, Record]]) -> int:
    """Insert records whose id is new, all or nothing. Returns how many were added."""
    with _open() as connection:
        return sum(
            connection.execute(
                "INSERT OR IGNORE INTO records VALUES (?, ?, ?, ?)", _values(kind, record)
            ).rowcount
            for kind, record in records
        )


def list_payloads(kind: Kind) -> list[str]:
    with _open() as connection:
        rows = connection.execute(
            "SELECT payload FROM records WHERE kind = ? ORDER BY created_at DESC", (kind,)
        ).fetchall()
    return [row[0] for row in rows]


def get_payload(kind: Kind, record_id: str) -> str | None:
    with _open() as connection:
        row = connection.execute(
            "SELECT payload FROM records WHERE kind = ? AND id = ?", (kind, record_id)
        ).fetchone()
    return row[0] if row else None


def delete(kind: Kind, record_id: str) -> bool:
    with _open() as connection:
        return (
            connection.execute(
                "DELETE FROM records WHERE kind = ? AND id = ?", (kind, record_id)
            ).rowcount
            > 0
        )
