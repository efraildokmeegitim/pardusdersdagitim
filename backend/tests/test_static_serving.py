from fastapi.testclient import TestClient

from app.main import app


def test_static_frontend_and_api_health_coexist() -> None:
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    root = client.get("/")
    assert root.status_code == 200
    assert "PARS" in root.text
