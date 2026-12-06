from io import BytesIO
from pathlib import Path
import tempfile
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from app.database import get_db
from app.importers.bilsa_pdf_importer import import_bilsa_pdfs
from app.importers.tabular_importer import run_smart_import
from app.models.core import ClassRoom, Teacher
from app.routers.terms import ensure_term_writable
from app.schemas.definitions import (
    BilsaImportResult,
    ExcelImportResult,
    SmartImportResult,
)

router = APIRouter(prefix="/api/import", tags=["Veri İçe Aktarım"])


@router.get("/template/{entity}")
def download_template(
    entity: Literal["teachers", "classes", "subjects", "exam_students"],
) -> StreamingResponse:
    wb = Workbook()
    ws = wb.active
    assert ws is not None

    if entity == "teachers":
        ws.title = "Öğretmenler"
        ws.append(
            [
                "Ad Soyad",
                "Branş",
                "Kadro Türü",
                "Eğitim Durumu",
                "Maaş Karşılığı",
                "Max Ek Ders",
                "Şeflik",
                "Nöbet Muaf (E/H)",
            ]
        )
        ws.append(
            [
                "Ahmet Yılmaz",
                "Bilişim Teknolojileri",
                "Atölye/Lab",
                "Yüksek Lisans",
                20,
                24,
                "Alan Şefi",
                "H",
            ]
        )
        filename = "ogretmen_sablonu.xlsx"
    elif entity == "classes":
        ws.title = "Sınıflar"
        ws.append(
            [
                "Şube Adı",
                "Sınıf Seviyesi",
                "Devre",
                "Pzt Saat",
                "Sal Saat",
                "Çar Saat",
                "Per Saat",
                "Cum Saat",
                "Staj Günleri (0-4)",
            ]
        )
        ws.append(["10-Bilişim-A", 10, "Tam Gün", 8, 8, 12, 8, 8, ""])
        ws.append(["12-Bilişim-A", 12, "Tam Gün", 8, 8, 0, 0, 0, "2,3,4"])
        filename = "sinif_sablonu.xlsx"
    elif entity == "subjects":
        ws.title = "Dersler"
        ws.append(
            [
                "Ders Adı",
                "Kısa Kod",
                "Haftalık Saat",
                "Blok Dağılım",
                "Atölye/Grup (E/H)",
                "Derslik Türü",
            ]
        )
        ws.append(["Türk Dili ve Edebiyatı", "TDE", 5, "2+2+1", "H", "Normal"])
        ws.append(["Nesne Tabanlı Programlama", "NTP", 6, "3+3", "E", "Atölye"])
        filename = "ders_sablonu.xlsx"
    else:
        ws.title = "Sınav Öğrencileri"
        ws.append(["Okul No", "Adı Soyadı", "Sınıf/Şube", "Sınıf Seviyesi"])
        ws.append(["1042", "Zeynep Demir", "9/A", 9])
        ws.append(["2115", "Mehmet Kaya", "10/B", 10])
        filename = "ogrenci_sablonu.xlsx"

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/teachers", response_model=ExcelImportResult)
async def import_teachers(
    term_id: int = Query(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> ExcelImportResult:
    ensure_term_writable(db, term_id)
    content = await file.read()
    try:
        wb = load_workbook(filename=BytesIO(content), data_only=True)
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Geçersiz Excel dosyası: {exc}"
        ) from exc

    ws = wb.active
    assert ws is not None
    created = 0
    skipped = 0
    errors: list[str] = []

    for idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        if not row or not row[0]:
            skipped += 1
            continue
        try:
            full_name = str(row[0]).strip()
            branch = str(row[1]).strip() if len(row) > 1 and row[1] else "Genel"
            cadre = str(row[2]).strip() if len(row) > 2 and row[2] else "Genel Bilgi"
            edu = str(row[3]).strip() if len(row) > 3 and row[3] else "Lisans"
            salary_hours = int(row[4]) if len(row) > 4 and row[4] is not None else 15
            max_ekders = int(row[5]) if len(row) > 5 and row[5] is not None else 15
            chief = str(row[6]).strip() if len(row) > 6 and row[6] else "Yok"
            exempt_raw = str(row[7]).strip().upper() if len(row) > 7 and row[7] else "H"
            duty_exempt = exempt_raw in {"E", "EVET", "1", "TRUE"}

            db.add(
                Teacher(
                    term_id=term_id,
                    full_name=full_name,
                    branch=branch,
                    cadre_type=cadre,
                    education_level=edu,
                    salary_hours=salary_hours,
                    max_ekders=max_ekders,
                    chief_type=chief,
                    duty_exempt=duty_exempt,
                )
            )
            created += 1
        except Exception as exc:
            errors.append(f"Satır {idx}: {exc}")

    db.commit()
    return ExcelImportResult(created=created, skipped=skipped, errors=errors)


@router.post("/smart", response_model=SmartImportResult)
async def smart_import_endpoint(
    entity: Literal["teachers", "classes", "subjects", "exam_students"] = Query(...),
    term_id: int = Query(...),
    exam_id: int | None = Query(None),
    source_preset: Literal["excel", "mebbis", "eokul"] = Query("excel"),
    duplicate_mode: Literal["skip", "update"] = Query("skip"),
    dry_run: bool = Query(False),
    include_tc_no: bool = Query(False),
    pasted_text: str | None = Form(None),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
) -> SmartImportResult:
    _ = source_preset  # Kaynak türü UI/denetim bağlamı için saklanır
    if not dry_run:
        ensure_term_writable(db, term_id)

    content: bytes | None = None
    filename: str | None = None
    if file is not None:
        content = await file.read()
        filename = file.filename

    try:
        result = run_smart_import(
            db,
            entity=entity,
            term_id=term_id,
            exam_id=exam_id,
            duplicate_mode=duplicate_mode,
            dry_run=dry_run,
            include_tc_no=include_tc_no,
            content=content,
            filename=filename,
            pasted_text=pasted_text,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return SmartImportResult(**result)


@router.post("/bilsa-pdf", response_model=BilsaImportResult)
async def import_bilsa_pdf_endpoint(
    term_name: str = Form("2026-2027 1. Dönem (Bilsa İçe Aktarım)"),
    school_name: str = Form("Örnek Mesleki ve Teknik Anadolu Lisesi"),
    ogretmen_sinif_listesi: UploadFile | None = File(None),
    ogretmen_el_programi: UploadFile | None = File(None),
    sinif_el_programi: UploadFile | None = File(None),
    ogretmen_nobet_listesi: UploadFile | None = File(None),
    db: Session = Depends(get_db),
) -> BilsaImportResult:
    uploads = {
        "OgretmenSinifListesi.pdf": ogretmen_sinif_listesi,
        "OgretmenElProgrami.pdf": ogretmen_el_programi,
        "SinifElProgrami.pdf": sinif_el_programi,
        "OgretmenNobetListesi.pdf": ogretmen_nobet_listesi,
    }
    if all(f is None for f in uploads.values()):
        raise HTTPException(
            status_code=400,
            detail="En az bir Bilsa/Progmatic PDF belgesi yüklemelisiniz.",
        )

    with tempfile.TemporaryDirectory(prefix="pars_bilsa_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        saved: dict[str, Path | None] = {}
        for fname, up in uploads.items():
            if up is None:
                saved[fname] = None
                continue
            dest = tmp_path / fname
            dest.write_bytes(await up.read())
            saved[fname] = dest

        try:
            summary = import_bilsa_pdfs(
                db,
                term_name=term_name.strip() or "2026-2027 1. Dönem (Bilsa İçe Aktarım)",
                school_name=school_name.strip() or "Örnek Mesleki ve Teknik Anadolu Lisesi",
                sinif_list_pdf=saved["OgretmenSinifListesi.pdf"],
                ogretmen_prog_pdf=saved["OgretmenElProgrami.pdf"],
                sinif_prog_pdf=saved["SinifElProgrami.pdf"],
                nobet_pdf=saved["OgretmenNobetListesi.pdf"],
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Bilsa PDF içe aktarma hatası: {exc}",
            ) from exc

    return BilsaImportResult(**summary)


@router.post("/classes", response_model=ExcelImportResult)
async def import_classes(
    term_id: int = Query(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> ExcelImportResult:
    ensure_term_writable(db, term_id)
    content = await file.read()
    try:
        wb = load_workbook(filename=BytesIO(content), data_only=True)
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"Geçersiz Excel dosyası: {exc}"
        ) from exc

    ws = wb.active
    assert ws is not None
    created = 0
    skipped = 0
    errors: list[str] = []

    for idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        if not row or not row[0]:
            skipped += 1
            continue
        try:
            name = str(row[0]).strip()
            grade_level = int(row[1]) if len(row) > 1 and row[1] is not None else 9
            shift = str(row[2]).strip() if len(row) > 2 and row[2] else "Tam Gün"
            matrix = {
                "0": int(row[3]) if len(row) > 3 and row[3] is not None else 8,
                "1": int(row[4]) if len(row) > 4 and row[4] is not None else 8,
                "2": int(row[5]) if len(row) > 5 and row[5] is not None else 8,
                "3": int(row[6]) if len(row) > 6 and row[6] is not None else 8,
                "4": int(row[7]) if len(row) > 7 and row[7] is not None else 8,
            }
            ibe_raw = str(row[8]).strip() if len(row) > 8 and row[8] is not None else ""
            ibe_days = [
                int(part.strip())
                for part in ibe_raw.split(",")
                if part.strip().isdigit()
            ]

            db.add(
                ClassRoom(
                    term_id=term_id,
                    name=name,
                    grade_level=grade_level,
                    shift=shift,
                    daily_hours_matrix=matrix,
                    ibe_days=ibe_days,
                )
            )
            created += 1
        except Exception as exc:
            errors.append(f"Satır {idx}: {exc}")

    db.commit()
    return ExcelImportResult(created=created, skipped=skipped, errors=errors)


@router.post("/smart", response_model=SmartImportResult)
async def smart_import_endpoint(
    entity: Literal["teachers", "classes", "subjects", "exam_students"] = Query(...),
    term_id: int = Query(...),
    exam_id: int | None = Query(None),
    source_preset: Literal["excel", "mebbis", "eokul"] = Query("excel"),
    duplicate_mode: Literal["skip", "update"] = Query("skip"),
    dry_run: bool = Query(False),
    include_tc_no: bool = Query(False),
    pasted_text: str | None = Form(None),
    file: UploadFile | None = File(None),
    db: Session = Depends(get_db),
) -> SmartImportResult:
    _ = source_preset  # Kaynak türü UI/denetim bağlamı için saklanır
    if not dry_run:
        ensure_term_writable(db, term_id)

    content: bytes | None = None
    filename: str | None = None
    if file is not None:
        content = await file.read()
        filename = file.filename

    try:
        result = run_smart_import(
            db,
            entity=entity,
            term_id=term_id,
            exam_id=exam_id,
            duplicate_mode=duplicate_mode,
            dry_run=dry_run,
            include_tc_no=include_tc_no,
            content=content,
            filename=filename,
            pasted_text=pasted_text,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return SmartImportResult(**result)


@router.post("/bilsa-pdf", response_model=BilsaImportResult)
async def import_bilsa_pdf_endpoint(
    term_name: str = Form("2026-2027 1. Dönem (Bilsa İçe Aktarım)"),
    school_name: str = Form("Örnek Mesleki ve Teknik Anadolu Lisesi"),
    ogretmen_sinif_listesi: UploadFile | None = File(None),
    ogretmen_el_programi: UploadFile | None = File(None),
    sinif_el_programi: UploadFile | None = File(None),
    ogretmen_nobet_listesi: UploadFile | None = File(None),
    db: Session = Depends(get_db),
) -> BilsaImportResult:
    uploads = {
        "OgretmenSinifListesi.pdf": ogretmen_sinif_listesi,
        "OgretmenElProgrami.pdf": ogretmen_el_programi,
        "SinifElProgrami.pdf": sinif_el_programi,
        "OgretmenNobetListesi.pdf": ogretmen_nobet_listesi,
    }
    if all(f is None for f in uploads.values()):
        raise HTTPException(
            status_code=400,
            detail="En az bir Bilsa/Progmatic PDF belgesi yüklemelisiniz.",
        )

    with tempfile.TemporaryDirectory(prefix="pars_bilsa_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        saved: dict[str, Path | None] = {}
        for fname, up in uploads.items():
            if up is None:
                saved[fname] = None
                continue
            dest = tmp_path / fname
            dest.write_bytes(await up.read())
            saved[fname] = dest

        try:
            summary = import_bilsa_pdfs(
                db,
                term_name=term_name.strip() or "2026-2027 1. Dönem (Bilsa İçe Aktarım)",
                school_name=school_name.strip() or "Örnek Mesleki ve Teknik Anadolu Lisesi",
                sinif_list_pdf=saved["OgretmenSinifListesi.pdf"],
                ogretmen_prog_pdf=saved["OgretmenElProgrami.pdf"],
                sinif_prog_pdf=saved["SinifElProgrami.pdf"],
                nobet_pdf=saved["OgretmenNobetListesi.pdf"],
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Bilsa PDF içe aktarma hatası: {exc}",
            ) from exc

    return BilsaImportResult(**summary)
