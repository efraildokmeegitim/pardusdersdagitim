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


def test_full_day_and_hourly_leave_daily_status_and_substitution(
    client: TestClient,
) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    v2 = next(v for v in versions if v["status"] == "active")

    # Ders ve nöbet programını dağıt
    assert (
        client.post(
            "/api/timetable/solve",
            json={"term_id": term["id"], "program_version_id": v2["id"]},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/duty/solve",
            json={
                "term_id": term["id"],
                "program_version_id": v2["id"],
                "rotation_index": 0,
            },
        ).status_code
        == 200
    )

    slots = client.get(
        f"/api/timetable?term_id={term['id']}&program_version_id={v2['id']}"
    ).json()
    # İlk aktif dersi olan öğretmeni ve ders gününü bul
    sample_slot = slots[0]
    target_day = sample_slot["day"]
    target_teacher_id = sample_slot["teachers"][0]["teacher_id"]
    teacher_day_periods = sorted(
        s["period"]
        for s in slots
        if s["day"] == target_day
        and any(t["teacher_id"] == target_teacher_id for t in s["teachers"])
    )
    assert len(teacher_day_periods) >= 1

    # 2026-11-30 Pazartesi (weekday=0). İlgili weekday'e denk gelen tarihi hesapla
    from datetime import date, timedelta

    base_mon = date(2026, 11, 30)
    target_date_str = (base_mon + timedelta(days=target_day)).isoformat()

    # Saatlik sevk: yalnızca ilk ders saati
    first_p = teacher_day_periods[0]
    lv_res = client.post(
        "/api/leaves",
        json={
            "term_id": term["id"],
            "teacher_id": target_teacher_id,
            "leave_type": "Sevk",
            "start_date": target_date_str,
            "end_date": target_date_str,
            "start_period": first_p,
            "end_period": first_p,
            "notes": "Hastane sevki (1 saat)",
        },
    )
    assert lv_res.status_code == 201
    leave = lv_res.json()

    status = client.get(
        f"/api/daily-status?term_id={term['id']}&date={target_date_str}"
    ).json()
    assert len(status["leaves"]) == 1
    vacant = [
        v
        for v in status["vacant_lessons"]
        if v["original_teacher_id"] == target_teacher_id
    ]
    assert len(vacant) == 1
    assert vacant[0]["period"] == first_p
    assert len(vacant[0]["candidates"]) > 0

    # İkame öğretmen ata
    cand_id = vacant[0]["candidates"][0]["teacher_id"]
    sub_res = client.post(
        "/api/substitutions",
        json={
            "term_id": term["id"],
            "leave_id": leave["id"],
            "date": target_date_str,
            "period": vacant[0]["period"],
            "class_id": vacant[0]["class_id"],
            "subject_id": vacant[0]["subject_id"],
            "original_teacher_id": target_teacher_id,
            "substitute_teacher_id": cand_id,
            "group_label": vacant[0]["group_label"],
        },
    )
    assert sub_res.status_code == 201

    status_after = client.get(
        f"/api/daily-status?term_id={term['id']}&date={target_date_str}"
    ).json()
    assert status_after["vacant_lessons"][0]["assigned_substitution"] is not None
    assert (
        status_after["vacant_lessons"][0]["assigned_substitution"][
            "substitute_teacher_id"
        ]
        == cand_id
    )
