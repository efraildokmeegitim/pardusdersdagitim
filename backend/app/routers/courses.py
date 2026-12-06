from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.exporters.pdf_exporter import ALL_DAYS_FULL, build_courses_schedule_pdf
from app.models.core import (
    AcademicTerm,
    CourseGroup,
    CourseSession,
    Room,
    SchoolSettings,
    Teacher,
)
from app.routers.terms import ensure_term_writable
from app.services.audit import record_audit

router = APIRouter(prefix="/api/courses", tags=["DYK ve Açık Lise Kursları"])


CourseType = Literal["DYK", "Açık Lise / MAÖL", "Egzersiz"]


class CourseGroupCreate(BaseModel):
    term_id: int
    course_type: CourseType = "DYK"
    name: str = Field(..., min_length=2, max_length=160)
    subject_name: str = Field(..., min_length=2, max_length=120)
    grade_level: int = Field(default=12, ge=5, le=12)
    teacher_id: int
    room_id: int | None = None
    student_count: int = Field(default=15, ge=1, le=200)
    start_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class CourseSessionCreate(BaseModel):
    day: int = Field(..., ge=0, le=6)
    start_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(..., pattern=r"^\d{2}:\d{2}$")
    hours: int = Field(default=2, ge=1, le=12)


class CourseSessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    course_group_id: int
    day: int
    start_time: str
    end_time: str
    hours: int


class CourseGroupDetail(BaseModel):
    id: int
    term_id: int
    course_type: str
    name: str
    subject_name: str
    grade_level: int
    teacher_id: int
    teacher_name: str
    room_id: int | None
    room_name: str | None
    student_count: int
    start_date: str | None
    end_date: str | None
    is_active: bool
    sessions: list[CourseSessionRead]


def _list_course_details(
    db: Session, term_id: int, course_type: str | None = None
) -> list[CourseGroupDetail]:
    stmt = select(CourseGroup).where(CourseGroup.term_id == term_id)
    if course_type and course_type != "ALL":
        stmt = stmt.where(CourseGroup.course_type == course_type)
    groups = db.execute(stmt.order_by(CourseGroup.id.desc())).scalars().all()

    teachers = {
        t.id: t.full_name
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }
    rooms = {
        r.id: r.name
        for r in db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
    }
    return [
        CourseGroupDetail(
            id=g.id,
            term_id=g.term_id,
            course_type=g.course_type,
            name=g.name,
            subject_name=g.subject_name,
            grade_level=g.grade_level,
            teacher_id=g.teacher_id,
            teacher_name=teachers.get(g.teacher_id, f"#{g.teacher_id}"),
            room_id=g.room_id,
            room_name=rooms.get(g.room_id) if g.room_id else None,
            student_count=g.student_count,
            start_date=g.start_date,
            end_date=g.end_date,
            is_active=g.is_active,
            sessions=[
                CourseSessionRead.model_validate(s)
                for s in sorted(g.sessions, key=lambda x: (x.day, x.start_time))
            ],
        )
        for g in groups
    ]


@router.get("", response_model=list[CourseGroupDetail])
def list_courses(
    term_id: int = Query(...),
    course_type: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[CourseGroupDetail]:
    return _list_course_details(db, term_id, course_type)


@router.post("", response_model=CourseGroupDetail, status_code=201)
def create_course(
    payload: CourseGroupCreate, db: Session = Depends(get_db)
) -> CourseGroupDetail:
    ensure_term_writable(db, payload.term_id)
    teacher = db.get(Teacher, payload.teacher_id)
    if not teacher or teacher.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")

    obj = CourseGroup(**payload.model_dump())
    db.add(obj)
    db.flush()
    record_audit(
        db,
        action="KURS_EKLE",
        entity_type="course_group",
        entity_id=obj.id,
        new_value=f"{obj.course_type}: {obj.name} ({teacher.full_name})",
    )
    db.commit()
    details = _list_course_details(db, payload.term_id)
    return next(d for d in details if d.id == obj.id)


@router.delete("/{course_id}", status_code=204)
def delete_course(course_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(CourseGroup, course_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Kurs grubu bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


def _times_overlap(s1: str, e1: str, s2: str, e2: str) -> bool:
    return s1 < e2 and s2 < e1


@router.post("/{course_id}/sessions", response_model=CourseSessionRead, status_code=201)
def add_course_session(
    course_id: int, payload: CourseSessionCreate, db: Session = Depends(get_db)
) -> CourseSession:
    group = db.get(CourseGroup, course_id)
    if not group:
        raise HTTPException(status_code=404, detail="Kurs grubu bulunamadı.")
    ensure_term_writable(db, group.term_id)

    if payload.end_time <= payload.start_time:
        raise HTTPException(
            status_code=400, detail="Bitiş saati başlangıç saatinden büyük olmalıdır."
        )

    other_groups = (
        db.execute(
            select(CourseGroup).where(
                CourseGroup.term_id == group.term_id, CourseGroup.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )
    for og in other_groups:
        for sess in og.sessions:
            if sess.day != payload.day:
                continue
            if not _times_overlap(
                payload.start_time, payload.end_time, sess.start_time, sess.end_time
            ):
                continue
            if og.teacher_id == group.teacher_id:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Öğretmen çakışması: {ALL_DAYS_FULL[payload.day]} "
                        f"{sess.start_time}-{sess.end_time} saatlerinde '{og.name}' kursu var."
                    ),
                )
            if group.room_id and og.room_id == group.room_id:
                raise HTTPException(
                    status_code=400,
                    detail=(
                        f"Derslik çakışması: {ALL_DAYS_FULL[payload.day]} "
                        f"{sess.start_time}-{sess.end_time} saatlerinde '{og.name}' kursu var."
                    ),
                )

    sess_obj = CourseSession(
        term_id=group.term_id,
        course_group_id=group.id,
        **payload.model_dump(),
    )
    db.add(sess_obj)
    db.commit()
    db.refresh(sess_obj)
    return sess_obj


@router.delete("/sessions/{session_id}", status_code=204)
def delete_course_session(session_id: int, db: Session = Depends(get_db)) -> None:
    sess = db.get(CourseSession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Kurs oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)
    db.delete(sess)
    db.commit()


@router.get("/pdf")
def export_courses_pdf(
    term_id: int = Query(...),
    course_type: str = Query(default="ALL"),
    db: Session = Depends(get_db),
) -> Response:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    courses = [c.model_dump() for c in _list_course_details(db, term_id, course_type)]
    pdf_bytes = build_courses_schedule_pdf(
        school_name=school.school_name if school else "POYS Okul",
        term_name=term.name,
        courses=courses,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="dyk_aciklise_kurs_programi.pdf"'},
    )
