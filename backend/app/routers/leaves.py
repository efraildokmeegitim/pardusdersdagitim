from collections import defaultdict
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.services.audit import record_audit
from app.models.core import (
    Assignment,
    ClassRoom,
    DutyAssignment,
    DutyLocation,
    ProgramVersion,
    Subject,
    Substitution,
    Teacher,
    TeacherLeave,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable
from app.schemas.leaves import (
    AffectedDutyItem,
    DailyStatusResponse,
    LeaveCreate,
    LeaveRead,
    SubstituteCandidate,
    SubstitutionCreate,
    SubstitutionRead,
    VacantLessonItem,
)

router = APIRouter(prefix="/api", tags=["İzin ve İkame"])


def _leave_to_read(leave: TeacherLeave, teacher: Teacher | None) -> LeaveRead:
    return LeaveRead(
        id=leave.id,
        term_id=leave.term_id,
        teacher_id=leave.teacher_id,
        teacher_name=teacher.full_name if teacher else f"#{leave.teacher_id}",
        teacher_branch=teacher.branch if teacher else "",
        leave_type=leave.leave_type,
        start_date=leave.start_date,
        end_date=leave.end_date,
        start_period=leave.start_period,
        end_period=leave.end_period,
        notes=leave.notes,
    )


def _resolve_version_for_date(
    db: Session, term_id: int, target_date: str, program_version_id: int | None
) -> ProgramVersion | None:
    if program_version_id is not None:
        return db.get(ProgramVersion, program_version_id)

    versions = (
        db.execute(
            select(ProgramVersion)
            .where(ProgramVersion.term_id == term_id)
            .order_by(ProgramVersion.id.desc())
        )
        .scalars()
        .all()
    )
    for v in versions:
        if v.effective_from and v.effective_from <= target_date:
            if not v.effective_to or target_date <= v.effective_to:
                return v
    return next((v for v in versions if v.status == "active"), versions[0] if versions else None)


@router.get("/leaves", response_model=list[LeaveRead])
def list_leaves(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[LeaveRead]:
    leaves = (
        db.execute(
            select(TeacherLeave)
            .where(TeacherLeave.term_id == term_id)
            .order_by(TeacherLeave.start_date.desc(), TeacherLeave.id.desc())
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
    return [_leave_to_read(lv, teachers.get(lv.teacher_id)) for lv in leaves]


@router.post("/leaves", response_model=LeaveRead, status_code=201)
def create_leave(
    payload: LeaveCreate, db: Session = Depends(get_db)
) -> LeaveRead:
    ensure_term_writable(db, payload.term_id)
    if payload.end_date < payload.start_date:
        raise HTTPException(
            status_code=400, detail="Bitiş tarihi başlangıç tarihinden önce olamaz."
        )
    if (payload.start_period is None) != (payload.end_period is None):
        raise HTTPException(
            status_code=400,
            detail="Saatlik sevk için başlangıç ve bitiş saati birlikte girilmelidir.",
        )
    if (
        payload.start_period is not None
        and payload.end_period is not None
        and payload.end_period < payload.start_period
    ):
        raise HTTPException(
            status_code=400, detail="Bitiş ders saati başlangıç saatinden küçük olamaz."
        )

    teacher = db.get(Teacher, payload.teacher_id)
    if not teacher or teacher.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")

    lv = TeacherLeave(**payload.model_dump())
    db.add(lv)
    db.flush()
    record_audit(
        db,
        action="IZIN_EKLE",
        entity_type="leave",
        entity_id=lv.id,
        new_value=f"{teacher.full_name}: {payload.leave_type} ({payload.start_date})",
    )
    db.commit()
    db.refresh(lv)
    return _leave_to_read(lv, teacher)


@router.delete("/leaves/{leave_id}", status_code=204)
def delete_leave(leave_id: int, db: Session = Depends(get_db)) -> None:
    lv = db.get(TeacherLeave, leave_id)
    if not lv:
        raise HTTPException(status_code=404, detail="İzin kaydı bulunamadı.")
    ensure_term_writable(db, lv.term_id)
    db.delete(lv)
    db.commit()


@router.get("/daily-status", response_model=DailyStatusResponse)
def get_daily_status(
    term_id: int = Query(...),
    target_date: str = Query(..., alias="date", pattern=r"^\d{4}-\d{2}-\d{2}$"),
    program_version_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> DailyStatusResponse:
    weekday = date.fromisoformat(target_date).weekday()
    ver = _resolve_version_for_date(db, term_id, target_date, program_version_id)

    teachers = {
        t.id: t
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }
    classes = {
        c.id: c
        for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id))
        .scalars()
        .all()
    }
    subjects = {
        s.id: s
        for s in db.execute(select(Subject).where(Subject.term_id == term_id))
        .scalars()
        .all()
    }

    leaves_db = (
        db.execute(
            select(TeacherLeave).where(
                TeacherLeave.term_id == term_id,
                TeacherLeave.start_date <= target_date,
                TeacherLeave.end_date >= target_date,
            )
        )
        .scalars()
        .all()
    )
    leaves_read = [_leave_to_read(lv, teachers.get(lv.teacher_id)) for lv in leaves_db]
    leave_by_teacher: dict[int, list[TeacherLeave]] = defaultdict(list)
    for lv in leaves_db:
        leave_by_teacher[lv.teacher_id].append(lv)

    # Hafta içi değilse boş ders/nöbet yok
    if weekday > 4 or not ver:
        return DailyStatusResponse(
            date=target_date,
            weekday=weekday,
            program_version_id=ver.id if ver else None,
            program_version_name=ver.name if ver else None,
            leaves=leaves_read,
            vacant_lessons=[],
            affected_duties=[],
            affected_coordinators=[],
        )

    assignments = {
        a.id: a
        for a in db.execute(
            select(Assignment).where(
                Assignment.term_id == term_id,
                Assignment.program_version_id == ver.id,
            )
        )
        .scalars()
        .all()
    }
    day_slots = (
        db.execute(
            select(TimetableSlot).where(
                TimetableSlot.term_id == term_id,
                TimetableSlot.program_version_id == ver.id,
                TimetableSlot.day == weekday,
            )
        )
        .scalars()
        .all()
    )

    # Hangi öğretmen hangi saatte derste
    busy_teachers_by_period: dict[int, set[int]] = defaultdict(set)
    slots_by_teacher: dict[int, list[tuple[TimetableSlot, Assignment, str]]] = defaultdict(list)
    for slot in day_slots:
        assign = assignments.get(slot.assignment_id)
        if not assign:
            continue
        for at in assign.teachers:
            busy_teachers_by_period[slot.period].add(at.teacher_id)
            slots_by_teacher[at.teacher_id].append((slot, assign, at.group_label))

    # O günkü nöbetçiler (rotasyon 0)
    duty_locs = {
        l.id: l.name
        for l in db.execute(select(DutyLocation).where(DutyLocation.term_id == term_id))
        .scalars()
        .all()
    }
    day_duties = (
        db.execute(
            select(DutyAssignment).where(
                DutyAssignment.term_id == term_id,
                DutyAssignment.program_version_id == ver.id,
                DutyAssignment.rotation_index == 0,
                DutyAssignment.day == weekday,
            )
        )
        .scalars()
        .all()
    )
    duty_teachers_today = {d.teacher_id for d in day_duties}

    # Mevcut ikame kayıtları
    subs_db = (
        db.execute(
            select(Substitution).where(
                Substitution.term_id == term_id, Substitution.date == target_date
            )
        )
        .scalars()
        .all()
    )
    sub_map: dict[tuple[int, int, int, str], Substitution] = {
        (s.period, s.class_id, s.original_teacher_id, s.group_label): s
        for s in subs_db
    }

    # Tam gün izinli öğretmenler (ikame önerisi dışında tutulur)
    full_day_absent_ids = {
        lv.teacher_id
        for lv in leaves_db
        if lv.start_period is None or lv.end_period is None
    }

    def _is_teacher_absent_at(t_id: int, period: int) -> bool:
        for lv in leave_by_teacher.get(t_id, []):
            if lv.start_period is None or lv.end_period is None:
                return True
            if lv.start_period <= period <= lv.end_period:
                return True
        return False

    vacant_lessons: list[VacantLessonItem] = []
    for lv in leaves_db:
        orig_teacher = teachers.get(lv.teacher_id)
        for slot, assign, group_label in slots_by_teacher.get(lv.teacher_id, []):
            if lv.start_period is not None and lv.end_period is not None:
                if not (lv.start_period <= slot.period <= lv.end_period):
                    continue

            cls = classes.get(assign.class_id)
            subj = subjects.get(assign.subject_id)

            # Öncelikli ikame önerileri
            candidates: list[SubstituteCandidate] = []
            for cand_id, cand in teachers.items():
                if not cand.is_active or cand_id == lv.teacher_id:
                    continue
                if _is_teacher_absent_at(cand_id, slot.period):
                    continue
                if cand_id in busy_teachers_by_period.get(slot.period, set()):
                    continue

                if orig_teacher and cand.branch == orig_teacher.branch:
                    prio, reason = 1, "Branşdaş (Boşta)"
                elif cand_id in duty_teachers_today:
                    prio, reason = 2, "Nöbetçi (Boşta)"
                else:
                    prio, reason = 3, "Boşta Öğretmen"

                candidates.append(
                    SubstituteCandidate(
                        teacher_id=cand_id,
                        teacher_name=cand.full_name,
                        branch=cand.branch,
                        priority=prio,
                        reason=reason,
                    )
                )
            candidates.sort(key=lambda c: (c.priority, c.teacher_name))

            existing_sub = sub_map.get(
                (slot.period, assign.class_id, lv.teacher_id, group_label)
            )
            sub_read = None
            if existing_sub:
                sub_t = teachers.get(existing_sub.substitute_teacher_id)
                sub_read = SubstitutionRead(
                    id=existing_sub.id,
                    term_id=existing_sub.term_id,
                    leave_id=existing_sub.leave_id,
                    date=existing_sub.date,
                    period=existing_sub.period,
                    class_id=existing_sub.class_id,
                    subject_id=existing_sub.subject_id,
                    original_teacher_id=existing_sub.original_teacher_id,
                    substitute_teacher_id=existing_sub.substitute_teacher_id,
                    substitute_teacher_name=sub_t.full_name
                    if sub_t
                    else f"#{existing_sub.substitute_teacher_id}",
                    group_label=existing_sub.group_label,
                    notes=existing_sub.notes,
                )

            vacant_lessons.append(
                VacantLessonItem(
                    leave_id=lv.id,
                    period=slot.period,
                    class_id=assign.class_id,
                    class_name=cls.name if cls else f"#{assign.class_id}",
                    subject_id=assign.subject_id,
                    subject_name=subj.name if subj else f"#{assign.subject_id}",
                    group_label=group_label,
                    original_teacher_id=lv.teacher_id,
                    original_teacher_name=orig_teacher.full_name
                    if orig_teacher
                    else f"#{lv.teacher_id}",
                    assigned_substitution=sub_read,
                    candidates=candidates[:10],
                )
            )

    vacant_lessons.sort(key=lambda v: (v.period, v.class_name))

    # Etkilenen nöbetler & koordinatörlük
    affected_duties: list[AffectedDutyItem] = []
    backup_duty_names = [
        t.full_name
        for t in teachers.values()
        if t.is_active
        and not t.duty_exempt
        and t.id not in full_day_absent_ids
        and t.id not in duty_teachers_today
    ][:5]

    for d in day_duties:
        if d.teacher_id in leave_by_teacher:
            tc = teachers.get(d.teacher_id)
            affected_duties.append(
                AffectedDutyItem(
                    teacher_id=d.teacher_id,
                    teacher_name=tc.full_name if tc else f"#{d.teacher_id}",
                    location_name=duty_locs.get(d.location_id, f"#{d.location_id}"),
                    suggested_replacements=backup_duty_names,
                )
            )

    affected_coordinators = [
        teachers[t_id].full_name
        for t_id in leave_by_teacher
        if t_id in teachers and weekday in teachers[t_id].coordinator_days
    ]

    return DailyStatusResponse(
        date=target_date,
        weekday=weekday,
        program_version_id=ver.id,
        program_version_name=ver.name,
        leaves=leaves_read,
        vacant_lessons=vacant_lessons,
        affected_duties=affected_duties,
        affected_coordinators=affected_coordinators,
    )


@router.post("/substitutions", response_model=SubstitutionRead, status_code=201)
def assign_substitution(
    payload: SubstitutionCreate, db: Session = Depends(get_db)
) -> SubstitutionRead:
    ensure_term_writable(db, payload.term_id)
    sub_teacher = db.get(Teacher, payload.substitute_teacher_id)
    if not sub_teacher or sub_teacher.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="İkame öğretmen bulunamadı.")

    existing = db.execute(
        select(Substitution).where(
            Substitution.term_id == payload.term_id,
            Substitution.date == payload.date,
            Substitution.period == payload.period,
            Substitution.class_id == payload.class_id,
            Substitution.original_teacher_id == payload.original_teacher_id,
            Substitution.group_label == payload.group_label,
        )
    ).scalar_one_or_none()

    if existing:
        existing.substitute_teacher_id = payload.substitute_teacher_id
        existing.notes = payload.notes
        db.commit()
        db.refresh(existing)
        sub_obj = existing
    else:
        sub_obj = Substitution(**payload.model_dump())
        db.add(sub_obj)
        db.commit()
        db.refresh(sub_obj)

    return SubstitutionRead(
        id=sub_obj.id,
        term_id=sub_obj.term_id,
        leave_id=sub_obj.leave_id,
        date=sub_obj.date,
        period=sub_obj.period,
        class_id=sub_obj.class_id,
        subject_id=sub_obj.subject_id,
        original_teacher_id=sub_obj.original_teacher_id,
        substitute_teacher_id=sub_obj.substitute_teacher_id,
        substitute_teacher_name=sub_teacher.full_name,
        group_label=sub_obj.group_label,
        notes=sub_obj.notes,
    )


@router.delete("/substitutions/{sub_id}", status_code=204)
def delete_substitution(sub_id: int, db: Session = Depends(get_db)) -> None:
    sub = db.get(Substitution, sub_id)
    if not sub:
        raise HTTPException(status_code=404, detail="İkame kaydı bulunamadı.")
    ensure_term_writable(db, sub.term_id)
    db.delete(sub)
    db.commit()
