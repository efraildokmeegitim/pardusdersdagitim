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
    DutyLocationCreate,
    DutyLocationRead,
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
