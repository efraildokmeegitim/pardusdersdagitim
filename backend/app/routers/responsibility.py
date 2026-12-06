import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.engines.responsibility_solver import (
    ResponsibilityExamInput,
    generate_session_slots,
    solve_responsibility_schedule,
)
from app.exporters.pdf_exporter import build_responsibility_schedule_pdf
from app.models import (
    ExamCommission,
    ResponsibilityExam,
    ResponsibilitySession,
    SchoolSettings,
    Teacher,
)
from app.routers.terms import ensure_term_writable
from app.services.audit import record_audit

router = APIRouter(prefix="/api/responsibility", tags=["responsibility"])


def _loads_str_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x).strip() for x in data if str(x).strip()]
    except Exception:
        pass
    return []


def _loads_int_list(raw: str | None) -> list[int]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            res: list[int] = []
            for x in data:
                try:
                    res.append(int(x))
                except (TypeError, ValueError):
                    pass
            return res
    except Exception:
        pass
    return []


class SessionCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=200)
    start_date: str = Field(..., min_length=10, max_length=10)
    end_date: str = Field(..., min_length=10, max_length=10)
    daily_slots: list[str] = Field(default_factory=lambda: ["09:00", "11:00", "13:30", "15:30"])
    room_names: list[str] = Field(default_factory=lambda: ["Derslik 1", "Derslik 2", "Derslik 3", "Derslik 4"])


class SessionOut(BaseModel):
    id: int
    term_id: int
    name: str
    start_date: str
    end_date: str
    daily_slots: list[str]
    room_names: list[str]
    created_at: str
    exam_count: int
    scheduled_count: int


class ExamCreate(BaseModel):
    course_name: str = Field(..., min_length=1, max_length=200)
    grade_level: int = Field(default=9, ge=9, le=12)
    exam_type: str = Field(default="Yazılı", max_length=40)
    student_names: list[str] = Field(default_factory=list)
    commission_teacher_ids: list[int] = Field(default_factory=list)
    notes: str = Field(default="", max_length=300)


class ExamOut(BaseModel):
    id: int
    session_id: int
    course_name: str
    grade_level: int
    exam_type: str
    student_names: list[str]
    commission_teacher_ids: list[int]
    commission_teacher_names: list[str]
    scheduled_date: str | None
    scheduled_time: str | None
    room_name: str | None
    notes: str


class SolveResponse(BaseModel):
    status: str
    placed_count: int
    unplaced_count: int
    unplaced_exam_ids: list[int]
    message: str


class SyncEkDersRequest(BaseModel):
    hours_per_exam: int = Field(default=5, ge=1, le=20)


class SyncEkDersResponse(BaseModel):
    synced_count: int
    session_id: int
    message: str


def _serialize_session(s: ResponsibilitySession) -> SessionOut:
    exams = s.exams or []
    scheduled = sum(1 for e in exams if e.scheduled_date and e.scheduled_time)
    return SessionOut(
        id=s.id,
        term_id=s.term_id,
        name=s.name,
        start_date=s.start_date,
        end_date=s.end_date,
        daily_slots=_loads_str_list(s.daily_slots),
        room_names=_loads_str_list(s.room_names),
        created_at=s.created_at,
        exam_count=len(exams),
        scheduled_count=scheduled,
    )


def _serialize_exam(e: ResponsibilityExam, teacher_map: dict[int, str]) -> ExamOut:
    tids = _loads_int_list(e.commission_teacher_ids)
    return ExamOut(
        id=e.id,
        session_id=e.session_id,
        course_name=e.course_name,
        grade_level=e.grade_level,
        exam_type=e.exam_type,
        student_names=_loads_str_list(e.student_names),
        commission_teacher_ids=tids,
        commission_teacher_names=[teacher_map.get(tid, f"Öğretmen #{tid}") for tid in tids],
        scheduled_date=e.scheduled_date,
        scheduled_time=e.scheduled_time,
        room_name=e.room_name,
        notes=e.notes,
    )


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(
    term_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    stmt = select(ResponsibilitySession).order_by(ResponsibilitySession.id.desc())
    if term_id is not None:
        stmt = stmt.where(ResponsibilitySession.term_id == term_id)
    sessions = db.execute(stmt).scalars().all()
    return [_serialize_session(s) for s in sessions]


@router.post("/sessions", response_model=SessionOut)
def create_session(payload: SessionCreate, db: Session = Depends(get_db)):
    ensure_term_writable(db, payload.term_id)
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=400, detail="Bitiş tarihi başlangıç tarihinden önce olamaz.")

    slots = [x.strip() for x in payload.daily_slots if x.strip()] or ["09:00", "11:00", "13:30", "15:30"]
    rooms = [x.strip() for x in payload.room_names if x.strip()] or ["Derslik 1", "Derslik 2", "Derslik 3", "Derslik 4"]

    sess = ResponsibilitySession(
        term_id=payload.term_id,
        name=payload.name.strip(),
        start_date=payload.start_date,
        end_date=payload.end_date,
        daily_slots=json.dumps(slots, ensure_ascii=False),
        room_names=json.dumps(rooms, ensure_ascii=False),
        created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    record_audit(
        db,
        action="CREATE",
        entity_type="ResponsibilitySession",
        entity_id=sess.id,
        new_value={"name": sess.name, "start_date": sess.start_date, "end_date": sess.end_date},
    )
    return _serialize_session(sess)


@router.delete("/sessions/{session_id}")
def delete_session(session_id: int, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)
    db.delete(sess)
    db.commit()
    record_audit(db, action="DELETE", entity_type="ResponsibilitySession", entity_id=session_id)
    return {"ok": True}


@router.get("/sessions/{session_id}/exams", response_model=list[ExamOut])
def list_session_exams(session_id: int, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    teachers = db.execute(select(Teacher)).scalars().all()
    teacher_map = {t.id: t.full_name for t in teachers}
    exams = sorted(
        sess.exams,
        key=lambda e: (
            e.scheduled_date or "9999-99-99",
            e.scheduled_time or "99:99",
            e.room_name or "ZZZ",
            e.grade_level,
            e.course_name,
        ),
    )
    return [_serialize_exam(e, teacher_map) for e in exams]


@router.post("/sessions/{session_id}/exams", response_model=ExamOut)
def create_session_exam(session_id: int, payload: ExamCreate, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)

    students = [s.strip() for s in payload.student_names if s.strip()]
    tids = list(dict.fromkeys(payload.commission_teacher_ids))
    exam = ResponsibilityExam(
        session_id=session_id,
        course_name=payload.course_name.strip(),
        grade_level=payload.grade_level,
        exam_type=payload.exam_type.strip() or "Yazılı",
        student_names=json.dumps(students, ensure_ascii=False),
        commission_teacher_ids=json.dumps(tids),
        notes=payload.notes.strip(),
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    teachers = db.execute(select(Teacher)).scalars().all()
    teacher_map = {t.id: t.full_name for t in teachers}
    return _serialize_exam(exam, teacher_map)


@router.delete("/exams/{exam_id}")
def delete_exam(exam_id: int, db: Session = Depends(get_db)):
    exam = db.get(ResponsibilityExam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı bulunamadı.")
    sess = db.get(ResponsibilitySession, exam.session_id)
    if sess:
        ensure_term_writable(db, sess.term_id)
    db.delete(exam)
    db.commit()
    return {"ok": True}


@router.post("/sessions/{session_id}/seed-sample", response_model=list[ExamOut])
def seed_sample_exams(session_id: int, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)

    teachers = db.execute(select(Teacher).where(Teacher.term_id == sess.term_id).order_by(Teacher.id)).scalars().all()
    t_ids = [t.id for t in teachers]

    def pick_teachers(offset: int) -> list[int]:
        if not t_ids:
            return []
        if len(t_ids) == 1:
            return [t_ids[0]]
        return [t_ids[offset % len(t_ids)], t_ids[(offset + 1) % len(t_ids)]]

    samples = [
        ("Türk Dili ve Edebiyatı", 9, "Yazılı", ["Ahmet Yılmaz (9A-101)", "Ayşe Kaya (9B-114)", "Mehmet Demir (9C-122)"], pick_teachers(0)),
        ("Matematik", 9, "Yazılı", ["Ahmet Yılmaz (9A-101)", "Zeynep Çelik (9A-108)"], pick_teachers(1)),
        ("Fizik", 10, "Yazılı", ["Caner Aydın (10A-203)", "Ayşe Kaya (9B-114)"], pick_teachers(2)),
        ("Kimya", 10, "Yazılı", ["Caner Aydın (10A-203)", "Elif Şahin (10B-219)"], pick_teachers(3)),
        ("İngilizce", 11, "Yazılı", ["Burak Özkan (11A-305)", "Elif Şahin (10B-219)"], pick_teachers(0)),
        ("Mesleki Gelişim Atölyesi", 11, "Uygulamalı", ["Burak Özkan (11A-305)", "Selin Koç (11B-312)"], pick_teachers(4)),
    ]

    for course_name, grade, exam_type, students, tids in samples:
        db.add(
            ResponsibilityExam(
                session_id=session_id,
                course_name=course_name,
                grade_level=grade,
                exam_type=exam_type,
                student_names=json.dumps(students, ensure_ascii=False),
                commission_teacher_ids=json.dumps(tids),
                notes="Örnek veri",
            )
        )
    db.commit()
    db.refresh(sess)
    teacher_map = {t.id: t.full_name for t in teachers}
    return [_serialize_exam(e, teacher_map) for e in sess.exams]


@router.post("/sessions/{session_id}/solve", response_model=SolveResponse)
def solve_session(session_id: int, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)

    exams = list(sess.exams)
    slots = generate_session_slots(
        sess.start_date,
        sess.end_date,
        _loads_str_list(sess.daily_slots) or ["09:00", "11:00", "13:30", "15:30"],
    )
    rooms = _loads_str_list(sess.room_names)

    solver_inputs = [
        ResponsibilityExamInput(
            exam_id=e.id,
            course_name=e.course_name,
            grade_level=e.grade_level,
            student_names=_loads_str_list(e.student_names),
            commission_teacher_ids=_loads_int_list(e.commission_teacher_ids),
        )
        for e in exams
    ]

    result = solve_responsibility_schedule(solver_inputs, slots, room_names=rooms)
    assign_map = {a.exam_id: a for a in result.assignments}

    for e in exams:
        a = assign_map.get(e.id)
        if a:
            e.scheduled_date = a.date
            e.scheduled_time = a.time
            e.room_name = a.room_name
        else:
            e.scheduled_date = None
            e.scheduled_time = None
            e.room_name = None

    db.commit()
    record_audit(
        db,
        action="SOLVE",
        entity_type="ResponsibilitySession",
        entity_id=session_id,
        new_value={"status": result.status, "placed": len(result.assignments), "unplaced": len(result.unplaced_exam_ids)},
    )
    return SolveResponse(
        status=result.status,
        placed_count=len(result.assignments),
        unplaced_count=len(result.unplaced_exam_ids),
        unplaced_exam_ids=result.unplaced_exam_ids,
        message=result.message,
    )


@router.post("/sessions/{session_id}/sync-to-ekders", response_model=SyncEkDersResponse)
def sync_session_to_ekders(
    session_id: int,
    payload: SyncEkDersRequest | None = None,
    db: Session = Depends(get_db),
):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")
    ensure_term_writable(db, sess.term_id)

    hours = payload.hours_per_exam if payload else 5
    tag_prefix = f"[Sorumluluk #{sess.id}]"

    # İdempotentlik: Bu oturuma ait önceki otomatik aktarımları temizle
    existing = (
        db.execute(
            select(ExamCommission).where(
                ExamCommission.term_id == sess.term_id,
                ExamCommission.exam_type == "Sorumluluk Sınavı",
                ExamCommission.exam_name.startswith(tag_prefix),
            )
        )
        .scalars()
        .all()
    )
    for row in existing:
        db.delete(row)

    teacher_ids_valid = {t.id for t in db.execute(select(Teacher)).scalars().all()}
    synced = 0
    for ex in sess.exams:
        if not ex.scheduled_date:
            continue
        tids = _loads_int_list(ex.commission_teacher_ids)
        for idx, tid in enumerate(tids):
            if tid not in teacher_ids_valid:
                continue
            role = "Komisyon Başkanı" if idx == 0 else "Komisyon Üyesi"
            db.add(
                ExamCommission(
                    term_id=sess.term_id,
                    teacher_id=tid,
                    exam_date=ex.scheduled_date,
                    exam_type="Sorumluluk Sınavı",
                    exam_name=f"{tag_prefix} {ex.grade_level}. Sınıf {ex.course_name}",
                    role=role,
                    hours=hours,
                )
            )
            synced += 1

    db.commit()
    record_audit(
        db,
        action="SYNC_EKDERS",
        entity_type="ResponsibilitySession",
        entity_id=session_id,
        new_value={"synced_count": synced, "hours_per_exam": hours},
    )
    return SyncEkDersResponse(
        synced_count=synced,
        session_id=session_id,
        message=f"{synced} komisyon görevi Ek Ders modülüne aktarıldı.",
    )


@router.get("/sessions/{session_id}/pdf")
def export_session_pdf(session_id: int, db: Session = Depends(get_db)):
    sess = db.get(ResponsibilitySession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Sorumluluk sınavı oturumu bulunamadı.")

    settings = db.execute(select(SchoolSettings).limit(1)).scalar_one_or_none()
    school_name = settings.school_name if settings and settings.school_name else "PARS — Pardus Akıllı Okul Yönetim Sistemi"

    teachers = db.execute(select(Teacher)).scalars().all()
    teacher_map = {t.id: t.full_name for t in teachers}

    exams_sorted = sorted(
        sess.exams,
        key=lambda e: (
            e.scheduled_date or "9999-99-99",
            e.scheduled_time or "99:99",
            e.room_name or "ZZZ",
            e.grade_level,
            e.course_name,
        ),
    )
    pdf_items = [
        {
            "scheduled_date": e.scheduled_date,
            "scheduled_time": e.scheduled_time,
            "room_name": e.room_name,
            "grade_level": e.grade_level,
            "course_name": e.course_name,
            "exam_type": e.exam_type,
            "commission_teachers": [teacher_map.get(tid, f"Öğretmen #{tid}") for tid in _loads_int_list(e.commission_teacher_ids)],
            "student_names": _loads_str_list(e.student_names),
        }
        for e in exams_sorted
    ]

    pdf_bytes = build_responsibility_schedule_pdf(
        school_name=school_name,
        session_name=sess.name,
        start_date=sess.start_date,
        end_date=sess.end_date,
        exams=pdf_items,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="sorumluluk_takvimi_{session_id}.pdf"'},
    )
