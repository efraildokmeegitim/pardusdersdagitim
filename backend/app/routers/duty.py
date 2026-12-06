from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.engines.duty_solver import (
    DutyLocationSpec,
    DutySlot,
    DutySolverInput,
    DutyTeacherSpec,
    solve_duty_schedule,
)
from app.models.core import (
    Assignment,
    ClassRoom,
    DutyAssignment,
    DutyLocation,
    Room,
    Teacher,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable
from app.schemas.duty import (
    DutyAssignmentDetail,
    DutyAssignmentUpdateRequest,
    DutyCandidateRead,
    DutyLocationCreate,
    DutyLocationRead,
    DutyLocationUpdate,
    DutyManualAssignRequest,
    DutyRotateRequest,
    DutySolveRequest,
    DutySolveResponse,
)

router = APIRouter(prefix="/api/duty", tags=["Nöbet Dağıtım"])


def _list_duty_details(
    db: Session, term_id: int, program_version_id: int, rotation_index: int
) -> list[DutyAssignmentDetail]:
    rows = (
        db.execute(
            select(DutyAssignment)
            .where(
                DutyAssignment.term_id == term_id,
                DutyAssignment.program_version_id == program_version_id,
                DutyAssignment.rotation_index == rotation_index,
            )
            .order_by(
                DutyAssignment.day.asc(),
                DutyAssignment.location_id.asc(),
                DutyAssignment.id.asc(),
            )
        )
        .scalars()
        .all()
    )
    if not rows:
        return []

    locs = {
        l.id: l
        for l in db.execute(select(DutyLocation).where(DutyLocation.term_id == term_id))
        .scalars()
        .all()
    }
    teachers = {
        t.id: t
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }

    result: list[DutyAssignmentDetail] = []
    for r in rows:
        loc = locs.get(r.location_id)
        tc = teachers.get(r.teacher_id)
        if not loc or not tc:
            continue
        result.append(
            DutyAssignmentDetail(
                id=r.id,
                rotation_index=r.rotation_index,
                day=r.day,
                location_id=r.location_id,
                location_name=loc.name,
                location_shift=loc.shift,
                teacher_id=r.teacher_id,
                teacher_name=tc.full_name,
                teacher_branch=tc.branch,
                is_locked=r.is_locked,
            )
        )
    return result


def _build_duty_solver_input(
    db: Session,
    term_id: int,
    program_version_id: int,
    target_rotation_index: int,
    source_rotation_index: int | None = None,
) -> DutySolverInput:
    locs_db = (
        db.execute(
            select(DutyLocation).where(
                DutyLocation.term_id == term_id, DutyLocation.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )
    teachers_db = (
        db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    )
    classes_map = {
        c.id: c
        for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id))
        .scalars()
        .all()
    }
    assignments_map = {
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
    tt_slots = (
        db.execute(
            select(TimetableSlot).where(
                TimetableSlot.term_id == term_id,
                TimetableSlot.program_version_id == program_version_id,
            )
        )
        .scalars()
        .all()
    )

    teaching_days_map: dict[int, set[int]] = defaultdict(set)
    teaching_shifts_map: dict[int, dict[int, set[str]]] = defaultdict(
        lambda: defaultdict(set)
    )
    teaching_buildings_map: dict[int, dict[int, set[str]]] = defaultdict(
        lambda: defaultdict(set)
    )
    rooms_map = {
        r.id: r
        for r in db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
    }
    for slot in tt_slots:
        assign = assignments_map.get(slot.assignment_id)
        if not assign:
            continue
        cls = classes_map.get(assign.class_id)
        shift_name = cls.shift if cls else "Tam Gün"
        cls_bldg = cls.building if cls else "Ana Bina"
        for at in assign.teachers:
            teaching_days_map[at.teacher_id].add(slot.day)
            teaching_shifts_map[at.teacher_id][slot.day].add(shift_name)
            room_obj = rooms_map.get(at.room_id) if at.room_id else None
            bldg_name = room_obj.building if room_obj else cls_bldg
            teaching_buildings_map[at.teacher_id][slot.day].add(bldg_name)

    locked_db = (
        db.execute(
            select(DutyAssignment).where(
                DutyAssignment.term_id == term_id,
                DutyAssignment.program_version_id == program_version_id,
                DutyAssignment.rotation_index == target_rotation_index,
                DutyAssignment.is_locked.is_(True),
            )
        )
        .scalars()
        .all()
    )
    prev_db = []
    if source_rotation_index is not None:
        prev_db = (
            db.execute(
                select(DutyAssignment).where(
                    DutyAssignment.term_id == term_id,
                    DutyAssignment.program_version_id == program_version_id,
                    DutyAssignment.rotation_index == source_rotation_index,
                )
            )
            .scalars()
            .all()
        )

    return DutySolverInput(
        locations=[
            DutyLocationSpec(
                id=l.id,
                name=l.name,
                shift=l.shift,
                required_teachers=l.required_teachers,
                building=l.building,
            )
            for l in locs_db
        ],
        teachers=[
            DutyTeacherSpec(
                id=t.id,
                full_name=t.full_name,
                is_active=t.is_active,
                duty_exempt=t.duty_exempt,
                coordinator_days=set(t.coordinator_days),
                teaching_days=teaching_days_map.get(t.id, set()),
                teaching_shifts_by_day=dict(teaching_shifts_map.get(t.id, {})),
                teaching_buildings_by_day=dict(teaching_buildings_map.get(t.id, {})),
            )
            for t in teachers_db
        ],
        locked_slots=[
            DutySlot(
                day=s.day,
                location_id=s.location_id,
                teacher_id=s.teacher_id,
                is_locked=True,
            )
            for s in locked_db
        ],
        previous_rotation_slots=[
            DutySlot(
                day=s.day,
                location_id=s.location_id,
                teacher_id=s.teacher_id,
                is_locked=s.is_locked,
            )
            for s in prev_db
        ],
    )


@router.get("/locations", response_model=list[DutyLocationRead])
def list_duty_locations(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[DutyLocation]:
    return list(
        db.execute(
            select(DutyLocation)
            .where(DutyLocation.term_id == term_id)
            .order_by(DutyLocation.id.asc())
        )
        .scalars()
        .all()
    )


@router.post("/locations", response_model=DutyLocationRead, status_code=201)
def create_duty_location(
    payload: DutyLocationCreate, db: Session = Depends(get_db)
) -> DutyLocation:
    ensure_term_writable(db, payload.term_id)
    loc = DutyLocation(**payload.model_dump())
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return loc


@router.put("/locations/{location_id}", response_model=DutyLocationRead)
def update_duty_location(
    location_id: int, payload: DutyLocationUpdate, db: Session = Depends(get_db)
) -> DutyLocation:
    loc = db.get(DutyLocation, location_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Nöbet yeri bulunamadı.")
    ensure_term_writable(db, loc.term_id)
    for key, value in payload.model_dump().items():
        setattr(loc, key, value)
    db.commit()
    db.refresh(loc)
    return loc


@router.delete("/locations/{location_id}", status_code=204)
def delete_duty_location(location_id: int, db: Session = Depends(get_db)) -> None:
    loc = db.get(DutyLocation, location_id)
    if not loc:
        raise HTTPException(status_code=404, detail="Nöbet yeri bulunamadı.")
    ensure_term_writable(db, loc.term_id)
    db.delete(loc)
    db.commit()


@router.get("/schedule", response_model=list[DutyAssignmentDetail])
def get_duty_schedule(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    rotation_index: int = Query(default=0),
    db: Session = Depends(get_db),
) -> list[DutyAssignmentDetail]:
    return _list_duty_details(db, term_id, program_version_id, rotation_index)


@router.post("/solve", response_model=DutySolveResponse)
def solve_duty_endpoint(
    payload: DutySolveRequest, db: Session = Depends(get_db)
) -> DutySolveResponse:
    ensure_term_writable(db, payload.term_id)
    solver_input = _build_duty_solver_input(
        db=db,
        term_id=payload.term_id,
        program_version_id=payload.program_version_id,
        target_rotation_index=payload.rotation_index,
    )
    res = solve_duty_schedule(solver_input)
    if res.status in ("optimal", "feasible"):
        db.execute(
            delete(DutyAssignment).where(
                DutyAssignment.term_id == payload.term_id,
                DutyAssignment.program_version_id == payload.program_version_id,
                DutyAssignment.rotation_index == payload.rotation_index,
            )
        )
        for item in res.assignments:
            db.add(
                DutyAssignment(
                    term_id=payload.term_id,
                    program_version_id=payload.program_version_id,
                    rotation_index=payload.rotation_index,
                    day=item.day,
                    location_id=item.location_id,
                    teacher_id=item.teacher_id,
                    is_locked=item.is_locked,
                )
            )
        db.commit()

    return DutySolveResponse(
        status=res.status,
        message=res.message,
        solve_time_ms=res.solve_time_ms,
        assignments=_list_duty_details(
            db, payload.term_id, payload.program_version_id, payload.rotation_index
        ),
    )


@router.post("/rotate", response_model=DutySolveResponse)
def rotate_duty_endpoint(
    payload: DutyRotateRequest, db: Session = Depends(get_db)
) -> DutySolveResponse:
    ensure_term_writable(db, payload.term_id)
    solver_input = _build_duty_solver_input(
        db=db,
        term_id=payload.term_id,
        program_version_id=payload.program_version_id,
        target_rotation_index=payload.target_rotation_index,
        source_rotation_index=payload.source_rotation_index,
    )
    res = solve_duty_schedule(solver_input)
    if res.status in ("optimal", "feasible"):
        db.execute(
            delete(DutyAssignment).where(
                DutyAssignment.term_id == payload.term_id,
                DutyAssignment.program_version_id == payload.program_version_id,
                DutyAssignment.rotation_index == payload.target_rotation_index,
            )
        )
        for item in res.assignments:
            db.add(
                DutyAssignment(
                    term_id=payload.term_id,
                    program_version_id=payload.program_version_id,
                    rotation_index=payload.target_rotation_index,
                    day=item.day,
                    location_id=item.location_id,
                    teacher_id=item.teacher_id,
                    is_locked=item.is_locked,
                )
            )
        db.commit()

    return DutySolveResponse(
        status=res.status,
        message=res.message,
        solve_time_ms=res.solve_time_ms,
        assignments=_list_duty_details(
            db,
            payload.term_id,
            payload.program_version_id,
            payload.target_rotation_index,
        ),
    )


@router.post("/schedule/{assignment_id}/toggle-lock", response_model=DutyAssignmentDetail)
def toggle_duty_lock(
    assignment_id: int, db: Session = Depends(get_db)
) -> DutyAssignmentDetail:
    row = db.get(DutyAssignment, assignment_id)
    if not row:
        raise HTTPException(status_code=404, detail="Nöbet kaydı bulunamadı.")
    ensure_term_writable(db, row.term_id)
    row.is_locked = not row.is_locked
    db.commit()

    details = _list_duty_details(
        db, row.term_id, row.program_version_id, row.rotation_index
    )
    updated = next((d for d in details if d.id == row.id), None)
    assert updated is not None
    return updated


@router.post("/schedule/assign", response_model=DutyAssignmentDetail, status_code=201)
def assign_duty_manual(
    payload: DutyManualAssignRequest, db: Session = Depends(get_db)
) -> DutyAssignmentDetail:
    ensure_term_writable(db, payload.term_id)
    loc = db.get(DutyLocation, payload.location_id)
    if not loc or loc.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Nöbet yeri bulunamadı.")
    teacher = db.get(Teacher, payload.teacher_id)
    if not teacher or teacher.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")

    existing_same = db.execute(
        select(DutyAssignment).where(
            DutyAssignment.term_id == payload.term_id,
            DutyAssignment.program_version_id == payload.program_version_id,
            DutyAssignment.rotation_index == payload.rotation_index,
            DutyAssignment.day == payload.day,
            DutyAssignment.location_id == payload.location_id,
            DutyAssignment.teacher_id == payload.teacher_id,
        )
    ).scalar_one_or_none()
    if existing_same:
        raise HTTPException(
            status_code=400,
            detail="Bu öğretmen zaten bu gün ve nöbet yerine atanmış.",
        )

    if not payload.force:
        other_same_day = db.execute(
            select(DutyAssignment).where(
                DutyAssignment.term_id == payload.term_id,
                DutyAssignment.program_version_id == payload.program_version_id,
                DutyAssignment.rotation_index == payload.rotation_index,
                DutyAssignment.day == payload.day,
                DutyAssignment.teacher_id == payload.teacher_id,
            )
        ).scalar_one_or_none()
        if other_same_day:
            raise HTTPException(
                status_code=400,
                detail="Bu öğretmenin aynı gün başka bir nöbet yerinde görevi var.",
            )

    row = DutyAssignment(
        term_id=payload.term_id,
        program_version_id=payload.program_version_id,
        rotation_index=payload.rotation_index,
        day=payload.day,
        location_id=payload.location_id,
        teacher_id=payload.teacher_id,
        is_locked=payload.is_locked,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    details = _list_duty_details(
        db, payload.term_id, payload.program_version_id, payload.rotation_index
    )
    created = next((d for d in details if d.id == row.id), None)
    assert created is not None
    return created


@router.delete("/schedule")
def clear_duty_schedule(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    rotation_index: int = Query(default=0),
    keep_locked: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    ensure_term_writable(db, term_id)
    stmt = delete(DutyAssignment).where(
        DutyAssignment.term_id == term_id,
        DutyAssignment.program_version_id == program_version_id,
        DutyAssignment.rotation_index == rotation_index,
    )
    if keep_locked:
        stmt = stmt.where(DutyAssignment.is_locked.is_(False))
    res = db.execute(stmt)
    db.commit()
    return {"deleted": int(res.rowcount or 0)}


@router.put("/schedule/{assignment_id}", response_model=DutyAssignmentDetail)
def update_duty_assignment(
    assignment_id: int,
    payload: DutyAssignmentUpdateRequest,
    db: Session = Depends(get_db),
) -> DutyAssignmentDetail:
    row = db.get(DutyAssignment, assignment_id)
    if not row:
        raise HTTPException(status_code=404, detail="Nöbet kaydı bulunamadı.")
    ensure_term_writable(db, row.term_id)

    target_day = payload.day if payload.day is not None else row.day
    target_loc_id = payload.location_id if payload.location_id is not None else row.location_id
    target_teacher_id = payload.teacher_id if payload.teacher_id is not None else row.teacher_id

    loc = db.get(DutyLocation, target_loc_id)
    if not loc or loc.term_id != row.term_id:
        raise HTTPException(status_code=404, detail="Nöbet yeri bulunamadı.")
    teacher = db.get(Teacher, target_teacher_id)
    if not teacher or teacher.term_id != row.term_id:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")

    dup = db.execute(
        select(DutyAssignment).where(
            DutyAssignment.id != row.id,
            DutyAssignment.term_id == row.term_id,
            DutyAssignment.program_version_id == row.program_version_id,
            DutyAssignment.rotation_index == row.rotation_index,
            DutyAssignment.day == target_day,
            DutyAssignment.location_id == target_loc_id,
            DutyAssignment.teacher_id == target_teacher_id,
        )
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(
            status_code=400,
            detail="Bu öğretmen zaten hedef gün ve nöbet yerine atanmış.",
        )

    if not payload.force:
        other_same_day = db.execute(
            select(DutyAssignment).where(
                DutyAssignment.id != row.id,
                DutyAssignment.term_id == row.term_id,
                DutyAssignment.program_version_id == row.program_version_id,
                DutyAssignment.rotation_index == row.rotation_index,
                DutyAssignment.day == target_day,
                DutyAssignment.teacher_id == target_teacher_id,
            )
        ).scalar_one_or_none()
        if other_same_day:
            raise HTTPException(
                status_code=400,
                detail="Bu öğretmenin hedef günde başka bir nöbet yerinde görevi var.",
            )

    row.day = target_day
    row.location_id = target_loc_id
    row.teacher_id = target_teacher_id
    if payload.is_locked is not None:
        row.is_locked = payload.is_locked

    db.commit()
    details = _list_duty_details(
        db, row.term_id, row.program_version_id, row.rotation_index
    )
    updated = next((d for d in details if d.id == row.id), None)
    assert updated is not None
    return updated


@router.delete("/schedule/{assignment_id}", status_code=204)
def delete_duty_assignment(
    assignment_id: int, db: Session = Depends(get_db)
) -> None:
    row = db.get(DutyAssignment, assignment_id)
    if not row:
        raise HTTPException(status_code=404, detail="Nöbet kaydı bulunamadı.")
    ensure_term_writable(db, row.term_id)
    db.delete(row)
    db.commit()


@router.get("/candidates", response_model=list[DutyCandidateRead])
def get_duty_candidates(
    term_id: int = Query(...),
    program_version_id: int = Query(...),
    rotation_index: int = Query(default=0),
    day: int = Query(..., ge=0, le=4),
    location_id: int = Query(...),
    db: Session = Depends(get_db),
) -> list[DutyCandidateRead]:
    loc = db.get(DutyLocation, location_id)
    if not loc or loc.term_id != term_id:
        raise HTTPException(status_code=404, detail="Nöbet yeri bulunamadı.")

    solver_input = _build_duty_solver_input(
        db=db,
        term_id=term_id,
        program_version_id=program_version_id,
        target_rotation_index=rotation_index,
    )
    existing_rot = (
        db.execute(
            select(DutyAssignment).where(
                DutyAssignment.term_id == term_id,
                DutyAssignment.program_version_id == program_version_id,
                DutyAssignment.rotation_index == rotation_index,
            )
        )
        .scalars()
        .all()
    )
    loc_name_map = {l.id: l.name for l in solver_input.locations}
    weekly_counts: dict[int, int] = defaultdict(int)
    day_loc_by_teacher: dict[int, str] = {}
    for row in existing_rot:
        weekly_counts[row.teacher_id] += 1
        if row.day == day:
            day_loc_by_teacher[row.teacher_id] = loc_name_map.get(row.location_id, "Başka yer")

    teachers_db = {
        t.id: t
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
        .scalars()
        .all()
    }

    candidates: list[DutyCandidateRead] = []
    for t_spec in solver_input.teachers:
        if not t_spec.is_active:
            continue
        t_obj = teachers_db.get(t_spec.id)
        branch = t_obj.branch if t_obj else ""
        teaches_today = (not t_spec.teaching_days) or (day in t_spec.teaching_days)
        same_building = loc.building in t_spec.teaching_buildings_by_day.get(day, set())
        is_coord_today = day in t_spec.coordinator_days
        has_duty_today = t_spec.id in day_loc_by_teacher
        duty_today_loc = day_loc_by_teacher.get(t_spec.id)

        warnings: list[str] = []
        if t_spec.duty_exempt:
            warnings.append("Nöbetten muaf")
        if has_duty_today:
            warnings.append(f"Aynı gün nöbeti var ({duty_today_loc})")
        if is_coord_today:
            warnings.append("Koordinatörlük günü")
        if t_spec.teaching_days and day not in t_spec.teaching_days:
            warnings.append("Bugün dersi yok")

        eligible = len(warnings) == 0
        candidates.append(
            DutyCandidateRead(
                teacher_id=t_spec.id,
                full_name=t_spec.full_name,
                branch=branch,
                weekly_duty_count=weekly_counts.get(t_spec.id, 0),
                same_building=same_building,
                teaches_today=teaches_today,
                has_duty_today=has_duty_today,
                duty_today_location=duty_today_loc,
                is_coordinator_today=is_coord_today,
                is_exempt=t_spec.duty_exempt,
                eligible=eligible,
                warning=" • ".join(warnings) if warnings else None,
            )
        )

    candidates.sort(
        key=lambda c: (
            not c.eligible,
            not c.same_building,
            not c.teaches_today,
            c.weekly_duty_count,
            c.full_name,
        )
    )
    return candidates
