from collections.abc import Generator
from io import BytesIO
from pathlib import Path
import sqlite3
import zipfile
import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.services.backup import create_backup, list_backups, restore_backup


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


def test_pdf_excel_and_personal_zip_exports(client: TestClient) -> None:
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
    assert (
        client.post(
            "/api/ekders/calculate",
            json={"term_id": term["id"], "year": 2026, "month": 11},
        ).status_code
        == 200
    )

    pdf_urls = [
        f"/api/reports/timetable/master-pdf?term_id={term['id']}&program_version_id={v2['id']}",
        f"/api/reports/timetable/teacher-handouts-pdf?term_id={term['id']}&program_version_id={v2['id']}&per_page=4",
        f"/api/reports/timetable/door-pdf?term_id={term['id']}&program_version_id={v2['id']}&mode=class",
        f"/api/reports/timetable/door-pdf?term_id={term['id']}&program_version_id={v2['id']}&mode=room",
        f"/api/reports/duty/pdf?term_id={term['id']}&program_version_id={v2['id']}&signature=true",
        f"/api/reports/ekders/pdf?term_id={term['id']}&year=2026&month=11&paid_only=false",
        f"/api/reports/ekders/pdf?term_id={term['id']}&year=2026&month=11&paid_only=true",
    ]
    for url in pdf_urls:
        r = client.get(url)
        assert r.status_code == 200
        assert r.headers["content-type"] == "application/pdf"
        assert r.content.startswith(b"%PDF-")

    # KBS Excel
    kbs = client.get(
        f"/api/reports/ekders/kbs-excel?term_id={term['id']}&year=2026&month=11"
    )
    assert kbs.status_code == 200
    wb = load_workbook(filename=BytesIO(kbs.content))
    assert wb.active is not None
    assert wb.active.max_row > 1

    # Kişiye özel toplu ZIP
    zip_res = client.get(
        f"/api/reports/personal-zip?term_id={term['id']}&program_version_id={v2['id']}&year=2026&month=11"
    )
    assert zip_res.status_code == 200
    assert zip_res.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(BytesIO(zip_res.content)) as zf:
        names = zf.namelist()
        assert len(names) >= 5
        assert all(n.endswith(".pdf") for n in names)


def test_atomic_backup_and_restore(tmp_path: Path) -> None:
    db_file = tmp_path / "test.db"
    backup_dir = tmp_path / "backups"

    conn = sqlite3.connect(str(db_file))
    conn.execute("CREATE TABLE items (name TEXT)")
    conn.execute("INSERT INTO items VALUES ('ilk_kayit')")
    conn.commit()
    conn.close()

    b1 = create_backup(db_file, backup_dir, reason="test")
    assert len(list_backups(backup_dir)) == 1

    # DB'yi değiştir
    conn = sqlite3.connect(str(db_file))
    conn.execute("DELETE FROM items")
    conn.commit()
    conn.close()

    # Geri yükle
    restore_backup(db_file, backup_dir, b1["filename"])
    conn = sqlite3.connect(str(db_file))
    rows = conn.execute("SELECT name FROM items").fetchall()
    conn.close()
    assert rows == [("ilk_kayit",)]
