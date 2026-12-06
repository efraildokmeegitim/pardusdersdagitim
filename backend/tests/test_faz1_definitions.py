from collections.abc import Generator
from io import BytesIO
import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook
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


def test_term_lifecycle_clone_and_readonly_archive(client: TestClient) -> None:

    # Dönem oluştur
    res = client.post(
        "/api/terms",
        json={
            "name": "2026-2027 1. Dönem",
            "start_date": "2026-09-07",
            "end_date": "2027-01-22",
            "is_active": True,
        },
    )
    assert res.status_code == 201
    term1 = res.json()

    # Öğretmen ekle
    t_res = client.post(
        "/api/teachers",
        json={
            "term_id": term1["id"],
            "full_name": "Kemal Demir",
            "branch": "Matematik",
        },
    )
    assert t_res.status_code == 201

    # Önceki dönemden yeni dönem klonla
    clone_res = client.post(
        f"/api/terms/{term1['id']}/clone",
        json={
            "name": "2026-2027 2. Dönem",
            "start_date": "2027-02-08",
            "end_date": "2027-06-18",
        },
    )
    assert clone_res.status_code == 201
    term2 = clone_res.json()
    assert term2["is_active"] is True

    teachers_t2 = client.get(f"/api/teachers?term_id={term2['id']}").json()
    assert len(teachers_t2) == 1
    assert teachers_t2[0]["full_name"] == "Kemal Demir"

    # Eski dönemi arşivle ve salt-okunur korumayı test et
    arch_res = client.post(f"/api/terms/{term1['id']}/archive")
    assert arch_res.status_code == 200
    assert arch_res.json()["is_readonly"] is True

    blocked = client.post(
        "/api/teachers",
        json={
            "term_id": term1["id"],
            "full_name": "Yasak Kayıt",
            "branch": "Fizik",
        },
    )
    assert blocked.status_code == 400


def test_multiple_program_versions_and_midterm_teacher_handover(client: TestClient) -> None:

    seed_res = client.post("/api/terms/seed-demo")
    assert seed_res.status_code == 200
    term = seed_res.json()

    versions = client.get(f"/api/terms/{term['id']}/versions").json()
    assert len(versions) == 2
    v1, v2 = versions[0], versions[1]
    assert v1["status"] == "archived"
    assert v2["status"] == "active"

    # v2'yi klonlayıp 3. Program taslağı oluştur
    v3_res = client.post(
        f"/api/terms/{term['id']}/versions",
        json={
            "name": "3. Program (Aralık Güncellemesi)",
            "effective_from": "2026-12-07",
            "notes": "Yeni öğretmen gelişi",
            "source_version_id": v2["id"],
        },
    )
    assert v3_res.status_code == 201
    v3 = v3_res.json()
    assert v3["status"] == "draft"

    # Yeni öğretmen ekle ve Elif Kara'nın 3. programdaki derslerini devret
    new_teacher = client.post(
        "/api/teachers",
        json={
            "term_id": term["id"],
            "full_name": "Yeni Matematik Öğretmeni",
            "branch": "Matematik",
        },
    ).json()

    teachers = client.get(f"/api/teachers?term_id={term['id']}").json()
    elif_kara = next(t for t in teachers if t["full_name"] == "Elif Kara")

    deact = client.post(
        f"/api/teachers/{elif_kara['id']}/deactivate",
        json={
            "end_date": "2026-12-06",
            "status_note": "İl içi tayin",
            "replacement_teacher_id": new_teacher["id"],
            "program_version_id": v3["id"],
        },
    )
    assert deact.status_code == 200
    assert deact.json()["teacher"]["is_active"] is False
    assert deact.json()["transferred_assignments"] == 1

    # v2'deki atama bozulmamış olmalı, v3'teki atama yeni öğretmene geçmiş olmalı
    assigns_v2 = client.get(
        f"/api/assignments?term_id={term['id']}&program_version_id={v2['id']}"
    ).json()
    assigns_v3 = client.get(
        f"/api/assignments?term_id={term['id']}&program_version_id={v3['id']}"
    ).json()
    v2_teacher_ids = {at["teacher_id"] for a in assigns_v2 for at in a["teachers"]}
    v3_teacher_ids = {at["teacher_id"] for a in assigns_v3 for at in a["teachers"]}
    assert elif_kara["id"] in v2_teacher_ids
    assert elif_kara["id"] not in v3_teacher_ids
    assert new_teacher["id"] in v3_teacher_ids

    # v3'ü yürürlüğe alınca v2 archived ve effective_to == 2026-12-06 olmalı
    act_res = client.post(
        f"/api/terms/{term['id']}/versions/{v3['id']}/activate",
        json={"effective_from": "2026-12-07"},
    )
    assert act_res.status_code == 200
    assert act_res.json()["status"] == "active"

    versions_after = client.get(f"/api/terms/{term['id']}/versions").json()
    v2_after = next(v for v in versions_after if v["id"] == v2["id"])
    assert v2_after["status"] == "archived"
    assert v2_after["effective_to"] == "2026-12-06"


def test_excel_import_teachers_and_classes(client: TestClient) -> None:
    term = client.post(
        "/api/terms",
        json={
            "name": "Excel Test Dönemi",
            "start_date": "2026-09-07",
            "end_date": "2027-01-22",
            "is_active": True,
        },
    ).json()

    wb_t = Workbook()
    ws_t = wb_t.active
    assert ws_t is not None
    ws_t.append(["Ad Soyad", "Branş", "Kadro", "Eğitim", "Maaş", "MaxEk", "Şeflik", "Muaf"])
    ws_t.append(["Ali Veli", "Fizik", "Genel Bilgi", "Lisans", 15, 15, "Yok", "H"])
    buf_t = BytesIO()
    wb_t.save(buf_t)
    buf_t.seek(0)

    res_t = client.post(
        f"/api/import/teachers?term_id={term['id']}",
        files={
            "file": (
                "teachers.xlsx",
                buf_t.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert res_t.status_code == 200
    assert res_t.json()["created"] == 1

    wb_c = Workbook()
    ws_c = wb_c.active
    assert ws_c is not None
    ws_c.append(["Şube", "Seviye", "Devre", "Pzt", "Sal", "Çar", "Per", "Cum", "Staj"])
    ws_c.append(["10-A", 10, "Tam Gün", 8, 8, 12, 8, 8, ""])
    buf_c = BytesIO()
    wb_c.save(buf_c)
    buf_c.seek(0)

    res_c = client.post(
        f"/api/import/classes?term_id={term['id']}",
        files={
            "file": (
                "classes.xlsx",
                buf_c.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert res_c.status_code == 200
    assert res_c.json()["created"] == 1



def test_per_day_bell_schedule_settings(client: TestClient) -> None:
    term = client.post(
        "/api/terms",
        json={
            "name": "2026-2027 Zil Test",
            "start_date": "2026-09-07",
            "end_date": "2027-01-22",
            "is_active": True,
        },
    ).json()

    cur = client.get(f"/api/settings?term_id={term['id']}").json()
    cur["bell_schedule_by_day"] = {
        "0": [{"period": 1, "start": "08:30", "end": "09:10"}],
        "1": [{"period": 1, "start": "08:45", "end": "09:25"}],
        "2": [{"period": 1, "start": "09:00", "end": "09:40"}],
    }
    put_res = client.put(f"/api/settings?term_id={term['id']}", json=cur)
    assert put_res.status_code == 200
    saved = put_res.json()
    assert saved["bell_schedule_by_day"]["1"][0]["start"] == "08:45"
    assert saved["bell_schedule_by_day"]["2"][0]["start"] == "09:00"

    get_res = client.get(f"/api/settings?term_id={term['id']}").json()
    assert get_res["bell_schedule_by_day"]["1"][0]["start"] == "08:45"
    assert get_res["bell_schedule_by_day"]["2"][0]["start"] == "09:00"



def test_tr_holidays_auto_seed_edit_and_delete(client: TestClient) -> None:
    term = client.post(
        "/api/terms",
        json={
            "name": "2026-2027 Tatil Test",
            "start_date": "2026-09-07",
            "end_date": "2027-01-22",
            "is_active": True,
        },
    ).json()

    # Dönem oluşturulurken 29 Ekim ve 1 Ocak otomatik gelmiş olmalı
    events = client.get(f"/api/calendar-events?term_id={term['id']}").json()
    titles = [ev["title"] for ev in events]
    assert "Cumhuriyet Bayramı" in titles
    assert "Yılbaşı" in titles

    # Tekrar seed çağırmak idempotent olmalı
    seeded = client.post(f"/api/calendar-events/seed-tr-holidays?term_id={term['id']}").json()
    assert len(seeded) == len(events)

    # Düzenleme (PUT) ve silme (DELETE)
    target = seeded[0]
    upd = client.put(
        f"/api/calendar-events/{target['id']}",
        json={
            "title": f"{target['title']} (Güncel)",
            "event_type": "İdari İzin",
            "start_date": target["start_date"],
            "end_date": target["end_date"],
            "ekders_effect": "odenecek",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["title"].endswith("(Güncel)")
    assert upd.json()["ekders_effect"] == "odenecek"

    d_res = client.delete(f"/api/calendar-events/{target['id']}")
    assert d_res.status_code == 204
