from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.ekders_calc import (
    CommissionEntry,
    DailySlotEntry,
    LeaveEntry,
    LegislationParams,
    TeacherEkDersInput,
    calculate_teacher_monthly_ekders,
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


def _one_week_slots(daytime_per_day: int, night_per_day: int = 0) -> dict[str, list[DailySlotEntry]]:
    # 2026-11-02 (Pzt) .. 2026-11-06 (Cum)
    out: dict[str, list[DailySlotEntry]] = {}
    for d in range(2, 7):
        d_str = f"2026-11-{d:02d}"
        entries = [DailySlotEntry(period=p, is_night_shift=False) for p in range(1, daytime_per_day + 1)]
        entries += [
            DailySlotEntry(period=daytime_per_day + p, is_night_shift=True)
            for p in range(1, night_per_day + 1)
        ]
        out[d_str] = entries
    return out


def test_mtal_chief_prep_excludes_chief_and_coord_and_yl_only_on_actual() -> None:
    params = LegislationParams()
    # 1 hafta: 2026-11-02..06, günde 6 saat gündüz = 30 saat fiili ders
    # Maaş karşılığı 20 -> 10 saat 101 ek ders; Hazırlık 30 // 10 = 3 saat (şeflik 10 ve koord 8 dahil edilmez!)
    # YL (%7) yalnızca fiili ek ders (10 saat) üzerinden hesaplanır; nöbet(3), hazırlık(3), şeflik(10), koord(8) hariç!
    t = TeacherEkDersInput(
        teacher_id=1,
        full_name="Ahmet Yılmaz",
        cadre_type="Atölye/Lab",
        education_level="Yüksek Lisans",
        salary_hours=20,
        max_ekders=24,
        chief_type="Alan Şefi",
        coordinator_hours=8,
        coordinator_days={3, 4},
        has_class_guidance=False,
        has_club=False,
        dyk_hours=0,
        exercise_hours=0,
        start_date="2026-11-02",
        end_date="2026-11-06",
        slots_by_date=_one_week_slots(6),
        duty_dates={"2026-11-02"},
    )
    res = calculate_teacher_monthly_ekders(t, 2026, 11, params)
    assert res.gunduz_101 == 10
    assert res.hazirlik_planlama == 3
    assert res.seflik == 10
    assert res.koordinatorluk == 8
    assert res.nobet == 3
    assert res.yl_dr_bonus_pct == 7
    assert res.yl_dr_esas_saat == 10


def test_guidance_club_overlap_and_btr_fixed_18h() -> None:
    params = LegislationParams()
    # Hem rehberlik hem kulüp -> 4 değil 2 saat
    t1 = TeacherEkDersInput(
        teacher_id=1,
        full_name="Elif Kara",
        cadre_type="Genel Bilgi",
        education_level="Doktora",
        salary_hours=15,
        max_ekders=15,
        chief_type="Yok",
        coordinator_hours=0,
        coordinator_days=set(),
        has_class_guidance=True,
        has_club=True,
        dyk_hours=0,
        exercise_hours=0,
        start_date="2026-11-02",
        end_date="2026-11-06",
        slots_by_date=_one_week_slots(4),  # 20 saat -> 5 saat 101
    )
    r1 = calculate_teacher_monthly_ekders(t1, 2026, 11, params)
    assert r1.rehberlik_kulup == 2
    assert r1.yl_dr_bonus_pct == 20
    assert r1.yl_dr_esas_saat == 5

    # BTR sabit 18 saat (tam hafta = 18 saat)
    t2 = TeacherEkDersInput(
        teacher_id=2,
        full_name="Caner Öztürk",
        cadre_type="BTR",
        education_level="Lisans",
        salary_hours=15,
        max_ekders=18,
        chief_type="Yok",
        coordinator_hours=0,
        coordinator_days=set(),
        has_class_guidance=False,
        has_club=False,
        dyk_hours=0,
        exercise_hours=0,
        start_date="2026-11-02",
        end_date="2026-11-06",
    )
    r2 = calculate_teacher_monthly_ekders(t2, 2026, 11, params)
    assert r2.btr_rehber_sabit == 18
    assert r2.total_hours == 18


def test_hourly_leave_deduction_commission_and_paid_sgk() -> None:
    params = LegislationParams()
    # Ücretli öğretmen: 2026-11-02..06 arası günde 5 saat = 25 saat; 2 saatlik sevk -> 23 saat
    # + 1 sınav komisyonu (5 saat) = 28 saat; SGK = ceil(28 / 7.5) = 4 gün
    t = TeacherEkDersInput(
        teacher_id=3,
        full_name="Selin Yıldız",
        cadre_type="Ücretli",
        education_level="Lisans",
        salary_hours=0,
        max_ekders=30,
        chief_type="Yok",
        coordinator_hours=0,
        coordinator_days=set(),
        has_class_guidance=False,
        has_club=False,
        dyk_hours=0,
        exercise_hours=0,
        slots_by_date=_one_week_slots(5),
        leaves=[
            LeaveEntry(
                start_date="2026-11-03",
                end_date="2026-11-03",
                start_period=1,
                end_period=2,
            )
        ],
        commissions=[CommissionEntry(exam_date="2026-11-05", hours=5)],
    )
    res = calculate_teacher_monthly_ekders(t, 2026, 11, params)
    assert res.gunduz_101 == 23
    assert res.sinav_gorevi == 5
    assert res.sgk_days == 4


def test_ekders_api_calculate_and_override(client: TestClient) -> None:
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

    calc_res = client.post(
        "/api/ekders/calculate",
        json={"term_id": term["id"], "year": 2026, "month": 11},
    )
    assert calc_res.status_code == 200
    rows = calc_res.json()
    assert len(rows) == 10

    first_row = rows[0]
    ovr = client.put(
        f"/api/ekders/monthly/{first_row['id']}/override",
        json={"field": "egzersiz", "value": 6},
    )
    assert ovr.status_code == 200
    assert ovr.json()["egzersiz"] == 6
    assert ovr.json()["manual_overrides"]["egzersiz"] == 6
