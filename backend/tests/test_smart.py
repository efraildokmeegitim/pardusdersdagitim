import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models.core import (
    AcademicTerm,
    Assignment,
    AssignmentTeacher,
    Building,
    ClassRoom,
    DutyAssignment,
    DutyLocation,
    ProgramVersion,
    Room,
    Subject,
    Teacher,
    TimetableSlot,
)


@pytest.fixture()
def smart_client():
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


def test_smart_insights_live_status_and_search(smart_client):
    client, SessionLocal = smart_client
    with SessionLocal() as db:
        term = AcademicTerm(
            name="2026-2027 1. Dönem",
            start_date="2026-09-07",
            end_date="2027-01-22",
            is_active=True,
            is_readonly=False,
        )
        db.add(term)
        db.flush()

        ver = ProgramVersion(term_id=term.id, name="V1", status="active")
        db.add(ver)
        db.flush()

        db.add_all(
            [
                Building(term_id=term.id, name="Ana Bina", code="ANA"),
                Building(term_id=term.id, name="Atölye", code="ATL"),
            ]
        )
        t1 = Teacher(term_id=term.id, full_name="Ahmet Yılmaz", branch="Matematik", is_active=True)
        t2 = Teacher(term_id=term.id, full_name="Ayşe Kaya", branch="Elektrik", is_active=True)
        c1 = ClassRoom(term_id=term.id, name="10-A", building="Ana Bina", grade_level=10)
        r1 = Room(term_id=term.id, name="D-101", building="Ana Bina", room_type="Normal", capacity=30)
        r2 = Room(term_id=term.id, name="Atölye 1", building="Atölye", room_type="Atölye", capacity=20)
        s1 = Subject(term_id=term.id, name="Matematik", short_code="MAT", weekly_hours=2)
        loc = DutyLocation(term_id=term.id, name="Zemin Kat", building="Ana Bina", shift="Tam Gün", required_teachers=1)
        db.add_all([t1, t2, c1, r1, r2, s1, loc])
        db.flush()

        a1 = Assignment(
            term_id=term.id,
            program_version_id=ver.id,
            class_id=c1.id,
            subject_id=s1.id,
            weekly_hours=2,
            block_pattern="1+1",
        )
        db.add(a1)
        db.flush()
        db.add(AssignmentTeacher(assignment_id=a1.id, teacher_id=t1.id, room_id=r1.id))
        db.add(TimetableSlot(term_id=term.id, program_version_id=ver.id, assignment_id=a1.id, day=0, period=1))
        db.add(TimetableSlot(term_id=term.id, program_version_id=ver.id, assignment_id=a1.id, day=0, period=2))
        db.add(DutyAssignment(term_id=term.id, program_version_id=ver.id, rotation_index=0, day=0, location_id=loc.id, teacher_id=t2.id))
        db.commit()
        term_id = term.id
        ver_id = ver.id

    # 1. Insights
    r_ins = client.get(f"/api/smart/insights?term_id={term_id}&program_version_id={ver_id}")
    assert r_ins.status_code == 200
    ins_data = r_ins.json()
    assert ins_data["stats"]["total_placed_slots"] == 2
    assert ins_data["stats"]["building_switches"] == 0
    assert ins_data["stats"]["active_buildings"] == 2
    assert len(ins_data["insights"]) >= 3

    # 2. Live status (Pazartesi 1. saat: Ahmet Yılmaz derste, Ayşe Kaya boşta ve nöbetçi)
    r_live = client.get(f"/api/smart/live-status?term_id={term_id}&program_version_id={ver_id}&day=0&period=1")
    assert r_live.status_code == 200
    live = r_live.json()
    assert live["busy_count"] == 1
    free_names = [f["full_name"] for f in live["free_teachers"]]
    assert "Ayşe Kaya" in free_names
    assert "Ahmet Yılmaz" not in free_names
    assert len(live["duty_teachers"]) == 1
    assert live["duty_teachers"][0]["teacher_name"] == "Ayşe Kaya"

    # 3. Search (Türkçe karakter duyarlı)
    r_srch = client.get(f"/api/smart/search?term_id={term_id}&q=yılmaz")
    assert r_srch.status_code == 200
    srch = r_srch.json()
    assert len(srch["teachers"]) == 1
    assert srch["teachers"][0]["full_name"] == "Ahmet Yılmaz"
