from collections import defaultdict
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core import (
    Assignment,
    Building,
    ClassRoom,
    DutyAssignment,
    DutyLocation,
    Room,
    Subject,
    Teacher,
    TimetableSlot,
)

router = APIRouter(prefix="/api/smart", tags=["Akıllı Analiz ve Hızlı Arama"])


def _tr_lower(s: str) -> str:
    return s.replace("İ", "i").replace("I", "ı").lower()


class SmartInsight(BaseModel):
    severity: str  # "error" | "warning" | "info" | "ok"
    title: str
    detail: str
    action_nav: str
    action_label: str


class SmartStats(BaseModel):
    total_placed_slots: int
    total_assigned_hours: int
    building_switches: int
    duty_assigned_count: int
    duty_required_total: int
    active_buildings: int


class SmartInsightsResponse(BaseModel):
    insights: list[SmartInsight]
    stats: SmartStats


class FreeTeacherItem(BaseModel):
    id: int
    full_name: str
    branch: str
    cadre_type: str
    daily_load: int


class DutyTeacherTodayItem(BaseModel):
    teacher_id: int
    teacher_name: str
    location_name: str
    building: str


class LiveStatusResponse(BaseModel):
    day: int
    period: int
    busy_count: int
    free_teachers: list[FreeTeacherItem]
    duty_teachers: list[DutyTeacherTodayItem]


class SearchTeacherHit(BaseModel):
    id: int
    full_name: str
    branch: str


class SearchClassHit(BaseModel):
    id: int
    name: str
    building: str
    grade_level: int


class SearchSubjectHit(BaseModel):
    id: int
    name: str
    short_code: str


class SearchRoomHit(BaseModel):
    id: int
    name: str
    building: str
    room_type: str


class SearchDutyHit(BaseModel):
    id: int
    name: str
    building: str


class GlobalSearchResponse(BaseModel):
    teachers: list[SearchTeacherHit]
    classes: list[SearchClassHit]
    subjects: list[SearchSubjectHit]
    rooms: list[SearchRoomHit]
    duty_locations: list[SearchDutyHit]


@router.get("/insights", response_model=SmartInsightsResponse)
def get_smart_insights(
    term_id: int = Query(...),
    program_version_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> SmartInsightsResponse:
    teachers = db.execute(select(Teacher).where(Teacher.term_id == term_id)).scalars().all()
    classes = db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id)).scalars().all()
    rooms = db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
    buildings = db.execute(select(Building).where(Building.term_id == term_id)).scalars().all()
    duty_locs = (
        db.execute(
            select(DutyLocation).where(
                DutyLocation.term_id == term_id, DutyLocation.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )

    class_map = {c.id: c for c in classes}
    room_map = {r.id: r for r in rooms}
    teacher_map = {t.id: t for t in teachers}

    assign_stmt = select(Assignment).where(Assignment.term_id == term_id)
    slot_stmt = select(TimetableSlot).where(TimetableSlot.term_id == term_id)
    duty_stmt = select(DutyAssignment).where(
        DutyAssignment.term_id == term_id, DutyAssignment.rotation_index == 0
    )
    if program_version_id is not None:
        assign_stmt = assign_stmt.where(Assignment.program_version_id == program_version_id)
        slot_stmt = slot_stmt.where(TimetableSlot.program_version_id == program_version_id)
        duty_stmt = duty_stmt.where(DutyAssignment.program_version_id == program_version_id)

    assignments = db.execute(assign_stmt).scalars().all()
    slots = db.execute(slot_stmt).scalars().all()
    duties = db.execute(duty_stmt).scalars().all()

    assign_map = {a.id: a for a in assignments}
    total_assigned_hours = sum(a.weekly_hours for a in assignments)
    total_placed_slots = len(slots)

    # 1. Bina geçiş analizi ve haftalık öğretmen ders yükü
    t_slot_bldg: dict[tuple[int, int, int], str] = {}
    t_weekly_hours: dict[int, int] = defaultdict(int)
    for s in slots:
        a = assign_map.get(s.assignment_id)
        if not a:
            continue
        cls = class_map.get(a.class_id)
        cls_bldg = cls.building if cls else "Ana Bina"
        for at in a.teachers:
            t_weekly_hours[at.teacher_id] += 1
            r_obj = room_map.get(at.room_id) if at.room_id else None
            bldg = r_obj.building if r_obj else cls_bldg
            t_slot_bldg[(at.teacher_id, s.day, s.period)] = bldg

    switches_by_teacher: dict[int, int] = defaultdict(int)
    total_switches = 0
    for t in teachers:
        for d in range(5):
            for p in range(1, 13):
                b1 = t_slot_bldg.get((t.id, d, p))
                b2 = t_slot_bldg.get((t.id, d, p + 1))
                if b1 and b2 and b1 != b2:
                    switches_by_teacher[t.id] += 1
                    total_switches += 1

    insights: list[SmartInsight] = []

    if total_switches > 0:
        top_t = sorted(switches_by_teacher.items(), key=lambda x: -x[1])[:3]
        names_str = ", ".join(
            f"{teacher_map[tid].full_name} ({cnt})" for tid, cnt in top_t if tid in teacher_map
        )
        insights.append(
            SmartInsight(
                severity="warning",
                title=f"Ardışık Bina Geçişi Tespit Edildi ({total_switches} geçiş)",
                detail=f"En fazla geçiş yapan öğretmenler: {names_str}. Ders dağıtımını yeniden optimize ederek azaltabilirsiniz.",
                action_nav="timetable",
                action_label="Ders Dağıtıma Git",
            )
        )
    else:
        insights.append(
            SmartInsight(
                severity="ok",
                title="Sıfır Bina Geçiş Çakışması",
                detail="Öğretmenlerin ardışık ders saatlerinde farklı binalar arasında geçişi bulunmuyor.",
                action_nav="timetable",
                action_label="Programı Gör",
            )
        )

    # 2. Ders Yükü & MEB Sınır Kontrolü
    overloaded = [
        t
        for t in teachers
        if t.is_active and t_weekly_hours.get(t.id, 0) > (t.salary_hours + t.max_ekders)
    ]
    unassigned_teachers = [
        t for t in teachers if t.is_active and t_weekly_hours.get(t.id, 0) == 0
    ]
    if overloaded:
        sample = ", ".join(
            f"{t.full_name} ({t_weekly_hours.get(t.id, 0)}s)" for t in overloaded[:3]
        )
        insights.append(
            SmartInsight(
                severity="warning",
                title=f"{len(overloaded)} Öğretmen MEB Haftalık Üst Sınırını Aşıyor",
                detail=f"Örnek: {sample}. Ek ders veya atama dağılımını kontrol edin.",
                action_nav="ekders",
                action_label="Ek Ders'i İncele",
            )
        )
    if unassigned_teachers:
        sample = ", ".join(t.full_name for t in unassigned_teachers[:4])
        insights.append(
            SmartInsight(
                severity="info",
                title=f"{len(unassigned_teachers)} Aktif Öğretmenin Yerleşmiş Dersi Yok",
                detail=f"Ders atanmamış veya yerleştirilmemiş öğretmenler: {sample}.",
                action_nav="definitions",
                action_label="Atamaları Aç",
            )
        )

    # 3. Program Doluluk Kontrolü
    if total_assigned_hours > 0 and total_placed_slots < total_assigned_hours:
        diff = total_assigned_hours - total_placed_slots
        insights.append(
            SmartInsight(
                severity="warning",
                title=f"Yerleşmemiş Ders Saatleri Var ({diff} saat eksik)",
                detail=f"Toplam {total_assigned_hours} saat atamadan {total_placed_slots} saati programa yerleştirilmiş.",
                action_nav="timetable",
                action_label="Otomatik Dağıt",
            )
        )
    elif total_assigned_hours > 0:
        insights.append(
            SmartInsight(
                severity="ok",
                title="Ders Programı %100 Yerleşmiş",
                detail=f"Tanımlı {total_placed_slots} ders saatinin tamamı haftalık programa yerleştirildi.",
                action_nav="timetable",
                action_label="Programı İncele",
            )
        )

    # 4. Nöbet Kapsama Kontrolü
    duty_required_total = sum(loc.required_teachers * 5 for loc in duty_locs)
    duty_assigned_count = len(duties)
    if duty_required_total > 0 and duty_assigned_count < duty_required_total:
        insights.append(
            SmartInsight(
                severity="warning",
                title=f"Nöbet Çizelgesinde Eksik Görevler ({duty_assigned_count}/{duty_required_total})",
                detail="Bazı nöbet yerlerinde günlük gereken öğretmen sayısı tamamlanmamış.",
                action_nav="duty",
                action_label="Nöbet Dağıt",
            )
        )
    elif duty_required_total > 0:
        insights.append(
            SmartInsight(
                severity="ok",
                title="Nöbet Çizelgesi Tam Dolu",
                detail=f"Tüm binalardaki {len(duty_locs)} nöbet noktası ({duty_assigned_count} görev) eksiksiz dolduruldu.",
                action_nav="duty",
                action_label="Nöbet Çizelgesi",
            )
        )

    return SmartInsightsResponse(
        insights=insights,
        stats=SmartStats(
            total_placed_slots=total_placed_slots,
            total_assigned_hours=total_assigned_hours,
            building_switches=total_switches,
            duty_assigned_count=duty_assigned_count,
            duty_required_total=duty_required_total,
            active_buildings=max(1, len(buildings)),
        ),
    )


@router.get("/live-status", response_model=LiveStatusResponse)
def get_live_status(
    term_id: int = Query(...),
    program_version_id: int | None = Query(default=None),
    day: int | None = Query(default=None, ge=0, le=4),
    period: int = Query(default=1, ge=1, le=14),
    db: Session = Depends(get_db),
) -> LiveStatusResponse:
    if day is None:
        day = min(datetime.now().weekday(), 4)

    teachers = (
        db.execute(
            select(Teacher).where(Teacher.term_id == term_id, Teacher.is_active.is_(True))
        )
        .scalars()
        .all()
    )
    assign_stmt = select(Assignment).where(Assignment.term_id == term_id)
    slot_stmt = select(TimetableSlot).where(
        TimetableSlot.term_id == term_id, TimetableSlot.day == day
    )
    duty_stmt = select(DutyAssignment).where(
        DutyAssignment.term_id == term_id,
        DutyAssignment.day == day,
        DutyAssignment.rotation_index == 0,
    )
    if program_version_id is not None:
        assign_stmt = assign_stmt.where(Assignment.program_version_id == program_version_id)
        slot_stmt = slot_stmt.where(TimetableSlot.program_version_id == program_version_id)
        duty_stmt = duty_stmt.where(DutyAssignment.program_version_id == program_version_id)

    assignments = db.execute(assign_stmt).scalars().all()
    day_slots = db.execute(slot_stmt).scalars().all()
    duties = db.execute(duty_stmt).scalars().all()

    assign_map = {a.id: a for a in assignments}
    busy_teachers: set[int] = set()
    busy_classes: set[int] = set()
    daily_load: dict[int, int] = defaultdict(int)

    for s in day_slots:
        a = assign_map.get(s.assignment_id)
        if not a:
            continue
        if s.period == period:
            busy_classes.add(a.class_id)
        for at in a.teachers:
            daily_load[at.teacher_id] += 1
            if s.period == period:
                busy_teachers.add(at.teacher_id)

    free_teachers: list[FreeTeacherItem] = []
    for t in teachers:
        closed_for_day = t.closed_slots.get(str(day), []) or t.closed_slots.get(day, [])  # type: ignore[arg-type]
        if t.id in busy_teachers or period in closed_for_day:
            continue
        free_teachers.append(
            FreeTeacherItem(
                id=t.id,
                full_name=t.full_name,
                branch=t.branch,
                cadre_type=t.cadre_type,
                daily_load=daily_load.get(t.id, 0),
            )
        )

    free_teachers.sort(key=lambda x: (x.daily_load, x.full_name))

    loc_map = {
        l.id: l
        for l in db.execute(select(DutyLocation).where(DutyLocation.term_id == term_id))
        .scalars()
        .all()
    }
    t_map = {t.id: t for t in teachers}
    duty_teachers: list[DutyTeacherTodayItem] = []
    for d_row in duties:
        t_obj = t_map.get(d_row.teacher_id)
        l_obj = loc_map.get(d_row.location_id)
        if t_obj and l_obj:
            duty_teachers.append(
                DutyTeacherTodayItem(
                    teacher_id=t_obj.id,
                    teacher_name=t_obj.full_name,
                    location_name=l_obj.name,
                    building=l_obj.building,
                )
            )

    return LiveStatusResponse(
        day=day,
        period=period,
        busy_count=len(busy_classes),
        free_teachers=free_teachers,
        duty_teachers=duty_teachers,
    )


@router.get("/search", response_model=GlobalSearchResponse)
def global_search(
    term_id: int = Query(...),
    q: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
) -> GlobalSearchResponse:
    nq = _tr_lower(q.strip())

    teachers = [
        SearchTeacherHit(id=t.id, full_name=t.full_name, branch=t.branch)
        for t in db.execute(select(Teacher).where(Teacher.term_id == term_id)).scalars().all()
        if nq in _tr_lower(t.full_name) or nq in _tr_lower(t.branch)
    ][:8]

    classes = [
        SearchClassHit(id=c.id, name=c.name, building=c.building, grade_level=c.grade_level)
        for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id)).scalars().all()
        if nq in _tr_lower(c.name) or nq in _tr_lower(c.building)
    ][:8]

    subjects = [
        SearchSubjectHit(id=s.id, name=s.name, short_code=s.short_code)
        for s in db.execute(select(Subject).where(Subject.term_id == term_id)).scalars().all()
        if nq in _tr_lower(s.name) or nq in _tr_lower(s.short_code)
    ][:8]

    rooms = [
        SearchRoomHit(id=r.id, name=r.name, building=r.building, room_type=r.room_type)
        for r in db.execute(select(Room).where(Room.term_id == term_id)).scalars().all()
        if nq in _tr_lower(r.name) or nq in _tr_lower(r.building)
    ][:8]

    duty_locations = [
        SearchDutyHit(id=l.id, name=l.name, building=l.building)
        for l in db.execute(select(DutyLocation).where(DutyLocation.term_id == term_id)).scalars().all()
        if nq in _tr_lower(l.name) or nq in _tr_lower(l.building)
    ][:8]

    return GlobalSearchResponse(
        teachers=teachers,
        classes=classes,
        subjects=subjects,
        rooms=rooms,
        duty_locations=duty_locations,
    )
