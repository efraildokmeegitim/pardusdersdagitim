from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.exporters.pdf_exporter import build_ibe_forms_pdf
from app.models.core import (
    AcademicTerm,
    Assignment,
    ClassRoom,
    IbeBusiness,
    IbePlacement,
    ProgramVersion,
    SchoolSettings,
    Teacher,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable

router = APIRouter(prefix="/api/ibe", tags=["MTAL İşletme / İBE"])

DAY_NAMES = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"]


class BusinessCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=180)
    sector: str = ""
    address: str = ""
    contact_person: str = ""
    phone: str = ""
    master_trainer: str = ""


class BusinessRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    name: str
    sector: str
    address: str
    contact_person: str
    phone: str
    master_trainer: str


class PlacementCreate(BaseModel):
    term_id: int
    business_id: int
    student_name: str = Field(..., min_length=2, max_length=150)
    student_no: str = ""
    class_id: int | None = None
    coordinator_teacher_id: int
    supervision_day: int = Field(default=2, ge=0, le=4)
    weekly_hours: int = Field(default=2, ge=1, le=20)


class PlacementDetail(BaseModel):
    id: int
    term_id: int
    business_id: int
    business_name: str
    student_name: str
    student_no: str
    class_id: int | None
    class_name: str
    coordinator_teacher_id: int
    coordinator_name: str
    supervision_day: int
    weekly_hours: int


@router.get("/businesses", response_model=list[BusinessRead])
def list_businesses(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[IbeBusiness]:
    return list(
        db.execute(
            select(IbeBusiness)
            .where(IbeBusiness.term_id == term_id)
            .order_by(IbeBusiness.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/businesses", response_model=BusinessRead, status_code=201)
def create_business(
    payload: BusinessCreate, db: Session = Depends(get_db)
) -> IbeBusiness:
    ensure_term_writable(db, payload.term_id)
    obj = IbeBusiness(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/businesses/{business_id}", status_code=204)
def delete_business(business_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(IbeBusiness, business_id)
    if not obj:
        raise HTTPException(status_code=404, detail="İşletme bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


def _list_placement_details(db: Session, term_id: int) -> list[PlacementDetail]:
    rows = (
        db.execute(
            select(IbePlacement)
            .where(IbePlacement.term_id == term_id)
            .order_by(IbePlacement.id.desc())
        )
        .scalars()
        .all()
    )
    businesses = {
        b.id: b.name
        for b in db.execute(select(IbeBusiness).where(IbeBusiness.term_id == term_id))
        .scalars()
        .all()
    }
    classes = {
        c.id: c.name
        for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id))
        .scalars()
        .all()
    }
    teachers = {
        t.id: t.full_name
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }
    return [
        PlacementDetail(
            id=r.id,
            term_id=r.term_id,
            business_id=r.business_id,
            business_name=businesses.get(r.business_id, f"#{r.business_id}"),
            student_name=r.student_name,
            student_no=r.student_no,
            class_id=r.class_id,
            class_name=classes.get(r.class_id, "—") if r.class_id else "—",
            coordinator_teacher_id=r.coordinator_teacher_id,
            coordinator_name=teachers.get(
                r.coordinator_teacher_id, f"#{r.coordinator_teacher_id}"
            ),
            supervision_day=r.supervision_day,
            weekly_hours=r.weekly_hours,
        )
        for r in rows
    ]


@router.get("/placements", response_model=list[PlacementDetail])
def list_placements(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[PlacementDetail]:
    return _list_placement_details(db, term_id)


@router.post("/placements", response_model=PlacementDetail, status_code=201)
def create_placement(
    payload: PlacementCreate, db: Session = Depends(get_db)
) -> PlacementDetail:
    ensure_term_writable(db, payload.term_id)
    obj = IbePlacement(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    details = _list_placement_details(db, payload.term_id)
    return next(d for d in details if d.id == obj.id)


@router.delete("/placements/{placement_id}", status_code=204)
def delete_placement(placement_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(IbePlacement, placement_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Yerleştirme kaydı bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


@router.get("/conflicts")
def check_coordinator_conflicts(
    term_id: int = Query(...),
    program_version_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[dict]:
    ver = (
        db.get(ProgramVersion, program_version_id)
        if program_version_id
        else db.execute(
            select(ProgramVersion)
            .where(ProgramVersion.term_id == term_id, ProgramVersion.status == "active")
            .order_by(ProgramVersion.id.desc())
        ).scalar_one_or_none()
    )
    if not ver:
        return []

    placements = _list_placement_details(db, term_id)
    assign_map = {
        a.id: a
        for a in db.execute(
            select(Assignment).where(Assignment.program_version_id == ver.id)
        )
        .scalars()
        .all()
    }
    slots = (
        db.execute(
            select(TimetableSlot).where(TimetableSlot.program_version_id == ver.id)
        )
        .scalars()
        .all()
    )
    teacher_busy_days: dict[int, set[int]] = {}
    for sl in slots:
        a = assign_map.get(sl.assignment_id)
        if not a:
            continue
        for at in a.teachers:
            teacher_busy_days.setdefault(at.teacher_id, set()).add(sl.day)

    conflicts: list[dict] = []
    for p in placements:
        if p.supervision_day in teacher_busy_days.get(p.coordinator_teacher_id, set()):
            conflicts.append(
                {
                    "placement_id": p.id,
                    "coordinator_name": p.coordinator_name,
                    "business_name": p.business_name,
                    "student_name": p.student_name,
                    "day_name": DAY_NAMES[p.supervision_day],
                    "message": (
                        f"{p.coordinator_name} öğretmeninin {DAY_NAMES[p.supervision_day]} "
                        f"günü okulda dersi var ({p.business_name} denetimi ile çakışıyor)."
                    ),
                }
            )
    return conflicts


@router.get("/pdf")
def export_ibe_pdf(
    term_id: int = Query(...),
    form_type: Literal["coordinator", "attendance"] = Query(default="coordinator"),
    db: Session = Depends(get_db),
) -> Response:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    placements = [p.model_dump() for p in _list_placement_details(db, term_id)]
    pdf_bytes = build_ibe_forms_pdf(
        school_name=school.school_name if school else "POYS Okul",
        term_name=term.name,
        placements=placements,
        form_type=form_type,
    )
    fname = (
        "koordinatorluk_gorev_formu.pdf"
        if form_type == "coordinator"
        else "isletme_devam_cizelgesi.pdf"
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
