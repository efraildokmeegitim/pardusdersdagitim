from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.engines.bell_engine import (
    compute_live_status,
    expand_daily_events,
    generate_bell_slots,
    resolve_daily_profile,
    shift_bell_slots,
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


def test_generate_bell_slots_with_lunch() -> None:
    slots = generate_bell_slots(
        start_hhmm="08:30",
        period_count=6,
        lesson_min=40,
        break_min=10,
        lunch_after_period=4,
        lunch_min=45,
    )
    assert len(slots) == 6
    assert slots[0]["start"] == "08:30"
    assert slots[0]["end"] == "09:10"
    assert slots[3]["is_lunch_after"] is True
    assert slots[3]["end"] == "11:40"
    # 45 dk öğle arası sonrası 12:25 başlamalı
    assert slots[4]["start"] == "12:25"


def test_resolve_profile_weekend_holiday_and_override() -> None:
    profiles = [
        {"id": 1, "name": "Normal", "weekdays": [0, 1, 2, 3], "is_active": True},
        {"id": 2, "name": "Cuma", "weekdays": [4], "is_active": True},
        {"id": 3, "name": "Sınav", "weekdays": [], "is_active": True},
    ]
    cfg = {"skip_weekends": True, "skip_holidays": True}

    # Cumartesi -> sessiz
    res_sat = resolve_daily_profile(profiles, cfg, "2026-12-05", set())
    assert res_sat["is_silent_day"] is True
    assert res_sat["profile"] is None

    # Cuma -> Cuma profili
    res_fri = resolve_daily_profile(profiles, cfg, "2026-12-04", set())
    assert res_fri["is_silent_day"] is False
    assert res_fri["profile"]["id"] == 2

    # Resmi tatil -> sessiz
    res_hol = resolve_daily_profile(profiles, cfg, "2026-12-03", {"2026-12-03"})
    assert res_hol["is_silent_day"] is True

    # Override aktifken tatilde bile seçili profil döner
    cfg_ov = {
        **cfg,
        "active_override_profile_id": 3,
        "override_date": "2026-12-05",
    }
    res_ov = resolve_daily_profile(profiles, cfg_ov, "2026-12-05", set())
    assert res_ov["is_override"] is True
    assert res_ov["profile"]["id"] == 3


def test_expand_daily_events_and_live_status() -> None:
    prof = {
        "student_bell_offset_min": 2,
        "slots": [
            {
                "period": 1,
                "label": "1. Ders",
                "start": "08:30",
                "end": "09:10",
                "student_bell": True,
                "teacher_bell": True,
                "exit_bell": True,
                "is_lunch_after": False,
            },
            {
                "period": 2,
                "label": "2. Ders",
                "start": "09:20",
                "end": "10:00",
                "student_bell": True,
                "teacher_bell": True,
                "exit_bell": True,
                "is_lunch_after": False,
            },
        ],
    }
    anns = [
        {
            "title": "Bayrak Töreni",
            "time_hhmm": "08:20",
            "weekdays": [0],
            "specific_date": None,
            "sound_key": "builtin:anthem_fanfare",
            "tts_text": "Tören başlıyor.",
            "is_active": True,
        }
    ]
    # 2026-12-07 Pazartesi (weekday=0)
    events = expand_daily_events(prof, {}, anns, "2026-12-07")
    assert events[0]["time"] == "08:20"
    assert events[0]["event_type"] == "announcement"
    assert events[1]["time"] == "08:28"
    assert events[1]["event_type"] == "student"

    status_lesson = compute_live_status(
        events, prof["slots"], "08:50:00", False, None, False
    )
    assert status_lesson["phase"] == "in_lesson"
    assert status_lesson["current_period"] == 1
    assert status_lesson["progress_pct"] == 50

    status_break = compute_live_status(
        events, prof["slots"], "09:15:00", False, None, False
    )
    assert status_break["phase"] == "in_break"


def test_bell_api_end_to_end(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    term_id = term["id"]

    # Overview varsayılan 4 profili ve 7 günlük programı otomatik oluşturmalı
    ov = client.get(f"/api/bell/overview?term_id={term_id}&target_date=2026-12-07")
    assert ov.status_code == 200
    data = ov.json()
    assert len(data["profiles"]) == 4
    assert len(data["day_schedules"]) == 7
    assert data["active_day_name"] == "Pazartesi"
    assert len(data["today_schedule"]) > 0
    assert len(data["sounds"]) >= 8

    # Günlük program düzenleme, kaydırma ve diğer günlere kopyalama
    mon_slots = generate_bell_slots("09:00", 5, 40, 10, None, 0)
    upd_mon = client.put(
        f"/api/bell/days/0?term_id={term_id}",
        json={"label": "Pazartesi Kış", "is_enabled": True, "slots": mon_slots},
    )
    assert upd_mon.status_code == 200
    assert upd_mon.json()["slots"][0]["start"] == "09:00"

    shifted = client.post(
        f"/api/bell/days/0/shift?term_id={term_id}",
        json={"delta_minutes": 15},
    )
    assert shifted.status_code == 200
    assert shifted.json()["slots"][0]["start"] == "09:15"

    copied = client.post(
        f"/api/bell/days/0/copy?term_id={term_id}",
        json={"target_weekdays": [1, 2, 5], "copy_enabled": True},
    )
    assert copied.status_code == 200
    days_after = {d["weekday"]: d for d in copied.json()}
    assert days_after[1]["slots"][0]["start"] == "09:15"
    assert days_after[2]["slots"][0]["start"] == "09:15"
    # Cumartesi (5) artık açık ve Pazartesi saatlerini almış olmalı
    assert days_after[5]["is_enabled"] is True
    assert days_after[5]["slots"][0]["start"] == "09:15"

    # Kiosk Cumartesi DYK gününü de göstermeli (2026-12-05 Cumartesi)
    kiosk_sat = client.get("/api/kiosk/board?date=2026-12-05")
    assert kiosk_sat.status_code == 200
    assert len(kiosk_sat.json()["bell_events"]) > 0

    # Yeni profil oluştur & okul ayarlarına aktar
    created_prof = client.post(
        f"/api/bell/profiles?term_id={term_id}",
        json={
            "name": "Ramazan Programı",
            "profile_type": "ramadan",
            "weekdays": [],
            "is_active": True,
            "student_bell_offset_min": 2,
            "slots": generate_bell_slots("08:30", 6, 35, 10, None, 0),
        },
    )
    assert created_prof.status_code == 200
    prof_id = created_prof.json()["id"]

    sync_res = client.post(f"/api/bell/profiles/{prof_id}/sync-school")
    assert sync_res.status_code == 200
    assert sync_res.json()["synced"] is True

    # Anons oluştur
    ann_res = client.post(
        f"/api/bell/announcements?term_id={term_id}",
        json={
            "title": "İstiklal Marşı",
            "time_hhmm": "08:25",
            "weekdays": [0],
            "specific_date": None,
            "sound_key": "builtin:anthem_fanfare",
            "tts_text": "Dikkat!",
            "is_active": True,
        },
    )
    assert ann_res.status_code == 200

    # Manuel zil tetikle ve günlüğü kontrol et
    trig = client.post(
        f"/api/bell/trigger?term_id={term_id}",
        json={
            "event_type": "manual",
            "label": "Test Zili",
            "sound_key": "builtin:westminster",
            "profile_name": "Normal",
            "source": "manual",
        },
    )
    assert trig.status_code == 200

    logs = client.get(f"/api/bell/logs?term_id={term_id}").json()
    assert len(logs) >= 1
    assert logs[0]["label"] == "Test Zili"

    # Kiosk panosu yeni zil alanlarını içermeli
    kiosk = client.get("/api/kiosk/board?date=2026-12-07")
    assert kiosk.status_code == 200
    kdata = kiosk.json()
    assert kdata["active_bell_profile"] == "Pazartesi Kış"
    assert len(kdata["bell_events"]) > 0


def test_shift_and_resolve_day_schedules() -> None:
    slots = generate_bell_slots("08:30", 2, 40, 10, None, 0)
    shifted = shift_bell_slots(slots, -10)
    assert shifted[0]["start"] == "08:20"
    assert shifted[0]["end"] == "09:00"

    day_schedules = [
        {"weekday": 0, "label": "Pzt", "is_enabled": True, "slots": shifted},
        {"weekday": 2, "label": "Çar", "is_enabled": False, "slots": []},
        {"weekday": 5, "label": "Cmt DYK", "is_enabled": True, "slots": slots},
    ]
    res_sat = resolve_daily_profile([], {}, "2026-12-05", set(), day_schedules=day_schedules)
    assert res_sat["is_silent_day"] is False
    assert res_sat["profile"]["label"] == "Cmt DYK"

    res_wed = resolve_daily_profile([], {}, "2026-12-09", set(), day_schedules=day_schedules)
    assert res_wed["is_silent_day"] is True


def test_seed_bell_demo_endpoint(client: TestClient) -> None:
    term = client.post("/api/terms/seed-demo").json()
    term_id = term["id"]

    res = client.post(f"/api/bell/seed-demo?term_id={term_id}&reset=true")
    assert res.status_code == 200
    assert res.json()["seeded"] is True

    ov = client.get(f"/api/bell/overview?term_id={term_id}&target_date=2026-12-09").json()
    assert len(ov["day_schedules"]) == 7
    wed = next(d for d in ov["day_schedules"] if d["weekday"] == 2)
    assert len(wed["slots"]) == 9
    assert len(ov["announcements"]) == 4
    assert len(ov["recent_logs"]) >= 3
