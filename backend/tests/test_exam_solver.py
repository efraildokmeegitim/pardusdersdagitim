from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.exam_solver import (
    ExamRoomSpec,
    ExamStudentSpec,
    ProctorCandidate,
    assign_exam_proctors,
    generate_butterfly_seating,
)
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


def test_butterfly_seating_zero_adjacent_same_grade() -> None:
    students = []
    sid = 1
    for g in (9, 10, 11, 12):
        for i in range(1, 11):
            students.append(
                ExamStudentSpec(
                    id=sid,
                    student_no=f"{g}{i:02d}",
                    full_name=f"Öğrenci {sid}",
                    class_name=f"{g}-A",
                    grade_level=g,
                )
            )
            sid += 1

    rooms = [
        ExamRoomSpec(id=1, room_name="Salon 1", rows=4, cols=5, capacity=20),
        ExamRoomSpec(id=2, room_name="Salon 2", rows=4, cols=5, capacity=20),
    ]
    res = generate_butterfly_seating(students, rooms)
    assert res.unplaced_count == 0
    assert len(res.placements) == 40
    assert res.same_grade_adjacent_count == 0


def test_proctor_assignment_prefers_free_and_fewer_past() -> None:
    rooms = [ExamRoomSpec(id=1, room_name="Salon 1", rows=4, cols=5, capacity=20)]
    cands = [
        ProctorCandidate(teacher_id=1, full_name="Dolu Öğretmen", is_busy_at_period=True, past_proctor_count=0),
        ProctorCandidate(teacher_id=2, full_name="Boş Çok Görevli", is_busy_at_period=False, past_proctor_count=3),
        ProctorCandidate(teacher_id=3, full_name="Boş Az Görevli", is_busy_at_period=False, past_proctor_count=0),
    ]
    assigned = assign_exam_proctors(rooms, cands, proctors_per_room=1)
    assert len(assigned) == 1
    assert assigned[0].teacher_id == 3


def test_exams_api_end_to_end(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    exam = client.post(
        "/api/exams",
        json={
            "term_id": term["id"],
            "name": "1. Dönem Ortak Matematik Sınavı",
            "exam_date": "2026-11-25",
            "period": 2,
        },
    ).json()

    assert client.post(f"/api/exams/{exam['id']}/seed-sample-students").status_code == 200
    assert (
        client.post(
            f"/api/exams/{exam['id']}/rooms",
            json={"room_name": "Salon A", "rows": 5, "cols": 4, "capacity": 20},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/exams/{exam['id']}/rooms",
            json={"room_name": "Salon B", "rows": 5, "cols": 4, "capacity": 20},
        ).status_code
        == 201
    )

    gen = client.post(f"/api/exams/{exam['id']}/generate", json={"proctors_per_room": 1})
    assert gen.status_code == 200
    assert gen.json()["placed_count"] == 40
    assert gen.json()["proctors_assigned"] == 2

    pdf = client.get(f"/api/exams/{exam['id']}/pdf")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF-")
