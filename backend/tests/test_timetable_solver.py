from collections import defaultdict
from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.timetable_solver import (
    AssignmentSpec,
    ClassSpec,
    GroupMemberSpec,
    PlacedSlot,
    RoomSpec,
    SolverInput,
    TeacherSpec,
    check_slot_move,
    run_preflight_check,
    solve_timetable,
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


def test_preflight_catches_capacity_and_block_errors() -> None:
    data = SolverInput(
        max_daily_periods=8,
        shift_mode="Normal",
        night_shift_start_period=9,
        classes={
            1: ClassSpec(
                id=1,
                name="12-Bilişim-A",
                shift="Tam Gün",
                daily_hours_matrix={0: 8, 1: 8, 2: 0, 3: 0, 4: 0},
                ibe_days=[2, 3, 4],
            )
        },
        teachers={
            1: TeacherSpec(id=1, full_name="Ahmet Yılmaz", is_active=True, closed_slots={}),
        },
        rooms={1: RoomSpec(id=1, name="Lab 1", closed_slots={})},
        assignments=[
            AssignmentSpec(
                id=10,
                class_id=1,
                subject_id=1,
                subject_name="Web Programlama",
                short_code="WTP",
                weekly_hours=10,
                block_pattern="10",
                members=[GroupMemberSpec(1, "Ahmet Yılmaz", 1, "Lab 1", "Grup 1")],
            ),
            AssignmentSpec(
                id=11,
                class_id=1,
                subject_id=2,
                subject_name="Matematik",
                short_code="MAT",
                weekly_hours=8,
                block_pattern="2+2+2+2",
                members=[GroupMemberSpec(1, "Ahmet Yılmaz", 1, "Lab 1", "Tam")],
            ),
        ],
    )
    res = run_preflight_check(data)
    assert res.ok is False
    codes = {i.code for i in res.issues}
    assert "CLASS_OVER_CAPACITY" in codes
    assert "BLOCK_TOO_LARGE" in codes


def test_pure_solver_handles_mtal_groups_ibe_and_12h_day() -> None:
    data = SolverInput(
        max_daily_periods=12,
        shift_mode="Normal",
        night_shift_start_period=9,
        classes={
            1: ClassSpec(
                id=1,
                name="10-Bilişim-A",
                shift="Tam Gün",
                daily_hours_matrix={0: 8, 1: 8, 2: 12, 3: 8, 4: 8},
                ibe_days=[],
            ),
            2: ClassSpec(
                id=2,
                name="12-Bilişim-A",
                shift="Tam Gün",
                daily_hours_matrix={0: 8, 1: 8, 2: 0, 3: 0, 4: 0},
                ibe_days=[2, 3, 4],
            ),
        },
        teachers={
            1: TeacherSpec(id=1, full_name="Ahmet Yılmaz", is_active=True, closed_slots={}),
            2: TeacherSpec(id=2, full_name="Zeynep Aksoy", is_active=True, closed_slots={}),
        },
        rooms={
            1: RoomSpec(id=1, name="Lab 1", closed_slots={}),
            2: RoomSpec(id=2, name="Lab 2", closed_slots={}),
        },
        assignments=[
            AssignmentSpec(
                id=1,
                class_id=1,
                subject_id=1,
                subject_name="Nesne Tabanlı Programlama",
                short_code="NTP",
                weekly_hours=10,
                block_pattern="10",
                members=[
                    GroupMemberSpec(1, "Ahmet Yılmaz", 1, "Lab 1", "Grup 1"),
                    GroupMemberSpec(2, "Zeynep Aksoy", 2, "Lab 2", "Grup 2"),
                ],
            ),
            AssignmentSpec(
                id=2,
                class_id=2,
                subject_id=2,
                subject_name="Web Tasarımı",
                short_code="WTP",
                weekly_hours=8,
                block_pattern="4+4",
                members=[
                    GroupMemberSpec(1, "Ahmet Yılmaz", 1, "Lab 1", "Grup 1"),
                    GroupMemberSpec(2, "Zeynep Aksoy", 2, "Lab 2", "Grup 2"),
                ],
            ),
        ],
    )

    result = solve_timetable(data)
    assert result.status in ("optimal", "feasible")
    assert len(result.slots) == 18

    # 10 saatlik blok mutlaka Çarşamba (day=2) gününe yerleşmeli
    ntp_days = {s.day for s in result.slots if s.assignment_id == 1}
    assert ntp_days == {2}

    # 12. sınıf staj günlerine (2,3,4) kesinlikle ders yazılmamalı
    wtp_days = {s.day for s in result.slots if s.assignment_id == 2}
    assert wtp_days.issubset({0, 1})


def test_api_solve_move_lock_and_compare(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    v2 = next(v for v in versions if v["status"] == "active")

    # Ön kontrol
    pre = client.post(
        f"/api/timetable/preflight?term_id={term['id']}&program_version_id={v2['id']}"
    )
    assert pre.status_code == 200
    assert pre.json()["ok"] is True

    # OR-Tools ile dağıtım
    solve_res = client.post(
        "/api/timetable/solve",
        json={
            "term_id": term["id"],
            "program_version_id": v2["id"],
            "preserve_existing": False,
        },
    )
    assert solve_res.status_code == 200
    body = solve_res.json()
    assert body["status"] in ("optimal", "feasible")
    slots = body["slots"]
    assert len(slots) == 37  # 4+5+10+10+8 = 37 saat

    # Öğretmen ve sınıf çakışması sıfır olmalı
    teacher_busy: dict[tuple[int, int, int], int] = defaultdict(int)
    for s in slots:
        for t in s["teachers"]:
            teacher_busy[(t["teacher_id"], s["day"], s["period"])] += 1
    assert all(count == 1 for count in teacher_busy.values())

    # İlk slotu kilitle
    first_slot = slots[0]
    lock_res = client.post(f"/api/timetable/slots/{first_slot['id']}/toggle-lock")
    assert lock_res.status_code == 200
    assert lock_res.json()["is_locked"] is True

    # Kilitli slotu taşırken reddetmeli
    move_locked = client.post(
        "/api/timetable/move",
        json={
            "term_id": term["id"],
            "program_version_id": v2["id"],
            "slot_id": first_slot["id"],
            "target_day": 4,
            "target_period": 8,
        },
    )
    assert move_locked.status_code == 400

    # Kısmi yeniden dağıtım (preserve_existing=True) kilitli dersi korumalı
    re_solve = client.post(
        "/api/timetable/solve",
        json={
            "term_id": term["id"],
            "program_version_id": v2["id"],
            "preserve_existing": True,
        },
    )
    assert re_solve.status_code == 200
    re_slots = re_solve.json()["slots"]
    assert any(
        s["assignment_id"] == first_slot["assignment_id"]
        and s["day"] == first_slot["day"]
        and s["period"] == first_slot["period"]
        and s["is_locked"] is True
        for s in re_slots
    )

    # Sürüm kıyaslama (v1 boş, v2 dolu)
    v1 = next(v for v in versions if v["id"] != v2["id"])
    cmp_res = client.get(
        f"/api/timetable/compare?term_id={term['id']}&version_a_id={v1['id']}&version_b_id={v2['id']}"
    )
    assert cmp_res.status_code == 200
    assert len(cmp_res.json()["changes"]) > 0



def test_solver_minimizes_building_switches():
    # Bir öğretmen 2 saat Ana Bina, 2 saat Atölye Binası dersine giriyor; 2 günlük programda bina geçişi 0 olmalı
    data = SolverInput(
        max_daily_periods=4,
        shift_mode="Normal",
        night_shift_start_period=9,
        classes={
            1: ClassSpec(
                id=1,
                name="10-A",
                shift="Tam Gün",
                daily_hours_matrix={0: 2, 1: 2, 2: 0, 3: 0, 4: 0},
                ibe_days=[],
                building="Ana Bina",
            ),
            2: ClassSpec(
                id=2,
                name="10-B",
                shift="Tam Gün",
                daily_hours_matrix={0: 2, 1: 2, 2: 0, 3: 0, 4: 0},
                ibe_days=[],
                building="Atölye Binası",
            ),
        },
        teachers={
            1: TeacherSpec(id=1, full_name="Öğretmen 1", is_active=True, closed_slots={}),
        },
        rooms={
            1: RoomSpec(id=1, name="D-101", closed_slots={}, building="Ana Bina"),
            2: RoomSpec(id=2, name="Atölye-1", closed_slots={}, building="Atölye Binası"),
        },
        assignments=[
            AssignmentSpec(
                id=1,
                class_id=1,
                subject_id=1,
                subject_name="Kültür",
                short_code="KLT",
                weekly_hours=2,
                block_pattern="2",
                members=[GroupMemberSpec(1, "Öğretmen 1", 1, "D-101", "G1")],
            ),
            AssignmentSpec(
                id=2,
                class_id=2,
                subject_id=2,
                subject_name="Atölye",
                short_code="ATL",
                weekly_hours=2,
                block_pattern="2",
                members=[GroupMemberSpec(1, "Öğretmen 1", 2, "Atölye-1", "G1")],
            ),
        ],
    )
    res = solve_timetable(data)
    assert res.status in ("optimal", "feasible")
    assert res.stats["building_switches"] == 0
