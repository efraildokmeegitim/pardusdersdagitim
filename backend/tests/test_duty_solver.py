from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.duty_solver import (
    DutyLocationSpec,
    DutySlot,
    DutySolverInput,
    DutyTeacherSpec,
    solve_duty_schedule,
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


def test_duty_solver_respects_exemptions_coordinator_and_teaching_days() -> None:
    locs = [
        DutyLocationSpec(id=1, name="Zemin Kat", shift="Tam Gün", required_teachers=1),
        DutyLocationSpec(id=2, name="1. Kat", shift="Tam Gün", required_teachers=1),
    ]
    teachers = [
        DutyTeacherSpec(
            id=1,
            full_name="Muaf BTR",
            is_active=True,
            duty_exempt=True,
            teaching_days={0, 1, 2, 3, 4},
        ),
        DutyTeacherSpec(
            id=2,
            full_name="Koordinatör Öğretmen",
            is_active=True,
            duty_exempt=False,
            coordinator_days={2, 3},
            teaching_days={0, 1, 4},
        ),
        DutyTeacherSpec(
            id=3,
            full_name="Genel Öğretmen 1",
            is_active=True,
            duty_exempt=False,
            teaching_days={0, 1, 2, 3, 4},
        ),
        DutyTeacherSpec(
            id=4,
            full_name="Genel Öğretmen 2",
            is_active=True,
            duty_exempt=False,
            teaching_days={0, 1, 2, 3, 4},
        ),
        DutyTeacherSpec(
            id=5,
            full_name="Pasif Öğretmen",
            is_active=False,
            duty_exempt=False,
            teaching_days={0, 1, 2, 3, 4},
        ),
    ]

    res = solve_duty_schedule(DutySolverInput(locations=locs, teachers=teachers))
    assert res.status in ("optimal", "feasible")
    assert len(res.assignments) == 10

    for a in res.assignments:
        assert a.teacher_id != 1  # duty_exempt
        assert a.teacher_id != 5  # inactive
        if a.teacher_id == 2:
            assert a.day not in {2, 3}  # coordinator_days


def test_duty_rotation_avoids_same_location() -> None:
    locs = [
        DutyLocationSpec(id=1, name="Zemin", shift="Tam Gün"),
        DutyLocationSpec(id=2, name="Bahçe", shift="Tam Gün"),
    ]
    teachers = [
        DutyTeacherSpec(id=i, full_name=f"Öğretmen {i}", is_active=True, duty_exempt=False)
        for i in range(1, 11)
    ]
    r1 = solve_duty_schedule(DutySolverInput(locations=locs, teachers=teachers))
    assert len(r1.assignments) == 10

    r2 = solve_duty_schedule(
        DutySolverInput(
            locations=locs,
            teachers=teachers,
            previous_rotation_slots=r1.assignments,
        )
    )
    assert len(r2.assignments) == 10

    prev_loc_by_t = {a.teacher_id: a.location_id for a in r1.assignments}
    changed = sum(
        1 for a in r2.assignments if prev_loc_by_t.get(a.teacher_id) != a.location_id
    )
    assert changed > 0


def test_duty_api_solve_and_rotate(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    v2 = next(v for v in versions if v["status"] == "active")

    # Önce ders programını çöz
    solve_tt = client.post(
        "/api/timetable/solve",
        json={"term_id": term["id"], "program_version_id": v2["id"]},
    )
    assert solve_tt.status_code == 200

    # Nöbet dağıt
    duty_res = client.post(
        "/api/duty/solve",
        json={
            "term_id": term["id"],
            "program_version_id": v2["id"],
            "rotation_index": 0,
        },
    )
    assert duty_res.status_code == 200
    body = duty_res.json()
    assert body["status"] in ("optimal", "feasible")
    assert len(body["assignments"]) > 0

    # Rotasyon 1 üret
    rot_res = client.post(
        "/api/duty/rotate",
        json={
            "term_id": term["id"],
            "program_version_id": v2["id"],
            "source_rotation_index": 0,
            "target_rotation_index": 1,
        },
    )
    assert rot_res.status_code == 200
    assert len(rot_res.json()["assignments"]) > 0



def test_duty_solver_prefers_teaching_building():
    # Öğretmen 1 sadece Pazartesi A Blok'ta, Öğretmen 2 sadece Pazartesi Ana Bina'da derse giriyor.
    # Nöbet yerleri de Ana Bina ve A Blok olarak tanımlanmış; OR-Tools her öğretmeni kendi ders binasına atamalı.
    inp = DutySolverInput(
        locations=[
            DutyLocationSpec(id=1, name="Ana Bina Giriş", shift="Tam Gün", required_teachers=1, building="Ana Bina"),
            DutyLocationSpec(id=2, name="A Blok Atölye", shift="Tam Gün", required_teachers=1, building="A Blok"),
        ],
        teachers=[
            DutyTeacherSpec(
                id=1,
                full_name="Öğretmen A",
                is_active=True,
                duty_exempt=False,
                teaching_days={0},
                teaching_buildings_by_day={0: {"A Blok"}},
            ),
            DutyTeacherSpec(
                id=2,
                full_name="Öğretmen Ana",
                is_active=True,
                duty_exempt=False,
                teaching_days={0},
                teaching_buildings_by_day={0: {"Ana Bina"}},
            ),
        ],
    )
    res = solve_duty_schedule(inp)
    assert res.status in ("optimal", "feasible")
    day0 = {a.location_id: a.teacher_id for a in res.assignments if a.day == 0}
    assert day0[1] == 2  # Ana Bina -> Öğretmen Ana
    assert day0[2] == 1  # A Blok -> Öğretmen A



def test_duty_manual_assign_candidates_and_clear(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    ver_id = versions[0]["id"]
    locs = client.get(f"/api/duty/locations?term_id={term['id']}").json()
    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    loc_id = locs[0]["id"]
    t_id = teachers[0]["id"]

    # 1. Aday listesini çek
    cand_res = client.get(
        f"/api/duty/candidates?term_id={term['id']}&program_version_id={ver_id}&rotation_index=0&day=0&location_id={loc_id}"
    )
    assert cand_res.status_code == 200
    assert len(cand_res.json()) > 0

    # 2. Manuel nöbet ekle (kilitli)
    assign_res = client.post(
        "/api/duty/schedule/assign",
        json={
            "term_id": term["id"],
            "program_version_id": ver_id,
            "rotation_index": 0,
            "day": 0,
            "location_id": loc_id,
            "teacher_id": t_id,
            "is_locked": True,
            "force": True,
        },
    )
    assert assign_res.status_code == 201
    created = assign_res.json()
    assert created["teacher_id"] == t_id
    assert created["is_locked"] is True

    # 3. Kilitsiz bir nöbet daha ekle (başka öğretmen)
    t2_id = teachers[1]["id"]
    assign2_res = client.post(
        "/api/duty/schedule/assign",
        json={
            "term_id": term["id"],
            "program_version_id": ver_id,
            "rotation_index": 0,
            "day": 1,
            "location_id": loc_id,
            "teacher_id": t2_id,
            "is_locked": False,
            "force": True,
        },
    )
    assert assign2_res.status_code == 201
    created2_id = assign2_res.json()["id"]

    # 4. Kilitsizleri temizle (kilitli olan kalmalı)
    clr_res = client.delete(
        f"/api/duty/schedule?term_id={term['id']}&program_version_id={ver_id}&rotation_index=0&keep_locked=true"
    )
    assert clr_res.status_code == 200
    assert clr_res.json()["deleted"] >= 1

    sched_after = client.get(
        f"/api/duty/schedule?term_id={term['id']}&program_version_id={ver_id}&rotation_index=0"
    ).json()
    ids_after = {item["id"] for item in sched_after}
    assert created["id"] in ids_after
    assert created2_id not in ids_after

    # 5. Tekil silme
    del_res = client.delete(f"/api/duty/schedule/{created['id']}")
    assert del_res.status_code == 204



def test_duty_edit_location_and_assignment(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    ver_id = versions[0]["id"]
    locs = client.get(f"/api/duty/locations?term_id={term['id']}").json()
    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    loc1_id = locs[0]["id"]
    loc2_id = locs[1]["id"]
    t1_id = teachers[0]["id"]
    t2_id = teachers[1]["id"]

    # 1. Nöbet yerini yerinde güncelle
    upd_loc = client.put(
        f"/api/duty/locations/{loc1_id}",
        json={
            "name": "Güncellenmiş Zemin Kat",
            "building": "Ana Bina",
            "shift": "Tam Gün",
            "required_teachers": 2,
            "is_active": True,
        },
    )
    assert upd_loc.status_code == 200
    assert upd_loc.json()["name"] == "Güncellenmiş Zemin Kat"
    assert upd_loc.json()["required_teachers"] == 2

    # 2. Nöbet ata ve yerinde düzenle (gün, yer ve öğretmen değiştir)
    created = client.post(
        "/api/duty/schedule/assign",
        json={
            "term_id": term["id"],
            "program_version_id": ver_id,
            "rotation_index": 0,
            "day": 0,
            "location_id": loc1_id,
            "teacher_id": t1_id,
            "is_locked": True,
            "force": True,
        },
    ).json()

    upd_assign = client.put(
        f"/api/duty/schedule/{created['id']}",
        json={
            "day": 2,
            "location_id": loc2_id,
            "teacher_id": t2_id,
            "is_locked": True,
            "force": True,
        },
    )
    assert upd_assign.status_code == 200
    body = upd_assign.json()
    assert body["id"] == created["id"]
    assert body["day"] == 2
    assert body["location_id"] == loc2_id
    assert body["teacher_id"] == t2_id
