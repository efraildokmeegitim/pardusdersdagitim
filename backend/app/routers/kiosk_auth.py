from datetime import date
import secrets
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.engines.bell_engine import expand_daily_events, resolve_daily_profile
from app.models.core import (
    AcademicTerm,
    Announcement,
    AuditLog,
    BellAnnouncement,
    BellDaySchedule,
    BellProfile,
    BellSettings,
    CalendarEvent,
    DutyAssignment,
    DutyLocation,
    ProgramVersion,
    SchoolSettings,
    Substitution,
    Teacher,
    TeacherLeave,
    User,
)
from app.routers.terms import ensure_term_writable
from app.services.audit import (
    ensure_default_users,
    hash_password,
    record_audit,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["Dijital Pano, Yetki ve Denetim"])


# --- Auth & Users ---
class LoginRequest(BaseModel):
    username: str
    password: str


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str
    role: str
    is_active: bool


class UserCreate(BaseModel):
    username: str = Field(..., min_length=2, max_length=60)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: Literal["Müdür", "Müdür Yardımcısı", "Alan Şefi"] = "Müdür Yardımcısı"
    password: str = Field(..., min_length=4, max_length=100)


class LoginResponse(BaseModel):
    token: str
    user: UserRead


@router.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    ensure_default_users(db)
    user = db.execute(
        select(User).where(User.username == payload.username, User.is_active.is_(True))
    ).scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Kullanıcı adı veya parola hatalı.")

    record_audit(
        db,
        action="GİRİŞ",
        entity_type="user",
        entity_id=user.id,
        new_value=user.username,
        username=user.username,
        user_role=user.role,
    )
    db.commit()
    return LoginResponse(
        token=secrets.token_urlsafe(24),
        user=UserRead.model_validate(user),
    )


@router.get("/auth/users", response_model=list[UserRead])
def list_users(db: Session = Depends(get_db)) -> list[User]:
    ensure_default_users(db)
    return list(db.execute(select(User).order_by(User.id.asc())).scalars().all())


@router.post("/auth/users", response_model=UserRead, status_code=201)
def create_user(payload: UserCreate, db: Session = Depends(get_db)) -> User:
    ensure_default_users(db)
    dup = db.execute(
        select(User).where(User.username == payload.username)
    ).scalar_one_or_none()
    if dup:
        raise HTTPException(status_code=400, detail="Bu kullanıcı adı zaten kayıtlı.")

    user = User(
        username=payload.username,
        full_name=payload.full_name,
        role=payload.role,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        action="KULLANICI_EKLE",
        entity_type="user",
        entity_id=user.id,
        new_value=f"{user.username} ({user.role})",
    )
    db.commit()
    db.refresh(user)
    return user


# --- Audit Logs ---
class AuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    user_role: str
    action: str
    entity_type: str
    entity_id: int | None
    old_value: str | None
    new_value: str | None
    created_at: str


@router.get("/audit-logs", response_model=list[AuditLogRead])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[AuditLog]:
    return list(
        db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit))
        .scalars()
        .all()
    )


# --- Kiosk Announcements & Board ---
class AnnouncementCreate(BaseModel):
    term_id: int
    title: str = Field(..., min_length=2, max_length=150)
    body: str = ""
    is_active: bool = True


class AnnouncementRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    title: str
    body: str
    is_active: bool
    created_at: str


@router.get("/kiosk/announcements", response_model=list[AnnouncementRead])
def list_announcements(
    term_id: int = Query(...), db: Session = Depends(get_db)
) -> list[Announcement]:
    return list(
        db.execute(
            select(Announcement)
            .where(Announcement.term_id == term_id)
            .order_by(Announcement.id.desc())
        )
        .scalars()
        .all()
    )


@router.post("/kiosk/announcements", response_model=AnnouncementRead, status_code=201)
def create_announcement(
    payload: AnnouncementCreate, db: Session = Depends(get_db)
) -> Announcement:
    ensure_term_writable(db, payload.term_id)
    obj = Announcement(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/kiosk/announcements/{ann_id}", status_code=204)
def delete_announcement(ann_id: int, db: Session = Depends(get_db)) -> None:
    obj = db.get(Announcement, ann_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Duyuru bulunamadı.")
    ensure_term_writable(db, obj.term_id)
    db.delete(obj)
    db.commit()


@router.get("/kiosk/board")
def get_kiosk_board(
    target_date: str | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
) -> dict:
    d_str = target_date or date.today().isoformat()
    weekday = date.fromisoformat(d_str).weekday()

    term = db.execute(
        select(AcademicTerm)
        .where(AcademicTerm.is_active.is_(True))
        .order_by(AcademicTerm.id.desc())
    ).scalar_one_or_none()
    if not term:
        term = db.execute(
            select(AcademicTerm).order_by(AcademicTerm.id.desc())
        ).scalar_one_or_none()

    if not term:
        return {
            "date": d_str,
            "weekday": weekday,
            "school_name": "POYS",
            "term_name": "",
            "bells": [],
            "active_bell_profile": None,
            "bell_events": [],
            "duties": [],
            "leaves": [],
            "substitutions": [],
            "announcements": [],
        }

    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == term.id)
    ).scalar_one_or_none()
    bells = []
    if school:
        by_day = school.bell_schedule_by_day or {}
        day_bells = by_day.get(str(weekday))
        if not day_bells:
            day_bells = (
                school.bell_schedule_fri
                if weekday == 4
                else school.bell_schedule_mon_thu
            )
        bells = day_bells[: school.max_daily_periods]

    active_bell_profile: str | None = None
    bell_events: list[dict] = []
    bell_profiles = (
        db.execute(
            select(BellProfile)
            .where(BellProfile.term_id == term.id)
            .order_by(BellProfile.id)
        )
        .scalars()
        .all()
    )
    if bell_profiles:
        bell_cfg = db.execute(
            select(BellSettings).where(BellSettings.term_id == term.id)
        ).scalar_one_or_none()
        holiday_rows = (
            db.execute(
                select(CalendarEvent).where(
                    CalendarEvent.term_id == term.id,
                    CalendarEvent.start_date <= d_str,
                    CalendarEvent.end_date >= d_str,
                    CalendarEvent.ekders_effect == "kesilir",
                )
            )
            .scalars()
            .all()
        )
        holiday_dates = {d_str} if holiday_rows else set()
        cfg_dict = (
            {
                "active_override_profile_id": bell_cfg.active_override_profile_id,
                "override_date": bell_cfg.override_date,
                "skip_holidays": bell_cfg.skip_holidays,
                "skip_weekends": bell_cfg.skip_weekends,
                "student_sound": bell_cfg.student_sound,
                "teacher_sound": bell_cfg.teacher_sound,
                "exit_sound": bell_cfg.exit_sound,
                "lunch_sound": bell_cfg.lunch_sound,
            }
            if bell_cfg
            else {}
        )
        prof_dicts = [
            {
                "id": p.id,
                "name": p.name,
                "weekdays": list(p.weekdays or []),
                "is_active": p.is_active,
                "student_bell_offset_min": p.student_bell_offset_min,
                "slots": list(p.slots or []),
            }
            for p in bell_profiles
        ]
        day_rows = (
            db.execute(
                select(BellDaySchedule)
                .where(BellDaySchedule.term_id == term.id)
                .order_by(BellDaySchedule.weekday)
            )
            .scalars()
            .all()
        )
        day_dicts = (
            [
                {
                    "id": d.id,
                    "weekday": d.weekday,
                    "label": d.label,
                    "is_enabled": d.is_enabled,
                    "student_bell_offset_min": d.student_bell_offset_min,
                    "slots": list(d.slots or []),
                }
                for d in day_rows
            ]
            if day_rows
            else None
        )
        resolved = resolve_daily_profile(
            prof_dicts, cfg_dict, d_str, holiday_dates, day_schedules=day_dicts
        )
        if resolved["profile"]:
            active_bell_profile = resolved["profile"].get("name") or resolved["profile"].get("label")
            bells = [
                {
                    "period": s["period"],
                    "start": s["start"],
                    "end": s["end"],
                }
                for s in (resolved["profile"].get("slots") or [])
            ]
            bell_anns = (
                db.execute(
                    select(BellAnnouncement).where(BellAnnouncement.term_id == term.id)
                )
                .scalars()
                .all()
            )
            ann_dicts = [
                {
                    "title": a.title,
                    "time_hhmm": a.time_hhmm,
                    "weekdays": list(a.weekdays or []),
                    "specific_date": a.specific_date,
                    "sound_key": a.sound_key,
                    "tts_text": a.tts_text,
                    "is_active": a.is_active,
                }
                for a in bell_anns
            ]
            if not resolved["is_silent_day"]:
                bell_events = expand_daily_events(
                    resolved["profile"], cfg_dict, ann_dicts, d_str
                )

    teachers = {
        t.id: t.full_name
        for t in db.execute(select(Teacher).where(Teacher.term_id == term.id))
        .scalars()
        .all()
    }
    locs = {
        l.id: l.name
        for l in db.execute(select(DutyLocation).where(DutyLocation.term_id == term.id))
        .scalars()
        .all()
    }

    ver = db.execute(
        select(ProgramVersion)
        .where(ProgramVersion.term_id == term.id, ProgramVersion.status == "active")
        .order_by(ProgramVersion.id.desc())
    ).scalar_one_or_none()

    duties = []
    if ver and weekday <= 4:
        duty_rows = (
            db.execute(
                select(DutyAssignment).where(
                    DutyAssignment.term_id == term.id,
                    DutyAssignment.program_version_id == ver.id,
                    DutyAssignment.rotation_index == 0,
                    DutyAssignment.day == weekday,
                )
            )
            .scalars()
            .all()
        )
        duties = [
            {
                "location": locs.get(d.location_id, f"#{d.location_id}"),
                "teacher": teachers.get(d.teacher_id, f"#{d.teacher_id}"),
            }
            for d in duty_rows
        ]

    leaves_db = (
        db.execute(
            select(TeacherLeave).where(
                TeacherLeave.term_id == term.id,
                TeacherLeave.start_date <= d_str,
                TeacherLeave.end_date >= d_str,
            )
        )
        .scalars()
        .all()
    )
    leaves = [
        {
            "teacher": teachers.get(lv.teacher_id, f"#{lv.teacher_id}"),
            "leave_type": lv.leave_type,
            "scope": f"{lv.start_period}-{lv.end_period}. Saat"
            if lv.start_period and lv.end_period
            else "Tam Gün",
        }
        for lv in leaves_db
    ]

    subs_db = (
        db.execute(
            select(Substitution).where(
                Substitution.term_id == term.id, Substitution.date == d_str
            )
        )
        .scalars()
        .all()
    )
    substitutions = [
        {
            "period": s.period,
            "original_teacher": teachers.get(
                s.original_teacher_id, f"#{s.original_teacher_id}"
            ),
            "substitute_teacher": teachers.get(
                s.substitute_teacher_id, f"#{s.substitute_teacher_id}"
            ),
        }
        for s in subs_db
    ]

    anns = (
        db.execute(
            select(Announcement)
            .where(Announcement.term_id == term.id, Announcement.is_active.is_(True))
            .order_by(Announcement.id.desc())
        )
        .scalars()
        .all()
    )

    return {
        "date": d_str,
        "weekday": weekday,
        "school_name": school.school_name if school else "POYS",
        "term_name": term.name,
        "bells": bells,
        "active_bell_profile": active_bell_profile,
        "bell_events": bell_events,
        "duties": duties,
        "leaves": leaves,
        "substitutions": substitutions,
        "announcements": [
            {"id": a.id, "title": a.title, "body": a.body} for a in anns
        ],
    }
