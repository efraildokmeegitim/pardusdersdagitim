from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import BASE_DIR, settings
from app.database import get_db
from app.exporters.excel_exporter import build_ekders_excel, build_kbs_excel
from app.exporters.pdf_exporter import (
    build_door_schedules_pdf,
    build_duty_schedule_pdf,
    build_ekders_pdf,
    build_master_timetable_pdf,
    build_teacher_handouts_pdf,
    build_teacher_personal_zip,
)
from app.models.core import (
    AcademicTerm,
    ClassRoom,
    DutyLocation,
    EkDersMonthly,
    ProgramVersion,
    Room,
    SchoolSettings,
    Teacher,
)
from app.routers.duty import _list_duty_details
from app.routers.ekders import _to_monthly_read
from app.routers.timetable import _list_slot_details
from app.services.backup import create_backup, list_backups, restore_backup

router = APIRouter(prefix="/api", tags=["Raporlama ve Yedekleme"])


def _get_context(db: Session, term_id: int) -> tuple[AcademicTerm, SchoolSettings | None]:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    return term, school


@router.get("/reports/timetable/master-pdf")
def export_master_timetable(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    page_size: Literal["A3", "A4"] = Query(default="A3"),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    ver = db.get(ProgramVersion, program_version_id)
    if not ver:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    classes = [
        {"id": c.id, "name": c.name}
        for c in db.execute(
            select(ClassRoom)
            .where(ClassRoom.term_id == term_id)
            .order_by(ClassRoom.grade_level.asc(), ClassRoom.name.asc())
        )
        .scalars()
        .all()
    ]
    slots = [s.model_dump() for s in _list_slot_details(db, term_id, program_version_id)]
    pdf_bytes = build_master_timetable_pdf(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        version_name=ver.name,
        classes=classes,
        slots=slots,
        max_periods=school.max_daily_periods if school else 12,
        page_size=page_size,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="carsaf_program.pdf"'},
    )


@router.get("/reports/timetable/teacher-handouts-pdf")
def export_teacher_handouts(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    per_page: int = Query(default=2, ge=2, le=4),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    ver = db.get(ProgramVersion, program_version_id)
    if not ver:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    teachers = [
        {"id": t.id, "full_name": t.full_name, "branch": t.branch}
        for t in db.execute(
            select(Teacher)
            .where(Teacher.term_id == term_id, Teacher.is_active.is_(True))
            .order_by(Teacher.full_name.asc())
        )
        .scalars()
        .all()
    ]
    slots = [s.model_dump() for s in _list_slot_details(db, term_id, program_version_id)]
    pdf_bytes = build_teacher_handouts_pdf(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        version_name=ver.name,
        teachers=teachers,
        slots=slots,
        max_periods=school.max_daily_periods if school else 12,
        per_page=per_page,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="ogretmen_el_programlari.pdf"'},
    )


@router.get("/reports/timetable/door-pdf")
def export_door_schedules(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    mode: Literal["class", "room"] = Query(default="class"),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    ver = db.get(ProgramVersion, program_version_id)
    if not ver:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    if mode == "class":
        entities = [
            {"id": c.id, "name": c.name}
            for c in db.execute(
                select(ClassRoom).where(ClassRoom.term_id == term_id).order_by(ClassRoom.name.asc())
            )
            .scalars()
            .all()
        ]
        fname = "sinif_kapi_programlari.pdf"
    else:
        entities = [
            {"id": r.id, "name": r.name}
            for r in db.execute(
                select(Room).where(Room.term_id == term_id).order_by(Room.name.asc())
            )
            .scalars()
            .all()
        ]
        fname = "atolye_kapi_programlari.pdf"

    slots = [s.model_dump() for s in _list_slot_details(db, term_id, program_version_id)]
    pdf_bytes = build_door_schedules_pdf(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        version_name=ver.name,
        entities=entities,
        slots=slots,
        max_periods=school.max_daily_periods if school else 12,
        mode=mode,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.get("/reports/duty/pdf")
def export_duty_pdf(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    rotation_index: int = Query(default=0),
    signature: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    locations = [
        {"id": l.id, "name": l.name}
        for l in db.execute(
            select(DutyLocation).where(DutyLocation.term_id == term_id)
        )
        .scalars()
        .all()
    ]
    assignments = [
        a.model_dump()
        for a in _list_duty_details(db, term_id, program_version_id, rotation_index)
    ]
    pdf_bytes = build_duty_schedule_pdf(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        locations=locations,
        assignments=assignments,
        include_signature=signature,
    )
    fname = "nobet_imza_cizelgesi.pdf" if signature else "nobet_cizelgesi.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


def _get_ekders_rows(db: Session, term_id: int, year: int, month: int) -> list[dict]:
    rows = (
        db.execute(
            select(EkDersMonthly).where(
                EkDersMonthly.term_id == term_id,
                EkDersMonthly.year == year,
                EkDersMonthly.month == month,
            )
        )
        .scalars()
        .all()
    )
    teachers = {
        t.id: t
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }
    out = []
    for r in rows:
        t = teachers.get(r.teacher_id)
        item = _to_monthly_read(r, t).model_dump()
        item["tc_no"] = t.tc_no if t else ""
        out.append(item)
    out.sort(key=lambda x: x["teacher_name"])
    return out


@router.get("/reports/ekders/pdf")
def export_ekders_pdf_endpoint(
    term_id: int = Query(...),
    year: int = Query(...),
    month: int = Query(...),
    paid_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    rows = _get_ekders_rows(db, term_id, year, month)
    pdf_bytes = build_ekders_pdf(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        year=year,
        month=month,
        rows_data=rows,
        only_paid=paid_only,
    )
    fname = f"ekders_{'ucretli' if paid_only else 'kadrolu'}_{year}_{month:02d}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.get("/reports/ekders/excel")
def export_ekders_excel_endpoint(
    term_id: int = Query(...),
    year: int = Query(...),
    month: int = Query(...),
    paid_only: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> Response:
    _term, school = _get_context(db, term_id)
    rows = _get_ekders_rows(db, term_id, year, month)
    xlsx_bytes = build_ekders_excel(
        school_name=school.school_name if school else "PARS Okul",
        year=year,
        month=month,
        rows_data=rows,
        only_paid=paid_only,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="ekders_{year}_{month:02d}.xlsx"'
        },
    )


@router.get("/reports/ekders/kbs-excel")
def export_kbs_excel_endpoint(
    term_id: int = Query(...),
    year: int = Query(...),
    month: int = Query(...),
    db: Session = Depends(get_db),
) -> Response:
    _term, school = _get_context(db, term_id)
    rows = _get_ekders_rows(db, term_id, year, month)
    xlsx_bytes = build_kbs_excel(
        school_name=school.school_name if school else "PARS Okul",
        institution_code=school.institution_code if school else "",
        year=year,
        month=month,
        rows_data=rows,
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="kbs_aktarim_{year}_{month:02d}.xlsx"'
        },
    )


@router.get("/reports/personal-zip")
def export_personal_zip_endpoint(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    year: int = Query(...),
    month: int = Query(...),
    db: Session = Depends(get_db),
) -> Response:
    term, school = _get_context(db, term_id)
    ver = db.get(ProgramVersion, program_version_id)
    if not ver:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    teachers = [
        {"id": t.id, "full_name": t.full_name, "branch": t.branch}
        for t in db.execute(
            select(Teacher)
            .where(Teacher.term_id == term_id, Teacher.is_active.is_(True))
            .order_by(Teacher.full_name.asc())
        )
        .scalars()
        .all()
    ]
    slots = [s.model_dump() for s in _list_slot_details(db, term_id, program_version_id)]
    duties = [a.model_dump() for a in _list_duty_details(db, term_id, program_version_id, 0)]
    ekders_rows = _get_ekders_rows(db, term_id, year, month)

    zip_bytes = build_teacher_personal_zip(
        school_name=school.school_name if school else "PARS Okul",
        term_name=term.name,
        version_name=ver.name,
        year=year,
        month=month,
        teachers=teachers,
        slots=slots,
        duties=duties,
        ekders_rows=ekders_rows,
        max_periods=school.max_daily_periods if school else 12,
    )
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="ogretmen_paketleri_{year}_{month:02d}.zip"'
        },
    )


# --- Yedekleme API ---
class BackupCreateRequest(BaseModel):
    reason: str = "manual"
    target_dir: str | None = None


class BackupRestoreRequest(BaseModel):
    filename: str
    target_dir: str | None = None


def _resolve_backup_dir(target_dir: str | None) -> Path:
    if target_dir:
        p = Path(target_dir)
        return p if p.is_absolute() else BASE_DIR / p
    return BASE_DIR / "backups"


@router.get("/backups")
def list_backups_endpoint(target_dir: str | None = Query(default=None)) -> list[dict]:
    return list_backups(_resolve_backup_dir(target_dir))


@router.post("/backups", status_code=201)
def create_backup_endpoint(payload: BackupCreateRequest) -> dict:
    try:
        return create_backup(
            db_path=settings.database_path,
            backup_dir=_resolve_backup_dir(payload.target_dir),
            reason=payload.reason,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/backups/restore")
def restore_backup_endpoint(payload: BackupRestoreRequest) -> dict:
    try:
        return restore_backup(
            db_path=settings.database_path,
            backup_dir=_resolve_backup_dir(payload.target_dir),
            filename=payload.filename,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
