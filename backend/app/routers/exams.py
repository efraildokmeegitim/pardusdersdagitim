from collections import defaultdict
from datetime import date
from io import BytesIO
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from openpyxl import Workbook, load_workbook
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.engines.exam_solver import (
    ExamRoomSpec,
    ExamStudentSpec,
    ProctorCandidate,
    assign_exam_proctors,
    generate_butterfly_seating,
)
from app.exporters.pdf_exporter import build_exam_room_lists_pdf
from app.models.core import (
    Assignment,
    Exam,
    ExamCommission,
    ExamProctor,
    ExamRoom,
    ExamSeating,
    ExamStudent,
    ProgramVersion,
    SchoolSettings,
    Teacher,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable
from app.services.audit import record_audit
from app.schemas.exams import (
    ExamCreate,
    ExamDetailResponse,
    ExamGenerateRequest,
    ExamGenerateResponse,
    ExamProctorDetail,
    ExamRead,
    ExamRoomCreate,
    ExamRoomDetail,
    ExamRoomRead,
    ExamSeatDetail,
)

router = APIRouter(prefix="/api/exams", tags=["Kelebek Sınav"])


@router.get("", response_model=list[ExamRead])
def list_exams(term_id: int = Query(...), db: Session = Depends(get_db)) -> list[Exam]:
    return list(
        db.execute(
            select(Exam)
            .where(Exam.term_id == term_id)
            .order_by(Exam.exam_date.desc(), Exam.id.desc())
        )
        .scalars()
        .all()
    )


@router.post("", response_model=ExamRead, status_code=201)
def create_exam(payload: ExamCreate, db: Session = Depends(get_db)) -> Exam:
    ensure_term_writable(db, payload.term_id)
    obj = Exam(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/{exam_id}", status_code=204)
def delete_exam(exam_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(Exam, exam_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


@router.get("/student-template")
def download_student_template() -> StreamingResponse:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Öğrenciler"
    ws.append(["Okul No", "Ad Soyad", "Sınıf", "Sınıf Seviyesi"])
    ws.append(["101", "Ali Kaya", "9-A", 9])
    ws.append(["201", "Ayşe Demir", "10-Bilişim-A", 10])
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="sinav_ogrenci_sablonu.xlsx"'},
    )


@router.post("/{exam_id}/import-students")
async def import_exam_students(
    exam_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)
) -> dict:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, exam.term_id)

    content = await file.read()
    wb = load_workbook(filename=BytesIO(content), data_only=True)
    ws = wb.active
    assert ws is not None

    created = 0
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row or not row[0] or not row[1]:
            continue
        cls_name = str(row[2]).strip() if len(row) > 2 and row[2] else "9-A"
        grade = (
            int(row[3])
            if len(row) > 3 and row[3] is not None
            else int("".join(ch for ch in cls_name if ch.isdigit())[:2] or "9")
        )
        db.add(
            ExamStudent(
                exam_id=exam.id,
                student_no=str(row[0]).strip(),
                full_name=str(row[1]).strip(),
                class_name=cls_name,
                grade_level=grade,
            )
        )
        created += 1

    db.commit()
    return {"created": created}


@router.post("/{exam_id}/seed-sample-students")
def seed_sample_students(exam_id: int, db: Session = Depends(get_db)) -> dict:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, exam.term_id)

    db.execute(delete(ExamStudent).where(ExamStudent.exam_id == exam.id))
    grades = [(9, "9-A"), (10, "10-Bilişim-A"), (11, "11-Elektrik-A"), (12, "12-Bilişim-A")]
    count = 0
    for g, cls_name in grades:
        for i in range(1, 11):
            count += 1
            db.add(
                ExamStudent(
                    exam_id=exam.id,
                    student_no=f"{g}{i:02d}",
                    full_name=f"Öğrenci {g}-{i}",
                    class_name=cls_name,
                    grade_level=g,
                )
            )
    db.commit()
    return {"created": count}


@router.post("/{exam_id}/rooms", response_model=ExamRoomRead, status_code=201)
def add_exam_room(
    exam_id: int, payload: ExamRoomCreate, db: Session = Depends(get_db)
) -> ExamRoom:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, exam.term_id)

    obj = ExamRoom(exam_id=exam.id, **payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/{exam_id}/generate", response_model=ExamGenerateResponse)
def generate_exam_plan(
    exam_id: int, payload: ExamGenerateRequest, db: Session = Depends(get_db)
) -> ExamGenerateResponse:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, exam.term_id)

    students_db = (
        db.execute(select(ExamStudent).where(ExamStudent.exam_id == exam.id))
        .scalars()
        .all()
    )
    rooms_db = (
        db.execute(
            select(ExamRoom)
            .where(ExamRoom.exam_id == exam.id)
            .order_by(ExamRoom.id.asc())
        )
        .scalars()
        .all()
    )
    if not students_db or not rooms_db:
        raise HTTPException(
            status_code=400, detail="Önce öğrenci ve sınav salonu tanımlamalısınız."
        )

    butterfly = generate_butterfly_seating(
        students=[
            ExamStudentSpec(
                id=s.id,
                student_no=s.student_no,
                full_name=s.full_name,
                class_name=s.class_name,
                grade_level=s.grade_level,
            )
            for s in students_db
        ],
        rooms=[
            ExamRoomSpec(
                id=r.id,
                room_name=r.room_name,
                rows=r.rows,
                cols=r.cols,
                capacity=r.capacity,
            )
            for r in rooms_db
        ],
    )

    db.execute(delete(ExamSeating).where(ExamSeating.exam_id == exam.id))
    for p in butterfly.placements:
        db.add(
            ExamSeating(
                exam_id=exam.id,
                exam_room_id=p.exam_room_id,
                student_id=p.student_id,
                seat_row=p.seat_row,
                seat_col=p.seat_col,
                seat_no=p.seat_no,
            )
        )

    # Gözetmen dağıtımı: sınav gününde/saatinde boşta olan öğretmenlere öncelik
    weekday = date.fromisoformat(exam.exam_date).weekday()
    active_ver = db.execute(
        select(ProgramVersion)
        .where(ProgramVersion.term_id == exam.term_id, ProgramVersion.status == "active")
        .order_by(ProgramVersion.id.desc())
    ).scalar_one_or_none()

    busy_teacher_ids: set[int] = set()
    if active_ver and weekday <= 4:
        assign_map = {
            a.id: a
            for a in db.execute(
                select(Assignment).where(Assignment.program_version_id == active_ver.id)
            )
            .scalars()
            .all()
        }
        slots = (
            db.execute(
                select(TimetableSlot).where(
                    TimetableSlot.program_version_id == active_ver.id,
                    TimetableSlot.day == weekday,
                    TimetableSlot.period == exam.period,
                )
            )
            .scalars()
            .all()
        )
        for sl in slots:
            a = assign_map.get(sl.assignment_id)
            if a:
                for at in a.teachers:
                    busy_teacher_ids.add(at.teacher_id)

    past_counts: dict[int, int] = defaultdict(int)
    for pr in (
        db.execute(select(ExamProctor).where(ExamProctor.exam_id != exam.id))
        .scalars()
        .all()
    ):
        past_counts[pr.teacher_id] += 1

    teachers_db = (
        db.execute(
            select(Teacher).where(
                Teacher.term_id == exam.term_id, Teacher.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )
    proctor_assigns = assign_exam_proctors(
        rooms=[
            ExamRoomSpec(
                id=r.id,
                room_name=r.room_name,
                rows=r.rows,
                cols=r.cols,
                capacity=r.capacity,
            )
            for r in rooms_db
        ],
        candidates=[
            ProctorCandidate(
                teacher_id=t.id,
                full_name=t.full_name,
                is_busy_at_period=t.id in busy_teacher_ids,
                past_proctor_count=past_counts[t.id],
            )
            for t in teachers_db
        ],
        proctors_per_room=payload.proctors_per_room,
    )

    db.execute(delete(ExamProctor).where(ExamProctor.exam_id == exam.id))
    for pa in proctor_assigns:
        db.add(
            ExamProctor(
                exam_id=exam.id,
                exam_room_id=pa.exam_room_id,
                teacher_id=pa.teacher_id,
                role=pa.role,
            )
        )

    db.commit()
    return ExamGenerateResponse(
        placed_count=len(butterfly.placements),
        unplaced_count=butterfly.unplaced_count,
        same_grade_adjacent_count=butterfly.same_grade_adjacent_count,
        proctors_assigned=len(proctor_assigns),
    )


def _build_exam_detail(db: Session, exam: Exam) -> ExamDetailResponse:
    students = {
        s.id: s
        for s in db.execute(select(ExamStudent).where(ExamStudent.exam_id == exam.id))
        .scalars()
        .all()
    }
    rooms_db = (
        db.execute(
            select(ExamRoom)
            .where(ExamRoom.exam_id == exam.id)
            .order_by(ExamRoom.id.asc())
        )
        .scalars()
        .all()
    )
    seating = (
        db.execute(
            select(ExamSeating)
            .where(ExamSeating.exam_id == exam.id)
            .order_by(ExamSeating.seat_no.asc())
        )
        .scalars()
        .all()
    )
    proctors = (
        db.execute(select(ExamProctor).where(ExamProctor.exam_id == exam.id))
        .scalars()
        .all()
    )
    teachers = {
        t.id: t.full_name
        for t in db.execute(select(Teacher).where(Teacher.term_id == exam.term_id))
        .scalars()
        .all()
    }

    seats_by_room: dict[int, list[ExamSeatDetail]] = defaultdict(list)
    for st in seating:
        stu = students.get(st.student_id)
        if not stu:
            continue
        seats_by_room[st.exam_room_id].append(
            ExamSeatDetail(
                seat_no=st.seat_no,
                seat_row=st.seat_row,
                seat_col=st.seat_col,
                student_id=stu.id,
                student_no=stu.student_no,
                full_name=stu.full_name,
                class_name=stu.class_name,
                grade_level=stu.grade_level,
            )
        )

    proc_by_room: dict[int, list[ExamProctorDetail]] = defaultdict(list)
    for pr in proctors:
        proc_by_room[pr.exam_room_id].append(
            ExamProctorDetail(
                teacher_id=pr.teacher_id,
                teacher_name=teachers.get(pr.teacher_id, f"#{pr.teacher_id}"),
                role=pr.role,
            )
        )

    return ExamDetailResponse(
        exam=ExamRead.model_validate(exam),
        student_count=len(students),
        rooms=[
            ExamRoomDetail(
                id=r.id,
                room_name=r.room_name,
                rows=r.rows,
                cols=r.cols,
                capacity=r.capacity,
                seats=seats_by_room.get(r.id, []),
                proctors=proc_by_room.get(r.id, []),
            )
            for r in rooms_db
        ],
    )


@router.get("/{exam_id}/detail", response_model=ExamDetailResponse)
def get_exam_detail(exam_id: int, db: Session = Depends(get_db)) -> ExamDetailResponse:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    return _build_exam_detail(db, exam)


@router.get("/{exam_id}/pdf")
def export_exam_pdf(exam_id: int, db: Session = Depends(get_db)) -> Response:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == exam.term_id)
    ).scalar_one_or_none()
    detail = _build_exam_detail(db, exam)
    pdf_bytes = build_exam_room_lists_pdf(
        school_name=school.school_name if school else "POYS Okul",
        exam_name=exam.name,
        exam_date=exam.exam_date,
        period=exam.period,
        room_details=[r.model_dump() for r in detail.rooms],
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="kelebek_sinav_listeleri.pdf"'},
    )


@router.post("/{exam_id}/sync-to-ekders")
def sync_exam_proctors_to_ekders(
    exam_id: int,
    hours: int = Query(default=5, ge=1, le=20),
    db: Session = Depends(get_db),
) -> dict:
    """Kelebek sınav gözetmenlerini çift kayıt oluşturmadan ek ders sınav görevlerine aktarır."""
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Sınav bulunamadı.")
    ensure_term_writable(db, exam.term_id)

    proctors = (
        db.execute(select(ExamProctor).where(ExamProctor.exam_id == exam.id))
        .scalars()
        .all()
    )
    if not proctors:
        raise HTTPException(
            status_code=400, detail="Bu sınav için henüz gözetmen atanmamış."
        )

    existing_teacher_ids = {
        c.teacher_id
        for c in db.execute(
            select(ExamCommission).where(
                ExamCommission.term_id == exam.term_id,
                ExamCommission.exam_date == exam.exam_date,
                ExamCommission.exam_name == exam.name,
            )
        )
        .scalars()
        .all()
    }

    synced = 0
    skipped = 0
    for pr in proctors:
        if pr.teacher_id in existing_teacher_ids:
            skipped += 1
            continue
        db.add(
            ExamCommission(
                term_id=exam.term_id,
                teacher_id=pr.teacher_id,
                exam_date=exam.exam_date,
                exam_type="Diğer Sınav Görevi",
                exam_name=exam.name,
                role=pr.role,
                hours=hours,
            )
        )
        existing_teacher_ids.add(pr.teacher_id)
        synced += 1

    if synced > 0:
        record_audit(
            db,
            action="KELEBEK_EKDERS_AKTAR",
            entity_type="exam",
            entity_id=exam.id,
            new_value=f"{exam.name}: {synced} gözetmen ({hours}s)",
        )
    db.commit()
    return {"synced": synced, "skipped": skipped}
