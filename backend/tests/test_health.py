from datetime import datetime
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_ok_and_wal_mode() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"]["connected"] is True
    assert payload["database"]["journal_mode"].lower() == "wal"
    assert payload["active_term"] is None or isinstance(payload["active_term"], str)


def test_health_endpoint_server_time_is_valid_iso() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200

    server_time = response.json()["server_time"]
    parsed = datetime.fromisoformat(server_time)
    assert parsed.tzinfo is not None


def test_health_cors_allows_local_frontend() -> None:
    response = client.get(
        "/api/health",
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
