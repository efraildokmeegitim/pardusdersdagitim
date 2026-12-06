from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import BASE_DIR, settings
from app.database import get_db
from app.services.audit import record_audit
from app.services.backup import create_backup
from app.engines.timetable_solver import (
    AssignmentSpec,
    ClassSpec,
    DAY_NAMES,
    GroupMemberSpec,
    PlacedSlot,
    RoomSpec,
    SolverInput,
    TeacherSpec,
    check_slot_move,
    run_preflight_check,
    solve_timetable,
)
from app.models.core import (
    Assignment,
    ClassRoom,
    ProgramVersion,
    Room,
    SchoolSettings,
    Subject,
    Teacher,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable
from app.schemas.timetable import (
    CheckMoveRequest,
    CheckMoveResponse,
    MoveSlotRequest,
    PreflightIssueOut,
    PreflightResultOut,
    SlotTeacherDetail,
    SolveTimetableRequest,
    SolveTimetableResponse,
    TimetableSlotDetail,
    VersionCompareResponse,
    VersionDiffItem,
)

router = APIRouter(prefix="/api/timetable", tags=["Ders Dağıtım"])


def _build_solver_input(
    db: Session, term_id: int, program_version_id: int
) -> tuple[SolverInput, SchoolSettings]:
    settings_obj = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    if not settings_obj:
        raise HTTPException(status_code=404, detail="Okul ayarları bulunamadı.")

    ver = db.get(ProgramVersion, program_version_id)
    if not ver or ver.term_id != term_id:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    classes_db = db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id)).scalars().all()
    teachers_db = db.execute(select(Teacher).where(Teacher.term_id == term_id)).scalars().all()
    rooms_db = db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
    subjects_db = db.execute(select(Subject).where(Subject.term_id == term_id)).scalars().all()
    assignments_db = (
        db.execute(
            select(Assignment).where(
                Assignment.term_id == term_id,
                Assignment.program_version_id == program_version_id,
            )
        )
        .scalars()
        .all()
    )
    existing_slots_db = (
        db.execute(
            select(TimetableSlot).where(
                TimetableSlot.term_id == term_id,
                TimetableSlot.program_version_id == program_version_id,
            )
        )
        .scalars()
        .all()
    )

    class_specs = {
        c.id: ClassSpec(
            id=c.id,
            name=c.name,
            shift=c.shift,
            daily_hours_matrix={int(k): int(v) for k, v in c.daily_hours_matrix.items()},
            ibe_days=list(c.ibe_days),
            building=c.building,
        )
        for c in classes_db
    }
    teacher_specs = {
        t.id: TeacherSpec(
            id=t.id,
            full_name=t.full_name,
            is_active=t.is_active,
            closed_slots={int(k): set(v) for k, v in t.closed_slots.items()},
        )
        for t in teachers_db
    }
    room_specs = {
        r.id: RoomSpec(
            id=r.id,
            name=r.name,
            closed_slots={int(k): set(v) for k, v in r.closed_slots.items()},
            building=r.building,
        )
        for r in rooms_db
    }
    subj_map = {s.id: s for s in subjects_db}

    assign_specs: list[AssignmentSpec] = []
    for a in assignments_db:
        subj = subj_map.get(a.subject_id)
        members = [
            GroupMemberSpec(
                teacher_id=at.teacher_id,
                teacher_name=teacher_specs[at.teacher_id].full_name
                if at.teacher_id in teacher_specs
                else f"#{at.teacher_id}",
                room_id=at.room_id,
                room_name=room_specs[at.room_id].name
                if at.room_id is not None and at.room_id in room_specs
                else None,
                group_label=at.group_label,
            )
            for at in a.teachers
        ]
        assign_specs.append(
            AssignmentSpec(
                id=a.id,
                class_id=a.class_id,
                subject_id=a.subject_id,
                subject_name=subj.name if subj else f"Ders #{a.subject_id}",
                short_code=subj.short_code if subj else "DRS",
                weekly_hours=a.weekly_hours,
                block_pattern=a.block_pattern,
                members=members,
            )
        )

    locked = [
        PlacedSlot(
            assignment_id=s.assignment_id, day=s.day, period=s.period, is_locked=True
        )
        for s in existing_slots_db
        if s.is_locked
    ]
    previous = [
        PlacedSlot(
            assignment_id=s.assignment_id,
            day=s.day,
            period=s.period,
            is_locked=s.is_locked,
        )
        for s in existing_slots_db
    ]

    solver_input = SolverInput(
        max_daily_periods=settings_obj.max_daily_periods,
        shift_mode=settings_obj.shift_mode,
        night_shift_start_period=settings_obj.night_shift_start_period,
        classes=class_specs,
        teachers=teacher_specs,
        rooms=room_specs,
        assignments=assign_specs,
        locked_slots=locked,
        previous_slots=previous,
    )
    return solver_input, settings_obj


def _list_slot_details(
    db: Session, term_id: int, program_version_id: int
) -> list[TimetableSlotDetail]:
    slots = (
        db.execute(
            select(TimetableSlot)
            .where(
                TimetableSlot.term_id == term_id,
                TimetableSlot.program_version_id == program_version_id,
            )
            .order_by(TimetableSlot.day.asc(), TimetableSlot.period.asc(), TimetableSlot.id.asc())
        )
        .scalars()
        .all()
    )
    if not slots:
        return []

    classes = {
        c.id: c.name
        for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id)).scalars().all()
    }
    subjects = {
        s.id: (s.name, s.short_code)
        for s in db.execute(select(Subject).where(Subject.term_id == term_id)).scalars().all()
    }
    teachers = {
        t.id: t.full_name
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id)).scalars().all()
    }
    rooms = {
        r.id: r.name
        for r in db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
    }
    assignments = {
        a.id: a
        for a in db.execute(
            select(Assignment).where(
                Assignment.term_id == term_id,
                Assignment.program_version_id == program_version_id,
            )
        )
        .scalars()
        .all()
    }

    result: list[TimetableSlotDetail] = []
    for s in slots:
        a = assignments.get(s.assignment_id)
        if not a:
            continue
        subj_name, short_code = subjects.get(a.subject_id, ("Ders", "DRS"))
        result.append(
            TimetableSlotDetail(
                id=s.id,
                assignment_id=a.id,
                class_id=a.class_id,
                class_name=classes.get(a.class_id, f"#{a.class_id}"),
                subject_id=a.subject_id,
                subject_name=subj_name,
                short_code=short_code,
                day=s.day,
                period=s.period,
                is_locked=s.is_locked,
                is_night_shift=s.is_night_shift,
                teachers=[
                    SlotTeacherDetail(
                        teacher_id=at.teacher_id,
                        teacher_name=teachers.get(at.teacher_id, f"#{at.teacher_id}"),
                        room_id=at.room_id,
                        room_name=rooms.get(at.room_id) if at.room_id else None,
                        group_label=at.group_label,
                    )
                    for at in a.teachers
                ],
            )
        )
    return result


@router.get("", response_model=list[TimetableSlotDetail])
def get_timetable(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    db: Session = Depends(get_db),
) -> list[TimetableSlotDetail]:
    return _list_slot_details(db, term_id, program_version_id)


@router.post("/preflight", response_model=PreflightResultOut)
def preflight_timetable(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    db: Session = Depends(get_db),
) -> PreflightResultOut:
    solver_input, _ = _build_solver_input(db, term_id, program_version_id)
    res = run_preflight_check(solver_input)
    return PreflightResultOut(
        ok=res.ok,
        issues=[
            PreflightIssueOut(
                level=i.level,
                code=i.code,
                message=i.message,
                entity_type=i.entity_type,
                entity_id=i.entity_id,
            )
            for i in res.issues
        ],
    )


@router.post("/solve", response_model=SolveTimetableResponse)
def solve_program(
    payload: SolveTimetableRequest, db: Session = Depends(get_db)
) -> SolveTimetableResponse:
    ensure_term_writable(db, payload.term_id)
    solver_input, settings_obj = _build_solver_input(
        db, payload.term_id, payload.program_version_id
    )
    if not payload.preserve_existing:
        solver_input.previous_slots = []

    result = solve_timetable(solver_input, time_limit_seconds=payload.time_limit_seconds)

    if result.status in ("optimal", "feasible"):
        try:
            if settings.database_path.exists():
                create_backup(
                    settings.database_path,
                    BASE_DIR / (settings_obj.backup_dir or "backups"),
                    reason="auto_timetable",
                )
        except Exception:
            pass
        db.execute(
            delete(TimetableSlot).where(
                TimetableSlot.term_id == payload.term_id,
                TimetableSlot.program_version_id == payload.program_version_id,
            )
        )
        for slot in result.slots:
            db.add(
                TimetableSlot(
                    term_id=payload.term_id,
                    program_version_id=payload.program_version_id,
                    assignment_id=slot.assignment_id,
                    day=slot.day,
                    period=slot.period,
                    is_locked=slot.is_locked,
                    is_night_shift=slot.period >= settings_obj.night_shift_start_period,
                )
            )
        record_audit(
            db,
            action="DERS_PROGRAMI_DAGIT",
            entity_type="program_version",
            entity_id=payload.program_version_id,
            new_value=f"{len(result.slots)} slot",
        )
        db.commit()

    slots = _list_slot_details(db, payload.term_id, payload.program_version_id)
    return SolveTimetableResponse(
        status=result.status,
        message=result.message,
        solve_time_ms=result.solve_time_ms,
        stats=result.stats,
        slots=slots,
    )


@router.post("/check-move", response_model=CheckMoveResponse)
def check_move_endpoint(
    payload: CheckMoveRequest, db: Session = Depends(get_db)
) -> CheckMoveResponse:
    slot = db.get(TimetableSlot, payload.slot_id)
    if not slot or slot.program_version_id != payload.program_version_id:
        raise HTTPException(status_code=404, detail="Ders slotu bulunamadı.")

    solver_input, _ = _build_solver_input(
        db, payload.term_id, payload.program_version_id
    )
    issues = check_slot_move(
        data=solver_input,
        current_slots=solver_input.previous_slots,
        moving_assignment_id=slot.assignment_id,
        from_day=slot.day,
        from_period=slot.period,
        to_day=payload.target_day,
        to_period=payload.target_period,
    )
    has_err = any(i.level == "error" for i in issues)
    return CheckMoveResponse(
        ok=not has_err,
        issues=[
            PreflightIssueOut(
                level=i.level,
                code=i.code,
                message=i.message,
                entity_type=i.entity_type,
                entity_id=i.entity_id,
            )
            for i in issues
        ],
    )


@router.post("/move", response_model=TimetableSlotDetail)
def move_slot_endpoint(
    payload: MoveSlotRequest, db: Session = Depends(get_db)
) -> TimetableSlotDetail:
    ensure_term_writable(db, payload.term_id)
    slot = db.get(TimetableSlot, payload.slot_id)
    if not slot or slot.program_version_id != payload.program_version_id:
        raise HTTPException(status_code=404, detail="Ders slotu bulunamadı.")
    if slot.is_locked:
        raise HTTPException(
            status_code=400, detail="Kilitli ders saati taşınamaz. Önce kilidi açın."
        )

    solver_input, settings_obj = _build_solver_input(
        db, payload.term_id, payload.program_version_id
    )
    issues = check_slot_move(
        data=solver_input,
        current_slots=solver_input.previous_slots,
        moving_assignment_id=slot.assignment_id,
        from_day=slot.day,
        from_period=slot.period,
        to_day=payload.target_day,
        to_period=payload.target_period,
    )
    errors = [i for i in issues if i.level == "error"]
    if errors and not payload.force:
        raise HTTPException(status_code=400, detail=errors[0].message)

    slot.day = payload.target_day
    slot.period = payload.target_period
    slot.is_night_shift = payload.target_period >= settings_obj.night_shift_start_period
    db.commit()

    all_slots = _list_slot_details(db, payload.term_id, payload.program_version_id)
    updated = next((s for s in all_slots if s.id == slot.id), None)
    if not updated:
        raise HTTPException(status_code=404, detail="Güncellenen slot bulunamadı.")
    return updated


@router.post("/slots/{slot_id}/toggle-lock", response_model=TimetableSlotDetail)
def toggle_slot_lock(slot_id: int, db: Session = Depends(get_db)) -> TimetableSlotDetail:
    slot = db.get(TimetableSlot, slot_id)
    if not slot:
        raise HTTPException(status_code=404, detail="Ders slotu bulunamadı.")
    ensure_term_writable(db, slot.term_id)
    slot.is_locked = not slot.is_locked
    db.commit()

    all_slots = _list_slot_details(db, slot.term_id, slot.program_version_id)
    updated = next((s for s in all_slots if s.id == slot.id), None)
    assert updated is not None
    return updated


@router.get("/compare", response_model=VersionCompareResponse)
def compare_versions(
    term_id: int = Query(...),
    version_a_id: int = Query(...),
    version_b_id: int = Query(...),
    db: Session = Depends(get_db),
) -> VersionCompareResponse:
    ver_a = db.get(ProgramVersion, version_a_id)
    ver_b = db.get(ProgramVersion, version_b_id)
    if not ver_a or not ver_b or ver_a.term_id != term_id or ver_b.term_id != term_id:
        raise HTTPException(status_code=404, detail="Karşılaştırılacak sürümler bulunamadı.")

    slots_a = _list_slot_details(db, term_id, version_a_id)
    slots_b = _list_slot_details(db, term_id, version_b_id)

    map_a: dict[tuple[str, str], set[tuple[int, int]]] = defaultdict(set)
    map_b: dict[tuple[str, str], set[tuple[int, int]]] = defaultdict(set)
    for s in slots_a:
        map_a[(s.class_name, s.subject_name)].add((s.day, s.period))
    for s in slots_b:
        map_b[(s.class_name, s.subject_name)].add((s.day, s.period))

    all_keys = sorted(set(map_a.keys()) | set(map_b.keys()))
    changes: list[VersionDiffItem] = []
    unchanged = 0

    for key in all_keys:
        coords_a = map_a.get(key, set())
        coords_b = map_b.get(key, set())
        if coords_a == coords_b:
            unchanged += len(coords_a)
        elif not coords_a and coords_b:
            changes.append(
                VersionDiffItem(
                    class_name=key[0],
                    subject_name=key[1],
                    change_type="added",
                    detail=f"{len(coords_b)} saat eklendi",
                )
            )
        elif coords_a and not coords_b:
            changes.append(
                VersionDiffItem(
                    class_name=key[0],
                    subject_name=key[1],
                    change_type="removed",
                    detail=f"{len(coords_a)} saat kaldırıldı",
                )
            )
        else:
            unchanged += len(coords_a & coords_b)
            moved_to = sorted(coords_b - coords_a)
            desc = ", ".join(f"{DAY_NAMES[d][:3]} {p}.s" for d, p in moved_to[:4])
            changes.append(
                VersionDiffItem(
                    class_name=key[0],
                    subject_name=key[1],
                    change_type="moved",
                    detail=f"Yeni saatler: {desc}",
                )
            )

    return VersionCompareResponse(
        version_a_name=ver_a.name,
        version_b_name=ver_b.name,
        unchanged_count=unchanged,
        changes=changes,
    )
