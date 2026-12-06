from collections import defaultdict

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.responsibility_solver import (
    ResponsibilityExamInput,
    generate_session_slots,
    solve_responsibility_schedule,
)
from app.main import app
from app.models import AcademicTerm, ExamCommission, Teacher


@pytest.fixture()
def client_and_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield client, TestingSessionLocal
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)


def test_pure_solver_no_student_teacher_or_room_overlap():
    slots = generate_session_slots("2026-06-15", "2026-06-16", ["09:00", "11:00"])
    # 4 slot var; ortak öğrenciler ve ortak öğretmenler tanımlıyoruz
    exams = [
        ResponsibilityExamInput(1, "Edebiyat", 9, ["Ali", "Ayşe"], [10, 11]),
        ResponsibilityExamInput(2, "Matematik", 9, ["Ali", "Mehmet"], [12, 13]),
        ResponsibilityExamInput(3, "Fizik", 10, ["Ayşe", "Can"], [10, 14]),
        ResponsibilityExamInput(4, "Kimya", 10, ["Can", "Zeynep"], [15, 16]),
    ]
    res = solve_responsibility_schedule(exams, slots, room_names=["101", "102"])
    assert res.status in ("OPTIMAL", "FEASIBLE")
    assert len(res.assignments) == 4
    assert res.unplaced_exam_ids == []

    exam_map = {e.exam_id: e for e in exams}
    slot_students: dict[tuple[str, str], set[str]] = defaultdict(set)
    slot_teachers: dict[tuple[str, str], set[int]] = defaultdict(set)
    slot_rooms: dict[tuple[str, str], set[str]] = defaultdict(set)

    for a in res.assignments:
        key = (a.date, a.time)
        ex = exam_map[a.exam_id]
        # Derslik çakışması yok
        assert a.room_name not in slot_rooms[key]
        slot_rooms[key].add(a.room_name)
        # Öğrenci çakışması yok
        for s in ex.student_names:
            assert s not in slot_students[key]
            slot_students[key].add(s)
        # Komisyon öğretmeni çakışması yok
        for tid in ex.commission_teacher_ids:
            assert tid not in slot_teachers[key]
            slot_teachers[key].add(tid)


def test_pure_solver_handles_insufficient_slots():
    slots = generate_session_slots("2026-06-15", "2026-06-15", ["09:00"])
    # Tek slot var ama iki sınav aynı öğrenciyi paylaşıyor -> en fazla 1 yerleşebilir
    exams = [
        ResponsibilityExamInput(1, "Edebiyat", 9, ["Ali"], [1]),
        ResponsibilityExamInput(2, "Matematik", 9, ["Ali"], [2]),
    ]
    res = solve_responsibility_schedule(exams, slots, room_names=["101", "102"])
    assert res.status == "PARTIAL"
    assert len(res.assignments) == 1
    assert len(res.unplaced_exam_ids) == 1


def test_responsibility_api_workflow_solve_sync_and_pdf(client_and_session):
    client, SessionLocal = client_and_session
    with SessionLocal() as db:
        term = AcademicTerm(
            name="2025-2026 2. Dönem",
            start_date="2026-02-01",
            end_date="2026-06-20",
            is_active=True,
            is_readonly=False,
        )
        db.add(term)
        db.flush()
        term_id = term.id
        for i in range(1, 6):
            db.add(Teacher(term_id=term_id, full_name=f"Öğretmen {i}", branch="Genel"))
        db.commit()

    # 1. Oturum oluştur
    r_sess = client.post(
        "/api/responsibility/sessions",
        json={
            "term_id": term_id,
            "name": "Haziran 2026 Sorumluluk Sınavları",
            "start_date": "2026-06-15",
            "end_date": "2026-06-19",
            "daily_slots": ["09:00", "11:00", "13:30"],
            "room_names": ["D-101", "D-102", "D-103"],
        },
    )
    assert r_sess.status_code == 200
    sess_id = r_sess.json()["id"]

    # 2. Örnek sınavları yükle
    r_seed = client.post(f"/api/responsibility/sessions/{sess_id}/seed-sample")
    assert r_seed.status_code == 200
    seeded = r_seed.json()
    assert len(seeded) == 6

    # 3. OR-Tools ile çöz
    r_solve = client.post(f"/api/responsibility/sessions/{sess_id}/solve")
    assert r_solve.status_code == 200
    solve_data = r_solve.json()
    assert solve_data["status"] in ("OPTIMAL", "FEASIBLE")
    assert solve_data["placed_count"] == 6
    assert solve_data["unplaced_count"] == 0

    # Çakışma kontrolü
    r_list = client.get(f"/api/responsibility/sessions/{sess_id}/exams")
    assert r_list.status_code == 200
    exams = r_list.json()
    slot_students: dict[tuple[str, str], set[str]] = defaultdict(set)
    slot_teachers: dict[tuple[str, str], set[int]] = defaultdict(set)
    for ex in exams:
        assert ex["scheduled_date"] is not None
        assert ex["scheduled_time"] is not None
        assert ex["room_name"] is not None
        key = (ex["scheduled_date"], ex["scheduled_time"])
        for s in ex["student_names"]:
            assert s not in slot_students[key]
            slot_students[key].add(s)
        for tid in ex["commission_teacher_ids"]:
            assert tid not in slot_teachers[key]
            slot_teachers[key].add(tid)

    # 4. Ek Ders'e aktar ve idempotent olduğunu doğrula
    r_sync1 = client.post(f"/api/responsibility/sessions/{sess_id}/sync-to-ekders", json={"hours_per_exam": 5})
    assert r_sync1.status_code == 200
    synced_count_1 = r_sync1.json()["synced_count"]
    assert synced_count_1 > 0

    r_sync2 = client.post(f"/api/responsibility/sessions/{sess_id}/sync-to-ekders", json={"hours_per_exam": 5})
    assert r_sync2.status_code == 200
    assert r_sync2.json()["synced_count"] == synced_count_1

    with SessionLocal() as db:
        rows = db.execute(select(ExamCommission).where(ExamCommission.term_id == term_id)).scalars().all()
        assert len(rows) == synced_count_1
        assert all(row.exam_type == "Sorumluluk Sınavı" for row in rows)

    # 5. PDF çıktısı
    r_pdf = client.get(f"/api/responsibility/sessions/{sess_id}/pdf")
    assert r_pdf.status_code == 200
    assert r_pdf.headers["content-type"] == "application/pdf"
    assert r_pdf.content.startswith(b"%PDF-")
