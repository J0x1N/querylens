from dataclasses import replace

from fastapi.testclient import TestClient
import pytest

from app import store
from app.config import settings
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch) -> TestClient:
    monkeypatch.setattr(store, "settings", replace(settings, data_dir=str(tmp_path / "data")))
    return TestClient(app)


def _save(client: TestClient, query: str = "SELECT 1"):
    return client.post("/api/queries", json={"name": " Mine ", "query": query})


def test_saved_queries_can_be_listed_and_deleted(client) -> None:
    saved = _save(client).json()

    assert saved["name"] == "Mine"
    assert client.get("/api/queries").json() == [saved]
    assert client.delete(f"/api/queries/{saved['id']}").status_code == 204
    assert client.get("/api/queries").json() == []
    assert client.delete(f"/api/queries/{saved['id']}").status_code == 404


def test_only_read_queries_can_be_saved(client) -> None:
    assert _save(client, "DELETE FROM sales").status_code == 422
    assert client.get("/api/queries").json() == []


def test_scenario_round_trip_skips_existing_records(client) -> None:
    saved = _save(client).json()
    scenario = client.get("/api/scenario").json()

    assert client.post("/api/scenario", json=scenario).json() == {"imported": 0, "skipped": 1}
    client.delete(f"/api/queries/{saved['id']}")
    assert client.post("/api/scenario", json=scenario).json() == {"imported": 1, "skipped": 0}
    assert client.get("/api/queries").json() == [saved]


def test_import_rejects_unsafe_or_foreign_files(client) -> None:
    _save(client)
    scenario = client.get("/api/scenario").json()
    scenario["queries"][0]["query"] = "DROP TABLE sales"

    assert client.post("/api/scenario", json=scenario).status_code == 422
    assert client.post("/api/scenario", json={"format": "other"}).status_code == 422


def test_unknown_history_returns_404(client) -> None:
    missing = "00000000-0000-0000-0000-000000000000"

    assert client.get(f"/api/experiments/{missing}").status_code == 404
    assert client.get(f"/api/benchmarks/{missing}/export").status_code == 404
