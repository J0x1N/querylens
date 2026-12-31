import pytest

from app.lab import build_index_ddl, judge, validate_index
from app.schemas import ColumnInfo, IndexSpec, TableInfo
from app.sql_validation import SQLValidationError, format_query, validate_lab_query
from app.stats import build_histogram, summarize

SALES = TableInfo(
    schema_name="medium",
    name="sales",
    estimated_rows=1,
    total_bytes=1,
    columns=[
        ColumnInfo(name=name, type="integer", nullable=False, default=None, is_primary_key=False)
        for name in ("id", "customer_id", "quantity")
    ],
    indexes=[],
)


@pytest.mark.parametrize(
    "spec",
    [
        {"table": "missing", "columns": ["id"]},
        {"table": "sales", "columns": ["missing"]},
        {"table": "sales", "columns": ["id"], "include": ["missing"]},
        {"table": "sales", "columns": ["id", "id"]},
        {"table": "sales", "columns": ["id"], "include": ["id"]},
        {"table": "sales", "columns": ["id", "quantity"], "method": "hash"},
        {"table": "sales", "columns": ["id"], "include": ["quantity"], "method": "brin"},
    ],
)
def test_rejects_invalid_indexes(spec: dict) -> None:
    with pytest.raises(SQLValidationError):
        validate_index(IndexSpec(**spec), [SALES])


def test_ddl_quotes_identifiers() -> None:
    spec = IndexSpec(table='a"; DROP TABLE x', columns=["b"], include=["c"])

    assert build_index_ddl(spec, "idx").as_string() == (
        'CREATE INDEX "idx" ON "a""; DROP TABLE x" USING btree ("b") INCLUDE ("c")'
    )


@pytest.mark.parametrize(
    ("before", "after", "used", "verdict"),
    [
        ([10, 11], [1, 2], True, "faster"),
        ([1, 2], [10, 11], True, "slower"),
        ([1, 3], [2, 4], True, "inconclusive"),
        ([10, 11], [1, 2], False, "not_used"),
    ],
)
def test_verdict_needs_separate_ranges(before, after, used, verdict) -> None:
    assert judge(before, after, used) == verdict


def test_lab_queries_cannot_name_a_schema() -> None:
    assert validate_lab_query("SELECT 1 FROM sales")
    assert validate_lab_query("SELECT 1 FROM pg_catalog.pg_class")
    with pytest.raises(SQLValidationError, match="without a schema"):
        validate_lab_query("SELECT 1 FROM (SELECT * FROM large.sales) AS s")


def test_format_keeps_comments_and_ends_with_a_semicolon() -> None:
    formatted = format_query("-- note\nselect id from sales where id=1")

    assert formatted.startswith("-- note")
    assert formatted.endswith(";")


def test_statistics() -> None:
    result = summarize([float(value) for value in range(1, 21)])

    assert (result.min_ms, result.median_ms, result.p95_ms, result.max_ms) == (1, 10.5, 19, 20)
    assert result.mean_ms == 10.5
    assert summarize([2.0]).stdev_ms == 0


def test_histogram_counts_every_sample() -> None:
    samples = [1.0, 1.1, 1.2, 5.0, 9.0]

    assert sum(item.count for item in build_histogram(samples)) == len(samples)
    assert build_histogram([2.0, 2.0])[0].count == 2
