from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core import (
    Assignment,
    AssignmentTeacher,
    Building,
    CalendarEvent,
    ClassRoom,
    Department,
    ProgramVersion,
    Room,
    SchoolSettings,
    Subject,
    Teacher,
)
from app.routers.terms import ensure_term_writable
from app.services.tr_holidays import seed_tr_holidays_for_term
from app.schemas.definitions import (
    AssignmentCreate,
    AssignmentRead,
    AssignmentUpdate,
    BuildingCreate,
    BuildingRead,
    CalendarEventCreate,
    CalendarEventRead,
    CalendarEventUpdate,
    ClassRoomCreate,
    ClassRoomRead,
    ClassRoomUpdate,
    DepartmentCreate,
    DepartmentRead,
    DepartmentUpdate,
    RoomCreate,
    RoomRead,
    RoomUpdate,
    SchoolSettingsRead,
    SchoolSettingsUpdate,
    SubjectCreate,
    SubjectRead,
    SubjectUpdate,
    TeacherCreate,
    TeacherDeactivateRequest,
    TeacherDeactivateResponse,
    TeacherRead,
    TeacherUpdate,
)

router = APIRouter(prefix="/api", tags=["Temel Tanımlamalar"])


# --- School Settings ---
@router.get("/settings", response_model=SchoolSettingsRead)
def get_school_settings(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> SchoolSettings:
    settings_obj = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    if not settings_obj:
        raise HTTPException(status_code=404, detail="Okul ayarları bulunamadı.")
    return settings_obj


@router.put("/settings", response_model=SchoolSettingsRead)
def update_school_settings(
    payload: SchoolSettingsUpdate,
    term_id: int = Query(...),
    db: Session = Depends(get_db),
) -> SchoolSettings:
    ensure_term_writable(db, term_id)
    settings_obj = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term_id)
    ).scalar_one_or_none()
    if not settings_obj:
        settings_obj = SchoolSettings(term_id=term_id)
        db.add(settings_obj)

    data = payload.model_dump()
    for key, value in data.items():
        setattr(settings_obj, key, value)
    db.commit()
    db.refresh(settings_obj)
    return settings_obj


# --- Departments ---
@router.get("/departments", response_model=list[DepartmentRead])
def list_departments(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[Department]:
    return list(
        db.execute(
            select(Department)
            .where(Department.term_id == term_id)
            .order_by(Department.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/departments", response_model=DepartmentRead, status_code=201)
def create_department(
    payload: DepartmentCreate, db: Session = Depends(get_db)
) -> Department:
    ensure_term_writable(db, payload.term_id)
    dept = Department(**payload.model_dump())
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return dept


@router.put("/departments/{dept_id}", response_model=DepartmentRead)
def update_department(
    dept_id: int, payload: DepartmentUpdate, db: Session = Depends(get_db)
) -> Department:
    dept = db.get(Department, dept_id)
    if not dept:
        raise HTTPException(status_code=404, detail="Alan bulunamadı.")
    ensure_term_writable(db, dept.term_id)
    for key, value in payload.model_dump().items():
        setattr(dept, key, value)
    db.commit()
    db.refresh(dept)
    return dept


@router.delete("/departments/{dept_id}", status_code=204)
def delete_department(dept_id: int, db: Session = Depends(get_db)) -> None:
    dept = db.get(Department, dept_id)
    if not dept:
        raise HTTPException(status_code=404, detail="Alan bulunamadı.")
    ensure_term_writable(db, dept.term_id)
    db.delete(dept)
    db.commit()


# --- Buildings ---
@router.get("/buildings", response_model=list[BuildingRead])
def list_buildings(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[Building]:
    return list(
        db.execute(
            select(Building)
            .where(Building.term_id == term_id)
            .order_by(Building.id.asc())
        )
        .scalars()
        .all()
    )


@router.post("/buildings", response_model=BuildingRead, status_code=201)
def create_building(payload: BuildingCreate, db: Session = Depends(get_db)) -> Building:
    ensure_term_writable(db, payload.term_id)
    b = Building(**payload.model_dump())
    db.add(b)
    db.commit()
    db.refresh(b)
    return b


@router.delete("/buildings/{building_id}", status_code=204)
def delete_building(building_id: int, db: Session = Depends(get_db)) -> None:
    b = db.get(Building, building_id)
    if not b:
        raise HTTPException(status_code=404, detail="Bina / Blok bulunamadı.")
    ensure_term_writable(db, b.term_id)
    db.delete(b)
    db.commit()


# --- Rooms ---
@router.get("/rooms", response_model=list[RoomRead])
def list_rooms(term_id: int = Query(...), db: Session = Depends(get_db)) -> list[Room]:
    return list(
        db.execute(
            select(Room).where(Room.term_id == term_id).order_by(Room.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/rooms", response_model=RoomRead, status_code=201)
def create_room(payload: RoomCreate, db: Session = Depends(get_db)) -> Room:
    ensure_term_writable(db, payload.term_id)
    room = Room(**payload.model_dump())
    db.add(room)
    db.commit()
    db.refresh(room)
    return room


@router.put("/rooms/{room_id}", response_model=RoomRead)
def update_room(
    room_id: int, payload: RoomUpdate, db: Session = Depends(get_db)
) -> Room:
    room = db.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Derslik / Atölye bulunamadı.")
    ensure_term_writable(db, room.term_id)
    for key, value in payload.model_dump().items():
        setattr(room, key, value)
    db.commit()
    db.refresh(room)
    return room


@router.delete("/rooms/{room_id}", status_code=204)
def delete_room(room_id: int, db: Session = Depends(get_db)) -> None:
    room = db.get(Room, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Derslik / Atölye bulunamadı.")
    ensure_term_writable(db, room.term_id)
    db.delete(room)
    db.commit()


# --- Teachers ---
@router.get("/teachers", response_model=list[TeacherRead])
def list_teachers(
    term_id: int = Query(...),
    include_inactive: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> list[Teacher]:
    stmt = select(Teacher).where(Teacher.term_id == term_id)
    if not include_inactive:
        stmt = stmt.where(Teacher.is_active.is_(True))
    return list(
        db.execute(stmt.order_by(Teacher.is_active.desc(), Teacher.full_name.asc()))
        .scalars()
        .all()
    )


@router.post("/teachers", response_model=TeacherRead, status_code=201)
def create_teacher(payload: TeacherCreate, db: Session = Depends(get_db)) -> Teacher:
    ensure_term_writable(db, payload.term_id)
    teacher = Teacher(**payload.model_dump())
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    return teacher


@router.put("/teachers/{teacher_id}", response_model=TeacherRead)
def update_teacher(
    teacher_id: int, payload: TeacherUpdate, db: Session = Depends(get_db)
) -> Teacher:
    teacher = db.get(Teacher, teacher_id)
    if not teacher:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")
    ensure_term_writable(db, teacher.term_id)
    for key, value in payload.model_dump().items():
        setattr(teacher, key, value)
    db.commit()
    db.refresh(teacher)
    return teacher


@router.delete("/teachers/{teacher_id}", status_code=204)
def delete_teacher(teacher_id: int, db: Session = Depends(get_db)) -> None:
    teacher = db.get(Teacher, teacher_id)
    if not teacher:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")
    ensure_term_writable(db, teacher.term_id)
    db.delete(teacher)
    db.commit()


@router.post("/teachers/{teacher_id}/deactivate", response_model=TeacherDeactivateResponse)
def deactivate_teacher(
    teacher_id: int,
    payload: TeacherDeactivateRequest,
    db: Session = Depends(get_db),
) -> TeacherDeactivateResponse:
    """Dönem ortasında ayrılan öğretmeni pasife alır ve seçili program sürümündeki derslerini devreder."""
    teacher = db.get(Teacher, teacher_id)
    if not teacher:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")
    ensure_term_writable(db, teacher.term_id)

    teacher.is_active = False
    teacher.end_date = payload.end_date
    teacher.status_note = payload.status_note

    transferred = 0
    if payload.replacement_teacher_id is not None:
        replacement = db.get(Teacher, payload.replacement_teacher_id)
        if not replacement or replacement.term_id != teacher.term_id:
            raise HTTPException(
                status_code=404, detail="Derslerin devredileceği öğretmen bulunamadı."
            )
        if replacement.id == teacher.id:
            raise HTTPException(
                status_code=400, detail="Öğretmen kendi üzerine devredilemez."
            )

        target_version_id = payload.program_version_id
        if target_version_id is None:
            active_ver = db.execute(
                select(ProgramVersion)
                .where(
                    ProgramVersion.term_id == teacher.term_id,
                    ProgramVersion.status == "active",
                )
                .order_by(ProgramVersion.id.desc())
            ).scalar_one_or_none()
            if active_ver:
                target_version_id = active_ver.id

        if target_version_id is not None:
            ver = db.get(ProgramVersion, target_version_id)
            if not ver or ver.term_id != teacher.term_id:
                raise HTTPException(
                    status_code=404, detail="Hedef program sürümü bulunamadı."
                )
            at_rows = (
                db.execute(
                    select(AssignmentTeacher)
                    .join(Assignment, AssignmentTeacher.assignment_id == Assignment.id)
                    .where(
                        Assignment.program_version_id == target_version_id,
                        AssignmentTeacher.teacher_id == teacher.id,
                    )
                )
                .scalars()
                .all()
            )
            for row in at_rows:
                row.teacher_id = replacement.id
                transferred += 1

    db.commit()
    db.refresh(teacher)
    return TeacherDeactivateResponse(
        teacher=TeacherRead.model_validate(teacher),
        transferred_assignments=transferred,
    )


# --- Classes ---
@router.get("/classes", response_model=list[ClassRoomRead])
def list_classes(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[ClassRoom]:
    return list(
        db.execute(
            select(ClassRoom)
            .where(ClassRoom.term_id == term_id)
            .order_by(ClassRoom.grade_level.asc(), ClassRoom.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/classes", response_model=ClassRoomRead, status_code=201)
def create_class(payload: ClassRoomCreate, db: Session = Depends(get_db)) -> ClassRoom:
    ensure_term_writable(db, payload.term_id)
    cls_obj = ClassRoom(**payload.model_dump())
    db.add(cls_obj)
    db.commit()
    db.refresh(cls_obj)
    return cls_obj


@router.put("/classes/{class_id}", response_model=ClassRoomRead)
def update_class(
    class_id: int, payload: ClassRoomUpdate, db: Session = Depends(get_db)
) -> ClassRoom:
    cls_obj = db.get(ClassRoom, class_id)
    if not cls_obj:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı.")
    ensure_term_writable(db, cls_obj.term_id)
    for key, value in payload.model_dump().items():
        setattr(cls_obj, key, value)
    db.commit()
    db.refresh(cls_obj)
    return cls_obj


@router.delete("/classes/{class_id}", status_code=204)
def delete_class(class_id: int, db: Session = Depends(get_db)) -> None:
    cls_obj = db.get(ClassRoom, class_id)
    if not cls_obj:
        raise HTTPException(status_code=404, detail="Sınıf bulunamadı.")
    ensure_term_writable(db, cls_obj.term_id)
    db.delete(cls_obj)
    db.commit()


# --- Subjects ---
@router.get("/subjects", response_model=list[SubjectRead])
def list_subjects(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[Subject]:
    return list(
        db.execute(
            select(Subject).where(Subject.term_id == term_id).order_by(Subject.name.asc())
        )
        .scalars()
        .all()
    )


@router.post("/subjects", response_model=SubjectRead, status_code=201)
def create_subject(payload: SubjectCreate, db: Session = Depends(get_db)) -> Subject:
    ensure_term_writable(db, payload.term_id)
    subj = Subject(**payload.model_dump())
    db.add(subj)
    db.commit()
    db.refresh(subj)
    return subj


@router.put("/subjects/{subject_id}", response_model=SubjectRead)
def update_subject(
    subject_id: int, payload: SubjectUpdate, db: Session = Depends(get_db)
) -> Subject:
    subj = db.get(Subject, subject_id)
    if not subj:
        raise HTTPException(status_code=404, detail="Ders bulunamadı.")
    ensure_term_writable(db, subj.term_id)
    for key, value in payload.model_dump().items():
        setattr(subj, key, value)
    db.commit()
    db.refresh(subj)
    return subj


@router.delete("/subjects/{subject_id}", status_code=204)
def delete_subject(subject_id: int, db: Session = Depends(get_db)) -> None:
    subj = db.get(Subject, subject_id)
    if not subj:
        raise HTTPException(status_code=404, detail="Ders bulunamadı.")
    ensure_term_writable(db, subj.term_id)
    db.delete(subj)
    db.commit()


# --- Assignments ---
@router.get("/assignments", response_model=list[AssignmentRead])
def list_assignments(
    term_id: int = Query(...),
    program_version_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[Assignment]:
    stmt = select(Assignment).where(Assignment.term_id == term_id)
    if program_version_id is not None:
        stmt = stmt.where(Assignment.program_version_id == program_version_id)
    return list(db.execute(stmt.order_by(Assignment.id.asc())).scalars().all())


@router.post("/assignments", response_model=AssignmentRead, status_code=201)
def create_assignment(
    payload: AssignmentCreate, db: Session = Depends(get_db)
) -> Assignment:
    ensure_term_writable(db, payload.term_id)
    ver = db.get(ProgramVersion, payload.program_version_id)
    if not ver or ver.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    assign = Assignment(
        term_id=payload.term_id,
        program_version_id=payload.program_version_id,
        class_id=payload.class_id,
        subject_id=payload.subject_id,
        weekly_hours=payload.weekly_hours,
        block_pattern=payload.block_pattern,
        group_count=payload.group_count,
    )
    db.add(assign)
    db.flush()

    for t_in in payload.teachers:
        db.add(
            AssignmentTeacher(
                assignment_id=assign.id,
                teacher_id=t_in.teacher_id,
                room_id=t_in.room_id,
                group_label=t_in.group_label,
            )
        )
    db.commit()
    db.refresh(assign)
    return assign


@router.put("/assignments/{assignment_id}", response_model=AssignmentRead)
def update_assignment(
    assignment_id: int, payload: AssignmentUpdate, db: Session = Depends(get_db)
) -> Assignment:
    assign = db.get(Assignment, assignment_id)
    if not assign:
        raise HTTPException(status_code=404, detail="Ders ataması bulunamadı.")
    ensure_term_writable(db, assign.term_id)

    assign.class_id = payload.class_id
    assign.subject_id = payload.subject_id
    assign.weekly_hours = payload.weekly_hours
    assign.block_pattern = payload.block_pattern
    assign.group_count = payload.group_count

    assign.teachers.clear()
    db.flush()
    for t_in in payload.teachers:
        assign.teachers.append(
            AssignmentTeacher(
                teacher_id=t_in.teacher_id,
                room_id=t_in.room_id,
                group_label=t_in.group_label,
            )
        )
    db.commit()
    db.refresh(assign)
    return assign


@router.delete("/assignments/{assignment_id}", status_code=204)
def delete_assignment(assignment_id: int, db: Session = Depends(get_db)) -> None:
    assign = db.get(Assignment, assignment_id)
    if not assign:
        raise HTTPException(status_code=404, detail="Ders ataması bulunamadı.")
    ensure_term_writable(db, assign.term_id)
    db.delete(assign)
    db.commit()


# --- Calendar Events ---
@router.get("/calendar-events", response_model=list[CalendarEventRead])
def list_calendar_events(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[CalendarEvent]:
    return list(
        db.execute(
            select(CalendarEvent)
            .where(CalendarEvent.term_id == term_id)
            .order_by(CalendarEvent.start_date.asc())
        )
        .scalars()
        .all()
    )


@router.post("/calendar-events", response_model=CalendarEventRead, status_code=201)
def create_calendar_event(
    payload: CalendarEventCreate, db: Session = Depends(get_db)
) -> CalendarEvent:
    ensure_term_writable(db, payload.term_id)
    ev = CalendarEvent(**payload.model_dump())
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


@router.post("/calendar-events/seed-tr-holidays", response_model=list[CalendarEventRead])
def seed_tr_holidays(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[CalendarEvent]:
    term = ensure_term_writable(db, term_id)
    events = seed_tr_holidays_for_term(db, term)
    db.commit()
    return events


@router.put("/calendar-events/{event_id}", response_model=CalendarEventRead)
def update_calendar_event(
    event_id: int, payload: CalendarEventUpdate, db: Session = Depends(get_db)
) -> CalendarEvent:
    ev = db.get(CalendarEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Takvim kaydı bulunamadı.")
    ensure_term_writable(db, ev.term_id)
    for key, value in payload.model_dump().items():
        setattr(ev, key, value)
    db.commit()
    db.refresh(ev)
    return ev


@router.delete("/calendar-events/{event_id}", status_code=204)
def delete_calendar_event(event_id: int, db: Session = Depends(get_db)) -> None:
    ev = db.get(CalendarEvent, event_id)
    if not ev:
        raise HTTPException(status_code=404, detail="Takvim kaydı bulunamadı.")
    ensure_term_writable(db, ev.term_id)
    db.delete(ev)
    db.commit()
