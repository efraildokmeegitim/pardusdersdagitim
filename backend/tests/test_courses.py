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


def test_dyk_and_acik_lise_courses_conflict_ekders_and_pdf(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    elif_kara = next(t for t in teachers if t["full_name"] == "Elif Kara")
    selin = next(t for t in teachers if t["full_name"] == "Selin Yıldız")
    rooms = client.get(f"/api/rooms?term_id={term['id']}").json()
    room_101 = rooms[0]

    # 1. Cumartesi DYK kursu (Elif Kara)
    dyk_course = client.post(
        "/api/courses",
        json={
            "term_id": term["id"],
            "course_type": "DYK",
            "name": "12. Sınıf TYT Matematik DYK",
            "subject_name": "Matematik",
            "grade_level": 12,
            "teacher_id": elif_kara["id"],
            "room_id": room_101["id"],
            "student_count": 22,
        },
    ).json()

    s1 = client.post(
        f"/api/courses/{dyk_course['id']}/sessions",
        json={"day": 5, "start_time": "09:00", "end_time": "12:00", "hours": 4},  # Cumartesi
    )
    assert s1.status_code == 201

    # 2. Aynı derslik ve aynı saatte çakışan kurs -> HTTP 400
    maol_course = client.post(
        "/api/courses",
        json={
            "term_id": term["id"],
            "course_type": "Açık Lise / MAÖL",
            "name": "Açık Lise Yüz Yüze Elektrik",
            "subject_name": "Elektrik",
            "grade_level": 12,
            "teacher_id": selin["id"],
            "room_id": room_101["id"],
            "student_count": 18,
        },
    ).json()

    # Aynı derslik Cumartesi aynı saatte çakışmalı -> HTTP 400
    conflict = client.post(
        f"/api/courses/{maol_course['id']}/sessions",
        json={"day": 5, "start_time": "10:00", "end_time": "11:30", "hours": 2},
    )
    assert conflict.status_code == 400

    # Pazar gününe oturum ekle
    s2 = client.post(
        f"/api/courses/{maol_course['id']}/sessions",
        json={"day": 6, "start_time": "09:00", "end_time": "12:00", "hours": 4},  # Pazar
    )
    assert s2.status_code == 201

    # Kasım 2026'da 4 Cumartesi (4x4=16s DYK) ve 5 Pazar (5x4=20s 102 MAÖL) olmalı
    calc = client.post(
        "/api/ekders/calculate",
        json={"term_id": term["id"], "year": 2026, "month": 11},
    )
    assert calc.status_code == 200
    rows = calc.json()
    elif_row = next(r for r in rows if r["teacher_id"] == elif_kara["id"])
    selin_row = next(r for r in rows if r["teacher_id"] == selin["id"])
    assert elif_row["dyk"] == 16
    assert selin_row["gece_102"] == 8  # Selin 16.11.2026'da başladığı için 2 Pazar x 4s = 8s

    # PDF çıktısı
    pdf = client.get(f"/api/courses/pdf?term_id={term['id']}&course_type=ALL")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF-")


def test_individual_exercise_course_capped_at_6h_weekly(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    gokhan = next(t for t in teachers if t["full_name"] == "Gökhan Polat")

    ex = client.post(
        "/api/courses",
        json={
            "term_id": term["id"],
            "course_type": "Egzersiz",
            "name": "Satranç Kulübü Egzersizi",
            "subject_name": "Satranç",
            "grade_level": 10,
            "teacher_id": gokhan["id"],
            "room_id": None,
            "student_count": 16,
            "start_date": "2026-11-02",
            "end_date": "2026-11-08",
        },
    ).json()

    # Aynı hafta içinde Çarşamba 3s + Cumartesi 4s = 7s -> MEB haftalık tavanı 6s uygulanmalı
    assert (
        client.post(
            f"/api/courses/{ex['id']}/sessions",
            json={"day": 2, "start_time": "16:00", "end_time": "18:30", "hours": 3},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/courses/{ex['id']}/sessions",
            json={"day": 5, "start_time": "10:00", "end_time": "13:00", "hours": 4},
        ).status_code
        == 201
    )

    calc = client.post(
        "/api/ekders/calculate",
        json={"term_id": term["id"], "year": 2026, "month": 11},
    )
    assert calc.status_code == 200
    gokhan_row = next(r for r in calc.json() if r["teacher_id"] == gokhan["id"])
    assert gokhan_row["egzersiz"] == 6
