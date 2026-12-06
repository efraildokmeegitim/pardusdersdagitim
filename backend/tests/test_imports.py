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


def _create_term(client: TestClient, name: str = "İçe Aktarım Test Dönemi") -> int:
    res = client.post(
        "/api/terms",
        json={
            "name": name,
            "start_date": "2026-09-07",
            "end_date": "2027-01-22",
            "is_active": True,
        },
    )
    assert res.status_code == 201
    return int(res.json()["id"])


def test_smart_import_mebbis_html_xls_teachers_dry_run_and_kvkk(
    client: TestClient,
) -> None:
    term_id = _create_term(client, "MEBBİS Test Dönemi")

    mebbis_html = """
    <html><head><meta charset="utf-8"></head><body>
    <table>
      <tr><td colspan="4">T.C. MİLLÎ EĞİTİM BAKANLIĞI PERSONEL LİSTESİ</td></tr>
      <tr><th>T.C. Kimlik No</th><th>Adı</th><th>Soyadı</th><th>Branşı</th><th>Öğrenim Durumu</th></tr>
      <tr><td>12345678901</td><td>Ayşe</td><td>Kaya</td><td>Bilişim Teknolojileri</td><td>Yüksek Lisans</td></tr>
      <tr><td>98765432109</td><td>Mehmet</td><td>Demir</td><td>Matematik</td><td>Lisans</td></tr>
    </table>
    </body></html>
    """.encode("utf-8")

    # 1. Önizleme (dry_run=true): DB'ye yazmamalı
    dry = client.post(
        f"/api/import/smart?entity=teachers&term_id={term_id}&source_preset=mebbis&dry_run=true",
        files={"file": ("mebbis_personel.xls", mebbis_html, "application/vnd.ms-excel")},
    )
    assert dry.status_code == 200
    d_body = dry.json()
    assert d_body["dry_run"] is True
    assert d_body["source_format"] == "html_xls"
    assert d_body["created"] == 2
    assert len(d_body["preview_rows"]) == 2
    assert client.get(f"/api/teachers?term_id={term_id}").json() == []

    # 2. Gerçek aktarım (include_tc_no=false -> KVKK gereği TC No kaydedilmez)
    real = client.post(
        f"/api/import/smart?entity=teachers&term_id={term_id}&source_preset=mebbis&dry_run=false",
        files={"file": ("mebbis_personel.xls", mebbis_html, "application/vnd.ms-excel")},
    )
    assert real.status_code == 200
    assert real.json()["created"] == 2

    teachers = client.get(f"/api/teachers?term_id={term_id}").json()
    assert len(teachers) == 2
    by_name = {t["full_name"]: t for t in teachers}
    assert by_name["Ayşe Kaya"]["cadre_type"] == "Atölye/Lab"
    assert by_name["Ayşe Kaya"]["salary_hours"] == 20
    assert by_name["Ayşe Kaya"]["education_level"] == "Yüksek Lisans"
    assert by_name["Ayşe Kaya"]["tc_no"] is None
    assert by_name["Mehmet Demir"]["cadre_type"] == "Genel Bilgi"
    assert by_name["Mehmet Demir"]["salary_hours"] == 15

    # 3. duplicate_mode=update ile güncelleme
    updated_csv = "Ad Soyad;Branş;Kadro;Maaş;Max Ek Ders\nMehmet Demir;Matematik;İdareci;6;15\n".encode(
        "utf-8"
    )
    upd = client.post(
        f"/api/import/smart?entity=teachers&term_id={term_id}&duplicate_mode=update",
        files={"file": ("guncelle.csv", updated_csv, "text/csv")},
    )
    assert upd.status_code == 200
    assert upd.json()["updated"] == 1
    teachers_after = {
        t["full_name"]: t
        for t in client.get(f"/api/teachers?term_id={term_id}").json()
    }
    assert teachers_after["Mehmet Demir"]["cadre_type"] == "İdareci"
    assert teachers_after["Mehmet Demir"]["salary_hours"] == 6


def test_smart_import_eokul_classes_subjects_and_exam_students(
    client: TestClient,
) -> None:
    term_id = _create_term(client, "e-Okul Test Dönemi")

    # Öğretmen ekle (rehber öğretmen eşleştirmesi için)
    t_res = client.post(
        "/api/teachers",
        json={"term_id": term_id, "full_name": "Zeynep Aksoy", "branch": "Türk Dili"},
    )
    assert t_res.status_code == 201
    t_id = t_res.json()["id"]

    # 1. e-Okul CSV Sınıf Listesi
    classes_csv = (
        "Sınıf/Şube;Bina;Rehber Öğretmen;Pzt;Sal;Çar;Per;Cum\n"
        "10-Bilişim-A;Ana Bina;Zeynep Aksoy;8;8;10;8;8\n"
        "12-Elektrik-A;Elektrik Bloğu;;8;8;0;0;0\n"
    ).encode("cp1254")
    c_res = client.post(
        f"/api/import/smart?entity=classes&term_id={term_id}&source_preset=eokul",
        files={"file": ("subeler.csv", classes_csv, "text/csv")},
    )
    assert c_res.status_code == 200
    assert c_res.json()["created"] == 2
    classes = {
        c["name"]: c for c in client.get(f"/api/classes?term_id={term_id}").json()
    }
    assert classes["10-Bilişim-A"]["grade_level"] == 10
    assert classes["10-Bilişim-A"]["homeroom_teacher_id"] == t_id
    assert classes["12-Elektrik-A"]["grade_level"] == 12

    # 2. Kopyala-Yapıştır (TSV) Ders Listesi
    pasted_subjects = (
        "Ders Adı\tHaftalık Saat\tAtölye/Grup\n"
        "Türk Dili ve Edebiyatı\t5\tH\n"
        "Robotik Kodlama\t4\tE\n"
    )
    s_res = client.post(
        f"/api/import/smart?entity=subjects&term_id={term_id}",
        data={"pasted_text": pasted_subjects},
    )
    assert s_res.status_code == 200
    assert s_res.json()["created"] == 2
    subjects = {
        s["name"]: s for s in client.get(f"/api/subjects?term_id={term_id}").json()
    }
    assert subjects["Robotik Kodlama"]["is_workshop_group"] is True
    assert subjects["Robotik Kodlama"]["required_room_type"] == "Atölye"

    # 3. e-Okul Öğrenci Listesi -> Ortak Sınav (Kelebek)
    exam_res = client.post(
        "/api/exams",
        json={
            "term_id": term_id,
            "name": "1. Dönem Matematik Ortak Sınavı",
            "exam_date": "2026-11-10",
            "period": 2,
        },
    )
    assert exam_res.status_code == 201
    exam_id = exam_res.json()["id"]

    students_tsv = (
        "Okul No\tAdı Soyadı\tSınıf/Şube\n"
        "101\tAli Yıldız\t9/A\n"
        "205\tElif Şahin\t10/B\n"
    )
    st_res = client.post(
        f"/api/import/smart?entity=exam_students&term_id={term_id}&exam_id={exam_id}&source_preset=eokul",
        data={"pasted_text": students_tsv},
    )
    assert st_res.status_code == 200
    assert st_res.json()["created"] == 2

    detail = client.get(f"/api/exams/{exam_id}/detail").json()
    assert detail["student_count"] == 2


def test_import_templates_all_entities(client: TestClient) -> None:
    for entity in ("teachers", "classes", "subjects", "exam_students"):
        res = client.get(f"/api/import/template/{entity}")
        assert res.status_code == 200
        assert (
            res.headers["content-type"]
            == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        assert len(res.content) > 100


def test_bilsa_pdf_endpoint_requires_file_and_imports_partial(
    client: TestClient, monkeypatch
) -> None:
    # Boş istek 400 dönmeli
    empty_res = client.post(
        "/api/import/bilsa-pdf",
        data={"term_name": "Boş Test", "school_name": "Örnek Lise"},
    )
    assert empty_res.status_code == 400

    # Örnek Bilsa metni ile kısmi (yalnızca OgretmenSinifListesi.pdf) içe aktarım
    sample_sinif_list = (
        "Sıra  Adı  Soyadı  Branş Kodu  Sınıf Öğretmenliği\n"
        "1  Caner  Özkan  ELK  10-ELK-A\n"
        "2  Selin  Aydın  MAT  \n"
    )
    monkeypatch.setattr(
        "app.importers.bilsa_pdf_importer._extract_pdf_text",
        lambda _p: sample_sinif_list,
    )

    res = client.post(
        "/api/import/bilsa-pdf",
        data={
            "term_name": "Bilsa Kısmi Test Dönemi",
            "school_name": "Örnek MTAL",
        },
        files={
            "ogretmen_sinif_listesi": (
                "OgretmenSinifListesi.pdf",
                b"%PDF-1.4 dummy",
                "application/pdf",
            )
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["teachers"] == 2
    assert len(body["warnings"]) == 3
    teachers = client.get(f"/api/teachers?term_id={body['term_id']}").json()
    assert {t["full_name"] for t in teachers} == {"Caner Özkan", "Selin Aydın"}
