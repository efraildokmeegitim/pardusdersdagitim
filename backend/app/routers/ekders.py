import calendar
from collections import defaultdict
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import BASE_DIR, settings
from app.database import get_db
from app.services.audit import record_audit
from app.services.backup import create_backup
from app.engines.ekders_calc import (
    SUMMED_FIELDS,
    CalendarEventEntry,
    CommissionEntry,
    DailySlotEntry,
    LeaveEntry,
    LegislationParams,
    TeacherEkDersInput,
    TeacherMonthlyResult,
    apply_manual_overrides,
    calculate_teacher_monthly_ekders,
)
from app.models.core import (
    Assignment,
    CalendarEvent,
    CourseGroup,
    DutyAssignment,
    EkDersMonthly,
    ExamCommission,
    ProgramVersion,
    SchoolSettings,
    Substitution,
    Teacher,
    TeacherLeave,
    TimetableSlot,
)
from app.routers.terms import ensure_term_writable
from app.schemas.ekders import (
    EkDersCalculateRequest,
    EkDersMonthlyRead,
    EkDersOverrideRequest,
    ExamCommissionBulkCreate,
    ExamCommissionCreate,
    ExamCommissionRead,
)

router = APIRouter(prefix="/api/ekders", tags=["Ek Ders"])


def _to_monthly_read(row: EkDersMonthly, teacher: Teacher | None) -> EkDersMonthlyRead:
    return EkDersMonthlyRead(
        id=row.id,
        term_id=row.term_id,
        year=row.year,
        month=row.month,
        teacher_id=row.teacher_id,
        teacher_name=teacher.full_name if teacher else f"#{row.teacher_id}",
        teacher_branch=teacher.branch if teacher else "",
        cadre_type=teacher.cadre_type if teacher else "",
        education_level=teacher.education_level if teacher else "Lisans",
        is_finalized=row.is_finalized,
        daily_hours=dict(row.daily_hours),
        gunduz_101=row.gunduz_101,
        gece_102=row.gece_102,
        hazirlik_planlama=row.hazirlik_planlama,
        seflik=row.seflik,
        koordinatorluk=row.koordinatorluk,
        nobet=row.nobet,
        ikame=row.ikame,
        rehberlik_kulup=row.rehberlik_kulup,
        dyk=row.dyk,
        egzersiz=row.egzersiz,
        sinav_gorevi=row.sinav_gorevi,
        btr_rehber_sabit=row.btr_rehber_sabit,
        yl_dr_esas_saat=row.yl_dr_esas_saat,
        yl_dr_bonus_pct=row.yl_dr_bonus_pct,
        sgk_days=row.sgk_days,
        total_hours=row.total_hours,
        manual_overrides=dict(row.manual_overrides),
    )


@router.get("/commissions", response_model=list[ExamCommissionRead])
def list_commissions(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[ExamCommissionRead]:
    rows = (
        db.execute(
            select(ExamCommission)
            .where(ExamCommission.term_id == term_id)
            .order_by(ExamCommission.exam_date.desc(), ExamCommission.id.desc())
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
    return [
        ExamCommissionRead(
            id=r.id,
            term_id=r.term_id,
            teacher_id=r.teacher_id,
            teacher_name=teachers[r.teacher_id].full_name
            if r.teacher_id in teachers
            else f"#{r.teacher_id}",
            exam_date=r.exam_date,
            exam_type=r.exam_type,
            exam_name=r.exam_name,
            role=r.role,
            hours=r.hours,
        )
        for r in rows
    ]


@router.post("/commissions", response_model=ExamCommissionRead, status_code=201)
def create_commission(
    payload: ExamCommissionCreate, db: Session = Depends(get_db)
) -> ExamCommissionRead:
    ensure_term_writable(db, payload.term_id)
    teacher = db.get(Teacher, payload.teacher_id)
    if not teacher or teacher.term_id != payload.term_id:
        raise HTTPException(status_code=404, detail="Öğretmen bulunamadı.")
    obj = ExamCommission(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return ExamCommissionRead(
        id=obj.id,
        term_id=obj.term_id,
        teacher_id=obj.teacher_id,
        teacher_name=teacher.full_name,
        exam_date=obj.exam_date,
        exam_type=obj.exam_type,
        exam_name=obj.exam_name,
        role=obj.role,
        hours=obj.hours,
    )


@router.post("/commissions/bulk", response_model=list[ExamCommissionRead], status_code=201)
def create_commissions_bulk(
    payload: ExamCommissionBulkCreate, db: Session = Depends(get_db)
) -> list[ExamCommissionRead]:
    ensure_term_writable(db, payload.term_id)
    teachers = {
        t.id: t
        for t in db.execute(select(Teacher).where(Teacher.term_id == payload.term_id))
        .scalars()
        .all()
    }
    created: list[ExamCommissionRead] = []
    for tid in payload.teacher_ids:
        t = teachers.get(tid)
        if not t:
            continue
        obj = ExamCommission(
            term_id=payload.term_id,
            teacher_id=tid,
            exam_date=payload.exam_date,
            exam_type=payload.exam_type,
            exam_name=payload.exam_name,
            role=payload.role,
            hours=payload.hours,
        )
        db.add(obj)
        db.flush()
        created.append(
            ExamCommissionRead(
                id=obj.id,
                term_id=obj.term_id,
                teacher_id=obj.teacher_id,
                teacher_name=t.full_name,
                exam_date=obj.exam_date,
                exam_type=obj.exam_type,
                exam_name=obj.exam_name,
                role=obj.role,
                hours=obj.hours,
            )
        )

    record_audit(
        db,
        action="SINAV_KOMISYONU_TOPLU_EKLE",
        entity_type="exam_commission",
        new_value=f"{payload.exam_type}: {payload.exam_name} ({len(created)} öğretmen, {payload.hours}s)",
    )
    db.commit()
    return created


@router.delete("/commissions/{comm_id}", status_code=204)
def delete_commission(comm_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(ExamCommission, comm_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Sınav komisyon kaydı bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


@router.post("/calculate", response_model=list[EkDersMonthlyRead])
def calculate_monthly_ekders_endpoint(
    payload: EkDersCalculateRequest, db: Session = Depends(get_db)
) -> list[EkDersMonthlyRead]:
    ensure_term_writable(db, payload.term_id)
    settings_obj = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == payload.term_id)
    ).scalar_one_or_none()
    try:
        if settings.database_path.exists():
            b_dir = BASE_DIR / (settings_obj.backup_dir if settings_obj else "backups")
            create_backup(settings.database_path, b_dir, reason="auto_ekders")
    except Exception:
        pass
    params = LegislationParams.from_dict(
        settings_obj.legislation_params if settings_obj else None
    )

    teachers = (
        db.execute(
            select(Teacher)
            .where(Teacher.term_id == payload.term_id)
            .order_by(Teacher.full_name.asc())
        )
        .scalars()
        .all()
    )
    versions = (
        db.execute(
            select(ProgramVersion)
            .where(ProgramVersion.term_id == payload.term_id)
            .order_by(ProgramVersion.id.desc())
        )
        .scalars()
        .all()
    )

    def _version_for_date(d_str: str) -> ProgramVersion | None:
        for v in versions:
            if v.effective_from and v.effective_from <= d_str:
                if not v.effective_to or d_str <= v.effective_to:
                    return v
        return next((v for v in versions if v.status == "active"), versions[0] if versions else None)

    # Tüm sürümlerin ders ve nöbet haritalarını önceden belleğe al
    assign_by_ver: dict[int, dict[int, Assignment]] = defaultdict(dict)
    for a in (
        db.execute(select(Assignment).where(Assignment.term_id == payload.term_id))
        .scalars()
        .all()
    ):
        assign_by_ver[a.program_version_id][a.id] = a

    slots_by_ver_day: dict[tuple[int, int], list[TimetableSlot]] = defaultdict(list)
    for s in (
        db.execute(select(TimetableSlot).where(TimetableSlot.term_id == payload.term_id))
        .scalars()
        .all()
    ):
        slots_by_ver_day[(s.program_version_id, s.day)].append(s)

    duties_by_ver_day: dict[tuple[int, int], set[int]] = defaultdict(set)
    for d_row in (
        db.execute(
            select(DutyAssignment).where(
                DutyAssignment.term_id == payload.term_id,
                DutyAssignment.rotation_index == 0,
            )
        )
        .scalars()
        .all()
    ):
        duties_by_ver_day[(d_row.program_version_id, d_row.day)].add(d_row.teacher_id)

    # Ayın her günü için öğretmen bazlı slot & nöbet haritası kur
    _, num_days = calendar.monthrange(payload.year, payload.month)
    teacher_slots_by_date: dict[int, dict[str, list[DailySlotEntry]]] = defaultdict(
        lambda: defaultdict(list)
    )
    teacher_duty_dates: dict[int, set[str]] = defaultdict(set)

    for day_num in range(1, num_days + 1):
        d = date(payload.year, payload.month, day_num)
        wd = d.weekday()
        if wd > 4:
            continue
        d_str = d.isoformat()
        ver = _version_for_date(d_str)
        if not ver:
            continue

        for slot in slots_by_ver_day.get((ver.id, wd), []):
            assign = assign_by_ver.get(ver.id, {}).get(slot.assignment_id)
            if not assign:
                continue
            for at in assign.teachers:
                teacher_slots_by_date[at.teacher_id][d_str].append(
                    DailySlotEntry(period=slot.period, is_night_shift=slot.is_night_shift)
                )

        for t_id in duties_by_ver_day.get((ver.id, wd), set()):
            teacher_duty_dates[t_id].add(d_str)

    # İzinler, ikameler, resmi tatiller ve sınav komisyonları
    leaves_by_teacher: dict[int, list[LeaveEntry]] = defaultdict(list)
    for lv in (
        db.execute(select(TeacherLeave).where(TeacherLeave.term_id == payload.term_id))
        .scalars()
        .all()
    ):
        leaves_by_teacher[lv.teacher_id].append(
            LeaveEntry(
                start_date=lv.start_date,
                end_date=lv.end_date,
                start_period=lv.start_period,
                end_period=lv.end_period,
            )
        )

    month_prefix = f"{payload.year:04d}-{payload.month:02d}-"
    subs_by_teacher_date: dict[int, dict[str, int]] = defaultdict(
        lambda: defaultdict(int)
    )
    for sub in (
        db.execute(select(Substitution).where(Substitution.term_id == payload.term_id))
        .scalars()
        .all()
    ):
        if sub.date.startswith(month_prefix):
            subs_by_teacher_date[sub.substitute_teacher_id][sub.date] += 1

    comms_by_teacher: dict[int, list[CommissionEntry]] = defaultdict(list)
    for cm in (
        db.execute(
            select(ExamCommission).where(ExamCommission.term_id == payload.term_id)
        )
        .scalars()
        .all()
    ):
        comms_by_teacher[cm.teacher_id].append(
            CommissionEntry(exam_date=cm.exam_date, hours=cm.hours)
        )

    cal_events = [
        CalendarEventEntry(
            start_date=ev.start_date,
            end_date=ev.end_date,
            ekders_effect=ev.ekders_effect,
        )
        for ev in db.execute(
            select(CalendarEvent).where(CalendarEvent.term_id == payload.term_id)
        )
        .scalars()
        .all()
    ]

    # Hafta içi ve hafta sonu DYK / Açık Lise (MAÖL) kurs oturumları
    courses_db = (
        db.execute(
            select(CourseGroup).where(
                CourseGroup.term_id == payload.term_id, CourseGroup.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )
    teacher_dyk_by_date: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    teacher_maol_by_date: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    teacher_ex_by_date: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for day_num in range(1, num_days + 1):
        d = date(payload.year, payload.month, day_num)
        wd = d.weekday()
        d_str = d.isoformat()
        for cg in courses_db:
            if cg.start_date and d_str < cg.start_date:
                continue
            if cg.end_date and d_str > cg.end_date:
                continue
            for sess in cg.sessions:
                if sess.day == wd:
                    if cg.course_type == "DYK":
                        teacher_dyk_by_date[cg.teacher_id][d_str] += sess.hours
                    elif cg.course_type == "Egzersiz":
                        teacher_ex_by_date[cg.teacher_id][d_str] += sess.hours
                    else:
                        teacher_maol_by_date[cg.teacher_id][d_str] += sess.hours

    existing_rows = {
        r.teacher_id: r
        for r in db.execute(
            select(EkDersMonthly).where(
                EkDersMonthly.term_id == payload.term_id,
                EkDersMonthly.year == payload.year,
                EkDersMonthly.month == payload.month,
            )
        )
        .scalars()
        .all()
    }

    output: list[EkDersMonthlyRead] = []
    for t in teachers:
        t_in = TeacherEkDersInput(
            teacher_id=t.id,
            full_name=t.full_name,
            cadre_type=t.cadre_type,
            education_level=t.education_level,
            salary_hours=t.salary_hours,
            max_ekders=t.max_ekders,
            chief_type=t.chief_type,
            coordinator_hours=t.coordinator_hours,
            coordinator_days=set(t.coordinator_days),
            has_class_guidance=t.has_class_guidance,
            has_club=t.has_club,
            dyk_hours=t.dyk_hours,
            exercise_hours=t.exercise_hours,
            start_date=t.start_date,
            end_date=t.end_date,
            slots_by_date=dict(teacher_slots_by_date.get(t.id, {})),
            duty_dates=teacher_duty_dates.get(t.id, set()),
            substitutions_by_date=dict(subs_by_teacher_date.get(t.id, {})),
            dyk_hours_by_date=dict(teacher_dyk_by_date.get(t.id, {})),
            maol_hours_by_date=dict(teacher_maol_by_date.get(t.id, {})),
            exercise_hours_by_date=dict(teacher_ex_by_date.get(t.id, {})),
            leaves=leaves_by_teacher.get(t.id, []),
            commissions=comms_by_teacher.get(t.id, []),
        )
        calc = calculate_teacher_monthly_ekders(
            teacher=t_in,
            year=payload.year,
            month=payload.month,
            params=params,
            calendar_events=cal_events,
        )

        row = existing_rows.get(t.id)
        if not row:
            row = EkDersMonthly(
                term_id=payload.term_id,
                year=payload.year,
                month=payload.month,
                teacher_id=t.id,
            )
            db.add(row)

        if row.manual_overrides:
            apply_manual_overrides(calc, row.manual_overrides, t.cadre_type)

        row.daily_hours = calc.daily_hours
        row.gunduz_101 = calc.gunduz_101
        row.gece_102 = calc.gece_102
        row.hazirlik_planlama = calc.hazirlik_planlama
        row.seflik = calc.seflik
        row.koordinatorluk = calc.koordinatorluk
        row.nobet = calc.nobet
        row.ikame = calc.ikame
        row.rehberlik_kulup = calc.rehberlik_kulup
        row.dyk = calc.dyk
        row.egzersiz = calc.egzersiz
        row.sinav_gorevi = calc.sinav_gorevi
        row.btr_rehber_sabit = calc.btr_rehber_sabit
        row.yl_dr_esas_saat = calc.yl_dr_esas_saat
        row.yl_dr_bonus_pct = calc.yl_dr_bonus_pct
        row.sgk_days = calc.sgk_days
        row.total_hours = calc.total_hours
        db.flush()
        output.append(_to_monthly_read(row, t))

    db.commit()
    return output


@router.get("/monthly", response_model=list[EkDersMonthlyRead])
def get_monthly_ekders(
    term_id: int = Query(...),
    year: int = Query(...),
    month: int = Query(...),
    db: Session = Depends(get_db),
) -> list[EkDersMonthlyRead]:
    rows = (
        db.execute(
            select(EkDersMonthly).where(
                EkDersMonthly.term_id == term_id,
                EkDersMonthly.year == year,
                EkDersMonthly.month == month,
            )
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
    res = [_to_monthly_read(r, teachers.get(r.teacher_id)) for r in rows]
    res.sort(key=lambda x: x.teacher_name)
    return res


@router.put("/monthly/{record_id}/override", response_model=EkDersMonthlyRead)
def override_ekders_cell(
    record_id: int,
    payload: EkDersOverrideRequest,
    db: Session = Depends(get_db),
) -> EkDersMonthlyRead:
    row = db.get(EkDersMonthly, record_id)
    if not row:
        raise HTTPException(status_code=404, detail="Puantaj kaydı bulunamadı.")
    ensure_term_writable(db, row.term_id)

    if payload.field not in SUMMED_FIELDS and payload.field != "yl_dr_esas_saat":
        raise HTTPException(status_code=400, detail="Geçersiz puantaj alanı.")

    teacher = db.get(Teacher, row.teacher_id)
    old_val = str(getattr(row, payload.field, ""))
    overrides = dict(row.manual_overrides or {})
    overrides[payload.field] = payload.value
    row.manual_overrides = overrides

    temp = TeacherMonthlyResult(
        teacher_id=row.teacher_id,
        daily_hours=dict(row.daily_hours),
        gunduz_101=row.gunduz_101,
        gece_102=row.gece_102,
        hazirlik_planlama=row.hazirlik_planlama,
        seflik=row.seflik,
        koordinatorluk=row.koordinatorluk,
        nobet=row.nobet,
        ikame=row.ikame,
        rehberlik_kulup=row.rehberlik_kulup,
        dyk=row.dyk,
        egzersiz=row.egzersiz,
        sinav_gorevi=row.sinav_gorevi,
        btr_rehber_sabit=row.btr_rehber_sabit,
        yl_dr_esas_saat=row.yl_dr_esas_saat,
        yl_dr_bonus_pct=row.yl_dr_bonus_pct,
    )
    apply_manual_overrides(
        temp, overrides, teacher.cadre_type if teacher else "Genel Bilgi"
    )
    setattr(row, payload.field, getattr(temp, payload.field))
    row.total_hours = temp.total_hours
    row.sgk_days = temp.sgk_days
    record_audit(
        db,
        action="EKDERS_DUZELTME",
        entity_type="ekders_monthly",
        entity_id=row.id,
        old_value=f"{payload.field}={old_val}",
        new_value=f"{payload.field}={payload.value}",
    )
    db.commit()
    db.refresh(row)
    return _to_monthly_read(row, teacher)
