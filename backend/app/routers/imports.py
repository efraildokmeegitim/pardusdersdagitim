from io import BytesIO
from typing import Literal
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core import ClassRoom, Teacher
from app.routers.terms import ensure_term_writable
from app.schemas.definitions import ExcelImportResult

router = APIRouter(prefix="/api/import", tags=["Excel İçe Aktarım"])


@router.get("/template/{entity}")
def download_template(entity: Literal["teachers", "classes"]) -> StreamingResponse:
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
    else:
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
