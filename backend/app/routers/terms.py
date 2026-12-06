from datetime import date, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core import (
    AcademicTerm,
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
    TimetableSlot,
)
from app.schemas.definitions import (
    AcademicTermCreate,
    AcademicTermRead,
    ProgramVersionActivateRequest,
    ProgramVersionCreate,
    ProgramVersionRead,
    TermCloneRequest,
    TermSummaryStats,
)

router = APIRouter(prefix="/api/terms", tags=["Dönem ve Program Sürümleri"])


def ensure_term_writable(db: Session, term_id: int) -> AcademicTerm:
    """Dönemin var olduğunu ve salt-okunur arşiv olmadığını doğrular."""
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Eğitim-öğretim dönemi bulunamadı.")
    if term.is_readonly:
        raise HTTPException(
            status_code=400,
            detail="Arşivlenmiş (salt-okunur) dönemde değişiklik yapılamaz.",
        )
    return term


def _clone_assignments(
    db: Session,
    term_id: int,
    source_version_id: int,
    target_version_id: int,
    class_map: dict[int, int] | None = None,
    subject_map: dict[int, int] | None = None,
    teacher_map: dict[int, int] | None = None,
    room_map: dict[int, int] | None = None,
) -> None:
    src_assignments = (
        db.execute(
            select(Assignment).where(Assignment.program_version_id == source_version_id)
        )
        .scalars()
        .all()
    )
    assignment_map: dict[int, int] = {}
    for src in src_assignments:
        new_class_id = class_map[src.class_id] if class_map else src.class_id
        new_subject_id = subject_map[src.subject_id] if subject_map else src.subject_id
        new_assign = Assignment(
            term_id=term_id,
            program_version_id=target_version_id,
            class_id=new_class_id,
            subject_id=new_subject_id,
            weekly_hours=src.weekly_hours,
            block_pattern=src.block_pattern,
            group_count=src.group_count,
        )
        db.add(new_assign)
        db.flush()
        assignment_map[src.id] = new_assign.id

        for at in src.teachers:
            new_teacher_id = (
                teacher_map[at.teacher_id]
                if teacher_map and at.teacher_id in teacher_map
                else at.teacher_id
            )
            if teacher_map and at.teacher_id not in teacher_map:
                continue
            new_room_id = (
                room_map.get(at.room_id)
                if room_map and at.room_id is not None
                else at.room_id
            )
            db.add(
                AssignmentTeacher(
                    assignment_id=new_assign.id,
                    teacher_id=new_teacher_id,
                    room_id=new_room_id,
                    group_label=at.group_label,
                )
            )

    src_slots = (
        db.execute(
            select(TimetableSlot).where(
                TimetableSlot.program_version_id == source_version_id
            )
        )
        .scalars()
        .all()
    )
    for slot in src_slots:
        mapped_assign_id = assignment_map.get(slot.assignment_id)
        if mapped_assign_id is not None:
            db.add(
                TimetableSlot(
                    term_id=term_id,
                    program_version_id=target_version_id,
                    assignment_id=mapped_assign_id,
                    day=slot.day,
                    period=slot.period,
                    is_locked=slot.is_locked,
                    is_night_shift=slot.is_night_shift,
                )
            )


@router.get("", response_model=list[AcademicTermRead])
def list_terms(db: Session = Depends(get_db)) -> list[AcademicTerm]:
    return list(
        db.execute(select(AcademicTerm).order_by(AcademicTerm.id.desc())).scalars().all()
    )


@router.post("", response_model=AcademicTermRead, status_code=201)
def create_term(
    payload: AcademicTermCreate, db: Session = Depends(get_db)
) -> AcademicTerm:
    existing = db.execute(
        select(AcademicTerm).where(AcademicTerm.name == payload.name)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=400, detail="Bu isimde bir dönem zaten mevcut.")

    if payload.is_active:
        for t in db.execute(select(AcademicTerm)).scalars().all():
            t.is_active = False

    term = AcademicTerm(
        name=payload.name,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_active=payload.is_active,
        is_readonly=False,
    )
    db.add(term)
    db.flush()

    db.add(SchoolSettings(term_id=term.id))
    from app.services.tr_holidays import seed_tr_holidays_for_term

    seed_tr_holidays_for_term(db, term)
    db.add(
        ProgramVersion(
            term_id=term.id,
            name="1. Program (Dönem Başı)",
            effective_from=payload.start_date,
            status="active",
            notes="Varsayılan dönem başı programı",
        )
    )
    db.commit()
    db.refresh(term)
    return term


@router.post("/{term_id}/activate", response_model=AcademicTermRead)
def activate_term(term_id: int, db: Session = Depends(get_db)) -> AcademicTerm:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    for t in db.execute(select(AcademicTerm)).scalars().all():
        t.is_active = t.id == term_id
    db.commit()
    db.refresh(term)
    return term


@router.post("/{term_id}/archive", response_model=AcademicTermRead)
def archive_term(term_id: int, db: Session = Depends(get_db)) -> AcademicTerm:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    term.is_readonly = True
    term.is_active = False
    db.commit()
    db.refresh(term)
    return term


@router.post("/{term_id}/clone", response_model=AcademicTermRead, status_code=201)
def clone_term(
    term_id: int, payload: TermCloneRequest, db: Session = Depends(get_db)
) -> AcademicTerm:
    source = db.get(AcademicTerm, term_id)
    if not source:
        raise HTTPException(status_code=404, detail="Kaynak dönem bulunamadı.")

    dup = db.execute(
        select(AcademicTerm).where(AcademicTerm.name == payload.name)
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="Hedef dönem adı zaten kullanımda.")

    for t in db.execute(select(AcademicTerm)).scalars().all():
        t.is_active = False

    new_term = AcademicTerm(
        name=payload.name,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_active=True,
        is_readonly=False,
    )
    db.add(new_term)
    db.flush()

    src_settings = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == source.id)
    ).scalar_one_or_none()
    if src_settings:
        db.add(
            SchoolSettings(
                term_id=new_term.id,
                school_name=src_settings.school_name,
                school_type=src_settings.school_type,
                shift_mode=src_settings.shift_mode,
                institution_code=src_settings.institution_code,
                principal_name=src_settings.principal_name,
                vice_principal_names=list(src_settings.vice_principal_names),
                max_daily_periods=src_settings.max_daily_periods,
                night_shift_start_period=src_settings.night_shift_start_period,
                bell_schedule_mon_thu=list(src_settings.bell_schedule_mon_thu),
                bell_schedule_fri=list(src_settings.bell_schedule_fri),
                bell_schedule_by_day={
                    k: list(v) for k, v in (src_settings.bell_schedule_by_day or {}).items()
                },
                backup_dir=src_settings.backup_dir,
                legislation_params=dict(src_settings.legislation_params),
            )
        )
    else:
        db.add(SchoolSettings(term_id=new_term.id))

    for b in db.execute(select(Building).where(Building.term_id == source.id)).scalars().all():
        db.add(
            Building(
                term_id=new_term.id,
                name=b.name,
                code=b.code,
                description=b.description,
            )
        )

    dept_map: dict[int, int] = {}
    for d in db.execute(select(Department).where(Department.term_id == source.id)).scalars().all():
        nd = Department(term_id=new_term.id, name=d.name, code=d.code)
        db.add(nd)
        db.flush()
        dept_map[d.id] = nd.id

    room_map: dict[int, int] = {}
    for r in db.execute(select(Room).where(Room.term_id == source.id)).scalars().all():
        nr = Room(
            term_id=new_term.id,
            name=r.name,
            building=r.building,
            room_type=r.room_type,
            capacity=r.capacity,
            department_id=dept_map.get(r.department_id) if r.department_id else None,
            closed_slots=dict(r.closed_slots),
        )
        db.add(nr)
        db.flush()
        room_map[r.id] = nr.id

    teacher_map: dict[int, int] = {}
    for tc in (
        db.execute(
            select(Teacher).where(Teacher.term_id == source.id, Teacher.is_active.is_(True))
        )
        .scalars()
        .all()
    ):
        nt = Teacher(
            term_id=new_term.id,
            full_name=tc.full_name,
            tc_no=tc.tc_no,
            branch=tc.branch,
            cadre_type=tc.cadre_type,
            education_level=tc.education_level,
            salary_hours=tc.salary_hours,
            max_ekders=tc.max_ekders,
            chief_type=tc.chief_type,
            coordinator_hours=tc.coordinator_hours,
            coordinator_days=list(tc.coordinator_days),
            duty_exempt=tc.duty_exempt,
            has_class_guidance=tc.has_class_guidance,
            has_club=tc.has_club,
            dyk_hours=tc.dyk_hours,
            exercise_hours=tc.exercise_hours,
            closed_slots=dict(tc.closed_slots),
            start_date=payload.start_date,
            is_active=True,
        )
        db.add(nt)
        db.flush()
        teacher_map[tc.id] = nt.id

    for d in db.execute(select(Department).where(Department.term_id == source.id)).scalars().all():
        if d.chief_teacher_id and d.chief_teacher_id in teacher_map:
            new_d = db.get(Department, dept_map[d.id])
            if new_d:
                new_d.chief_teacher_id = teacher_map[d.chief_teacher_id]

    class_map: dict[int, int] = {}
    for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == source.id)).scalars().all():
        nc = ClassRoom(
            term_id=new_term.id,
            name=c.name,
            building=c.building,
            grade_level=c.grade_level,
            shift=c.shift,
            department_id=dept_map.get(c.department_id) if c.department_id else None,
            homeroom_teacher_id=teacher_map.get(c.homeroom_teacher_id)
            if c.homeroom_teacher_id
            else None,
            daily_hours_matrix=dict(c.daily_hours_matrix),
            ibe_days=list(c.ibe_days),
        )
        db.add(nc)
        db.flush()
        class_map[c.id] = nc.id

    subject_map: dict[int, int] = {}
    for s in db.execute(select(Subject).where(Subject.term_id == source.id)).scalars().all():
        ns = Subject(
            term_id=new_term.id,
            name=s.name,
            short_code=s.short_code,
            weekly_hours=s.weekly_hours,
            default_block_pattern=s.default_block_pattern,
            is_workshop_group=s.is_workshop_group,
            required_room_type=s.required_room_type,
        )
        db.add(ns)
        db.flush()
        subject_map[s.id] = ns.id

    new_version = ProgramVersion(
        term_id=new_term.id,
        name="1. Program (Dönem Başı)",
        effective_from=payload.start_date,
        status="active",
        notes=f"'{source.name}' döneminden kopyalandı",
    )
    db.add(new_version)
    db.flush()

    src_version = db.execute(
        select(ProgramVersion)
        .where(ProgramVersion.term_id == source.id)
        .order_by(
            (ProgramVersion.status == "active").desc(),
            ProgramVersion.id.desc(),
        )
    ).scalar_one_or_none()
    if src_version:
        _clone_assignments(
            db=db,
            term_id=new_term.id,
            source_version_id=src_version.id,
            target_version_id=new_version.id,
            class_map=class_map,
            subject_map=subject_map,
            teacher_map=teacher_map,
            room_map=room_map,
        )

    db.commit()
    db.refresh(new_term)
    return new_term


@router.get("/{term_id}/summary", response_model=TermSummaryStats)
def get_term_summary(term_id: int, db: Session = Depends(get_db)) -> TermSummaryStats:
    if not db.get(AcademicTerm, term_id):
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")

    teachers = db.execute(select(Teacher).where(Teacher.term_id == term_id)).scalars().all()
    active_count = sum(1 for t in teachers if t.is_active)
    inactive_count = len(teachers) - active_count

    active_ver = db.execute(
        select(ProgramVersion)
        .where(ProgramVersion.term_id == term_id, ProgramVersion.status == "active")
        .order_by(ProgramVersion.id.desc())
    ).scalar_one_or_none()
    assign_count = 0
    if active_ver:
        assign_count = len(
            db.execute(
                select(Assignment).where(Assignment.program_version_id == active_ver.id)
            )
            .scalars()
            .all()
        )

    return TermSummaryStats(
        teachers_active=active_count,
        teachers_inactive=inactive_count,
        classes=len(db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id)).scalars().all()),
        rooms=len(db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()),
        departments=len(
            db.execute(select(Department).where(Department.term_id == term_id)).scalars().all()
        ),
        subjects=len(db.execute(select(Subject).where(Subject.term_id == term_id)).scalars().all()),
        assignments=assign_count,
        program_versions=len(
            db.execute(select(ProgramVersion).where(ProgramVersion.term_id == term_id))
            .scalars()
            .all()
        ),
    )


@router.post("/seed-demo", response_model=AcademicTermRead)
def seed_demo_data(db: Session = Depends(get_db)) -> AcademicTerm:
    from app.seed_data import seed_mtal_demo

    return seed_mtal_demo(db)


# --- Program Versions ---
@router.get("/{term_id}/versions", response_model=list[ProgramVersionRead])
def list_program_versions(
    term_id: int, db: Session = Depends(get_db)
) -> list[ProgramVersion]:
    if not db.get(AcademicTerm, term_id):
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")
    return list(
        db.execute(
            select(ProgramVersion)
            .where(ProgramVersion.term_id == term_id)
            .order_by(ProgramVersion.id.asc())
        )
        .scalars()
        .all()
    )


@router.post("/{term_id}/versions", response_model=ProgramVersionRead, status_code=201)
def create_program_version(
    term_id: int, payload: ProgramVersionCreate, db: Session = Depends(get_db)
) -> ProgramVersion:
    ensure_term_writable(db, term_id)

    version = ProgramVersion(
        term_id=term_id,
        name=payload.name,
        effective_from=payload.effective_from,
        status="draft",
        notes=payload.notes,
    )
    db.add(version)
    db.flush()

    if payload.source_version_id is not None:
        src = db.get(ProgramVersion, payload.source_version_id)
        if not src or src.term_id != term_id:
            raise HTTPException(status_code=404, detail="Kaynak program sürümü bulunamadı.")
        _clone_assignments(
            db=db,
            term_id=term_id,
            source_version_id=src.id,
            target_version_id=version.id,
        )

    db.commit()
    db.refresh(version)
    return version


@router.post("/{term_id}/versions/{version_id}/activate", response_model=ProgramVersionRead)
def activate_program_version(
    term_id: int,
    version_id: int,
    payload: ProgramVersionActivateRequest,
    db: Session = Depends(get_db),
) -> ProgramVersion:
    ensure_term_writable(db, term_id)
    target = db.get(ProgramVersion, version_id)
    if not target or target.term_id != term_id:
        raise HTTPException(status_code=404, detail="Program sürümü bulunamadı.")

    eff_date = date.fromisoformat(payload.effective_from)
    prev_end_str = (eff_date - timedelta(days=1)).isoformat()

    existing_versions = (
        db.execute(select(ProgramVersion).where(ProgramVersion.term_id == term_id))
        .scalars()
        .all()
    )
    for v in existing_versions:
        if v.id == target.id:
            continue
        if v.status == "active":
            v.status = "archived"
            if not v.effective_to:
                v.effective_to = prev_end_str

    target.status = "active"
    target.effective_from = payload.effective_from
    target.effective_to = None
    db.commit()
    db.refresh(target)
    return target
