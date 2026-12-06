from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app


@pytest.fixture()
def client() -> Generator[TestClient, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_ibe_business_placement_conflicts_and_pdf(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    v2 = next(v for v in versions if v["status"] == "active")
    assert (
        client.post(
            "/api/timetable/solve",
            json={"term_id": term["id"], "program_version_id": v2["id"]},
        ).status_code
        == 200
    )

    biz = client.post(
        "/api/ibe/businesses",
        json={
            "term_id": term["id"],
            "name": "Pardus Yazılım A.Ş.",
            "sector": "Bilişim",
            "phone": "0312 000 00 00",
        },
    ).json()

    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    ahmet = next(t for t in teachers if t["full_name"] == "Ahmet Yılmaz")
    classes = client.get(f"/api/classes?term_id={term['id']}").json()
    c12 = next(c for c in classes if c["name"] == "12-Bilişim-A")

    pl = client.post(
        "/api/ibe/placements",
        json={
            "term_id": term["id"],
            "business_id": biz["id"],
            "student_name": "Emre Demir",
            "student_no": "1201",
            "class_id": c12["id"],
            "coordinator_teacher_id": ahmet["id"],
            "supervision_day": 2,
            "weekly_hours": 4,
        },
    )
    assert pl.status_code == 201

    conflicts = client.get(
        f"/api/ibe/conflicts?term_id={term['id']}&program_version_id={v2['id']}"
    )
    assert conflicts.status_code == 200

    pdf = client.get(f"/api/ibe/pdf?term_id={term['id']}&form_type=coordinator")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF-")


def test_auth_audit_logs_and_kiosk_board(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()

    # Auth: varsayılan müdür hesabı
    bad = client.post(
        "/api/auth/login", json={"username": "mudur", "password": "wrong"}
    )
    assert bad.status_code == 401

    ok = client.post(
        "/api/auth/login", json={"username": "mudur", "password": "poys1234"}
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["role"] == "Müdür"

    # Yeni kullanıcı
    u_res = client.post(
        "/api/auth/users",
        json={
            "username": "sefbilisim",
            "full_name": "Ahmet Yılmaz",
            "role": "Alan Şefi",
            "password": "secret123",
        },
    )
    assert u_res.status_code == 201

    # Kiosk duyuru ve pano
    ann = client.post(
        "/api/kiosk/announcements",
        json={
            "term_id": term["id"],
            "title": "Öğretmenler Kurulu",
            "body": "Saat 15:30'da toplantı vardır.",
        },
    )
    assert ann.status_code == 201

    board = client.get("/api/kiosk/board?date=2026-11-27")  # Cuma
    assert board.status_code == 200
    b_json = board.json()
    assert len(b_json["bells"]) > 0
    assert len(b_json["announcements"]) == 1

    # Denetim izi
    logs = client.get("/api/audit-logs").json()
    assert len(logs) >= 2
