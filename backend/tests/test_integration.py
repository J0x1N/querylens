"""Runs against the PostgreSQL service of docker-compose.yml.

Skipped unless QUERYLENS_INTEGRATION=1, because it needs the seeded databases.
"""

from dataclasses import replace
import os

from fastapi.testclient import TestClient
import pytest

from app import store
from app.config import settings
from app.database import connect_lab
from app.main import app

pytestmark = pytest.mark.skipif(
    os.getenv("QUERYLENS_INTEGRATION") != "1", reason="needs QUERYLENS_INTEGRATION=1"
)

CUSTOMER_QUERY = "SELECT * FROM sales WHERE customer_id = 42;"


@pytest.fixture
def client(tmp_path, monkeypatch) -> TestClient:
    monkeypatch.setattr(store, "settings", replace(settings, data_dir=str(tmp_path)))
    return TestClient(app)


def test_schema_comes_from_the_catalog(client) -> None:
    schema = client.get("/api/schema").json()

    assert [table["name"] for table in schema["tables"]] == ["products", "sales"]
    assert schema["relationships"][0]["from_columns"] == ["product_id"]
    assert schema["relationships"][0]["to_table"] == "products"


def test_analysis_suggests_the_missing_index(client) -> None:
    analysis = client.post("/api/analyze", json={"query": CUSTOMER_QUERY}).json()
    suggestions = [item["index_suggestion"] for item in analysis["findings"]]

    assert {"table": "sales", "columns": ["customer_id"]} in suggestions
    assert analysis["raw_plan"][0]["Plan"]["Node Type"] == analysis["root"]["node_type"]


def test_rows_are_limited_and_sent_as_text(client) -> None:
    limited = client.post("/api/rows", json={"query": "SELECT id FROM sales"}).json()
    values = client.post(
        "/api/rows", json={"query": "SELECT 9007199254740993, NULL, true, 1.50"}
    ).json()

    assert len(limited["rows"]) == limited["row_limit"] and limited["truncated"]
    assert values["rows"] == [["9007199254740993", None, "true", "1.50"]]


def test_experiment_uses_the_index_and_leaves_nothing_behind(client) -> None:
    response = client.post(
        "/api/experiments",
        json={
            "name": "customer",
            "query": CUSTOMER_QUERY,
            "volume": "large",
            "index": {"table": "sales", "columns": ["customer_id"]},
            "runs": 3,
        },
    )
    experiment = response.json()

    assert response.status_code == 201
    assert experiment["index_used"] and experiment["verdict"] == "faster"
    assert client.get(f"/api/experiments/{experiment['id']}").json() == experiment
    with connect_lab() as connection:
        leftovers = connection.execute(
            "SELECT count(*) FROM pg_class WHERE relname LIKE 'querylens_exp%'"
        ).fetchone()[0]
    assert leftovers == 0


def test_benchmark_and_csv_export(client) -> None:
    benchmark = client.post(
        "/api/benchmarks",
        json={
            "name": "volumes",
            "query": CUSTOMER_QUERY,
            "volumes": ["small", "large"],
            "iterations": 5,
            "settings": {"work_mem_mb": 8, "max_parallel_workers": 0, "jit": False},
        },
    ).json()
    export = client.get(f"/api/benchmarks/{benchmark['id']}/export?format=csv")

    assert [item["sales_rows"] for item in benchmark["results"]] == [10_000, 500_000]
    assert all(item["complete"] for item in benchmark["results"])
    assert len(export.text.strip().splitlines()) == 1 + 2 * 5


def test_roles_cannot_reach_each_others_database() -> None:
    import psycopg

    with pytest.raises(psycopg.OperationalError):
        psycopg.connect(
            host=settings.db_host,
            port=settings.db_port,
            dbname=settings.db_name,
            user=settings.lab_db_user,
            password=settings.lab_db_password,
        )
