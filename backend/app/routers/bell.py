from datetime import date, datetime
from pathlib import Path
import re
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings as app_settings
from app.database import get_db
from app.engines.bell_engine import (
    BUILTIN_SOUNDS,
    compute_live_status,
    expand_daily_events,
    generate_bell_slots,
    resolve_daily_profile,
    try_play_server_audio,
)
from app.models import (
    AcademicTerm,
    BellAnnouncement,
    BellLog,
    BellProfile,
    BellSettings,
    CalendarEvent,
    SchoolSettings,
)
from app.schemas.bell import (
    BellAnnouncementCreate,
    BellAnnouncementOut,
    BellAnnouncementUpdate,
    BellLogOut,
    BellOverviewOut,
    BellProfileCreate,
    BellProfileOut,
    BellProfileUpdate,
    BellSettingsOut,
    BellSettingsUpdate,
    BellSoundItem,
    BellTriggerRequest,
    GenerateSlotsRequest,
)

router = APIRouter(prefix="/api/bell", tags=["Okul Zili"])

_ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".ogg"}
_MAX_AUDIO_BYTES = 15 * 1024 * 1024


def _ensure_sounds_dir() -> Path:
    d = app_settings.bell_sounds_dir
    d.mkdir(parents=True, exist_ok=True)
    return d


def _sanitize_filename(raw_name: str) -> str:
    p = Path(raw_name or "ses.mp3")
    ext = p.suffix.lower()
    if ext not in _ALLOWED_AUDIO_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Yalnızca .mp3, .wav veya .ogg ses dosyaları yüklenebilir.",
        )
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", p.stem).strip("_") or "ozel_zil"
    return f"{stem[:60]}{ext}"


def _convert_school_bells_to_slots(
    raw_bells: list[dict[str, Any]],
    max_periods: int,
    lunch_after: int | None = 5,
) -> list[dict[str, Any]]:
    slots: list[dict[str, Any]] = []
    for item in (raw_bells or [])[:max_periods]:
        p = int(item.get("period", len(slots) + 1))
        slots.append(
            {
                "period": p,
                "label": f"{p}. Ders",
                "start": str(item.get("start", "08:30")),
                "end": str(item.get("end", "09:10")),
                "student_bell": True,
                "teacher_bell": True,
                "exit_bell": True,
                "is_lunch_after": lunch_after is not None and p == lunch_after,
            }
        )
    return slots


def _ensure_term_bell_defaults(
    db: Session, term_id: int
) -> tuple[BellSettings, list[BellProfile]]:
    term = db.get(AcademicTerm, term_id)
    if not term:
        raise HTTPException(status_code=404, detail="Dönem bulunamadı.")

    bell_cfg = db.execute(
        select(BellSettings).where(BellSettings.term_id == term_id)
    ).scalar_one_or_none()
    if not bell_cfg:
        bell_cfg = BellSettings(term_id=term_id)
        db.add(bell_cfg)
        db.flush()

    profiles = (
        db.execute(
            select(BellProfile)
            .where(BellProfile.term_id == term_id)
            .order_by(BellProfile.id)
        )
        .scalars()
        .all()
    )

    if not profiles:
        school = db.execute(
            select(SchoolSettings).where(SchoolSettings.term_id == term_id)
        ).scalar_one_or_none()
        max_p = school.max_daily_periods if school else 10
        mon_thu = (
            _convert_school_bells_to_slots(school.bell_schedule_mon_thu, min(max_p, 12), 5)
            if school and school.bell_schedule_mon_thu
            else generate_bell_slots("08:30", 8, 40, 10, 5, 45)
        )
        fri = (
            _convert_school_bells_to_slots(school.bell_schedule_fri, min(max_p, 12), 5)
            if school and school.bell_schedule_fri
            else generate_bell_slots("08:30", 8, 40, 10, 5, 75)
        )
        defaults = [
            BellProfile(
                term_id=term_id,
                name="Normal Ders (Pzt-Per)",
                profile_type="normal",
                weekdays=[0, 1, 2, 3],
                is_active=True,
                student_bell_offset_min=2,
                slots=mon_thu,
            ),
            BellProfile(
                term_id=term_id,
                name="Cuma Programı",
                profile_type="friday",
                weekdays=[4],
                is_active=True,
                student_bell_offset_min=2,
                slots=fri,
            ),
            BellProfile(
                term_id=term_id,
                name="Sınav Haftası",
                profile_type="exam",
                weekdays=[],
                is_active=True,
                student_bell_offset_min=5,
                slots=generate_bell_slots("09:00", 6, 40, 15, None, 0),
            ),
            BellProfile(
                term_id=term_id,
                name="Yarım Gün / Tören",
                profile_type="half_day",
                weekdays=[],
                is_active=True,
                student_bell_offset_min=2,
                slots=generate_bell_slots("08:30", 6, 30, 10, None, 0),
            ),
        ]
        db.add_all(defaults)
        db.commit()
        profiles = (
            db.execute(
                select(BellProfile)
                .where(BellProfile.term_id == term_id)
                .order_by(BellProfile.id)
            )
            .scalars()
            .all()
        )
    else:
        db.commit()

    return bell_cfg, list(profiles)


def _list_all_sounds() -> list[BellSoundItem]:
    items = [
        BellSoundItem(**s, is_custom=False, filename=None, size_bytes=None)
        for s in BUILTIN_SOUNDS
    ]
    d = _ensure_sounds_dir()
    for f in sorted(d.iterdir()):
        if f.is_file() and f.suffix.lower() in _ALLOWED_AUDIO_EXTS:
            items.append(
                BellSoundItem(
                    key=f"custom:{f.name}",
                    name=f.stem.replace("_", " "),
                    category="ozel",
                    description=f"Yüklenen özel ses dosyası ({f.suffix.upper().lstrip('.')})",
                    is_custom=True,
                    filename=f.name,
                    size_bytes=f.stat().st_size,
                )
            )
    return items


def _profile_to_dict(p: BellProfile) -> dict[str, Any]:
    return {
        "id": p.id,
        "term_id": p.term_id,
        "name": p.name,
        "profile_type": p.profile_type,
        "weekdays": list(p.weekdays or []),
        "is_active": p.is_active,
        "student_bell_offset_min": p.student_bell_offset_min,
        "slots": list(p.slots or []),
        "created_at": p.created_at,
    }


def _settings_to_dict(s: BellSettings) -> dict[str, Any]:
    return {
        "id": s.id,
        "term_id": s.term_id,
        "is_enabled": s.is_enabled,
        "active_override_profile_id": s.active_override_profile_id,
        "override_date": s.override_date,
        "mute_until": s.mute_until,
        "skip_holidays": s.skip_holidays,
        "skip_weekends": s.skip_weekends,
        "master_volume": s.master_volume,
        "student_sound": s.student_sound,
        "teacher_sound": s.teacher_sound,
        "exit_sound": s.exit_sound,
        "lunch_sound": s.lunch_sound,
        "anthem_sound": s.anthem_sound,
        "emergency_sound": s.emergency_sound,
        "break_music_enabled": s.break_music_enabled,
        "break_music_volume": s.break_music_volume,
        "break_music_sound": s.break_music_sound,
        "audio_output_mode": s.audio_output_mode,
    }


def _is_currently_muted(mute_until: str | None) -> bool:
    if not mute_until:
        return False
    try:
        until_dt = datetime.fromisoformat(mute_until)
        now_dt = datetime.now(until_dt.tzinfo) if until_dt.tzinfo else datetime.now()
        return now_dt < until_dt
    except ValueError:
        return False


@router.get("/overview", response_model=BellOverviewOut)
def get_bell_overview(
    term_id: int = Query(...),
    target_date: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    d_str = target_date or date.today().isoformat()
    try:
        weekday = date.fromisoformat(d_str).weekday()
    except ValueError:
        raise HTTPException(status_code=400, detail="Geçersiz tarih formatı (YYYY-AA-GG).")

    bell_cfg, profiles = _ensure_term_bell_defaults(db, term_id)

    holiday_rows = (
        db.execute(
            select(CalendarEvent).where(
                CalendarEvent.term_id == term_id,
                CalendarEvent.start_date <= d_str,
                CalendarEvent.end_date >= d_str,
                CalendarEvent.ekders_effect == "kesilir",
            )
        )
        .scalars()
        .all()
    )
    holiday_dates = {d_str} if holiday_rows else set()

    settings_dict = _settings_to_dict(bell_cfg)
    profiles_dict = [_profile_to_dict(p) for p in profiles]
    resolved = resolve_daily_profile(profiles_dict, settings_dict, d_str, holiday_dates)

    anns = (
        db.execute(
            select(BellAnnouncement)
            .where(BellAnnouncement.term_id == term_id)
            .order_by(BellAnnouncement.time_hhmm, BellAnnouncement.id)
        )
        .scalars()
        .all()
    )
    anns_dict = [
        {
            "id": a.id,
            "title": a.title,
            "time_hhmm": a.time_hhmm,
            "weekdays": list(a.weekdays or []),
            "specific_date": a.specific_date,
            "sound_key": a.sound_key,
            "tts_text": a.tts_text,
            "is_active": a.is_active,
        }
        for a in anns
    ]

    active_prof = resolved["profile"]
    today_schedule = (
        []
        if resolved["is_silent_day"]
        else expand_daily_events(active_prof, settings_dict, anns_dict, d_str)
    )

    is_muted = _is_currently_muted(bell_cfg.mute_until)
    now_hhmmss = datetime.now().strftime("%H:%M:%S")
    live_status = compute_live_status(
        today_schedule,
        active_prof.get("slots", []) if active_prof else [],
        now_hhmmss,
        resolved["is_silent_day"],
        resolved["silent_reason"],
        is_muted,
    )

    logs = (
        db.execute(
            select(BellLog)
            .where(BellLog.term_id == term_id)
            .order_by(BellLog.id.desc())
            .limit(50)
        )
        .scalars()
        .all()
    )

    active_prof_orm = (
        next((p for p in profiles if p.id == active_prof["id"]), None)
        if active_prof
        else None
    )

    return BellOverviewOut(
        term_id=term_id,
        target_date=d_str,
        weekday=weekday,
        settings=BellSettingsOut.model_validate(bell_cfg),
        profiles=[BellProfileOut.model_validate(p) for p in profiles],
        active_profile=BellProfileOut.model_validate(active_prof_orm)
        if active_prof_orm
        else None,
        is_override=resolved["is_override"],
        is_silent_day=resolved["is_silent_day"],
        silent_reason=resolved["silent_reason"],
        is_muted=is_muted,
        live_status=live_status,
        today_schedule=today_schedule,
        announcements=[BellAnnouncementOut.model_validate(a) for a in anns],
        sounds=_list_all_sounds(),
        recent_logs=[BellLogOut.model_validate(lg) for lg in logs],
    )


@router.put("/settings", response_model=BellSettingsOut)
def update_bell_settings(
    payload: BellSettingsUpdate,
    term_id: int = Query(...),
    db: Session = Depends(get_db),
):
    bell_cfg, _ = _ensure_term_bell_defaults(db, term_id)
    data = payload.model_dump(exclude_unset=True)

    if data.pop("clear_override", False):
        bell_cfg.active_override_profile_id = None
        bell_cfg.override_date = None
    if data.pop("clear_mute", False):
        bell_cfg.mute_until = None

    for key, val in data.items():
        if hasattr(bell_cfg, key):
            setattr(bell_cfg, key, val)

    db.commit()
    db.refresh(bell_cfg)
    return BellSettingsOut.model_validate(bell_cfg)


@router.post("/profiles", response_model=BellProfileOut)
def create_bell_profile(
    payload: BellProfileCreate,
    term_id: int = Query(...),
    db: Session = Depends(get_db),
):
    _ensure_term_bell_defaults(db, term_id)
    prof = BellProfile(
        term_id=term_id,
        name=payload.name.strip(),
        profile_type=payload.profile_type,
        weekdays=payload.weekdays,
        is_active=payload.is_active,
        student_bell_offset_min=payload.student_bell_offset_min,
        slots=[s.model_dump() for s in payload.slots],
    )
    db.add(prof)
    db.commit()
    db.refresh(prof)
    return BellProfileOut.model_validate(prof)


@router.put("/profiles/{profile_id}", response_model=BellProfileOut)
def update_bell_profile(
    profile_id: int,
    payload: BellProfileUpdate,
    db: Session = Depends(get_db),
):
    prof = db.get(BellProfile, profile_id)
    if not prof:
        raise HTTPException(status_code=404, detail="Zil profili bulunamadı.")

    data = payload.model_dump(exclude_unset=True)
    if "slots" in data and data["slots"] is not None:
        data["slots"] = [
            s.model_dump() if hasattr(s, "model_dump") else s for s in data["slots"]
        ]
    for key, val in data.items():
        if hasattr(prof, key):
            setattr(prof, key, val)

    db.commit()
    db.refresh(prof)
    return BellProfileOut.model_validate(prof)


@router.delete("/profiles/{profile_id}")
def delete_bell_profile(profile_id: int, db: Session = Depends(get_db)):
    prof = db.get(BellProfile, profile_id)
    if not prof:
        raise HTTPException(status_code=404, detail="Zil profili bulunamadı.")
    db.delete(prof)
    db.commit()
    return {"deleted": True, "id": profile_id}


@router.post("/profiles/generate-slots")
def generate_slots_endpoint(payload: GenerateSlotsRequest):
    slots = generate_bell_slots(
        start_hhmm=payload.start_hhmm,
        period_count=payload.period_count,
        lesson_min=payload.lesson_min,
        break_min=payload.break_min,
        lunch_after_period=payload.lunch_after_period,
        lunch_min=payload.lunch_min,
    )
    return {"slots": slots}


@router.post("/profiles/{profile_id}/sync-school")
def sync_profile_to_school_settings(profile_id: int, db: Session = Depends(get_db)):
    prof = db.get(BellProfile, profile_id)
    if not prof:
        raise HTTPException(status_code=404, detail="Zil profili bulunamadı.")

    school = db.execute(
        select(SchoolSettings).where(SchoolSettings.term_id == prof.term_id)
    ).scalar_one_or_none()
    if not school:
        raise HTTPException(status_code=404, detail="Okul ayarları bulunamadı.")

    converted = [
        {"period": s["period"], "start": s["start"], "end": s["end"]}
        for s in (prof.slots or [])
    ]
    if prof.profile_type == "friday" or 4 in (prof.weekdays or []):
        school.bell_schedule_fri = converted
        target_field = "bell_schedule_fri"
    else:
        school.bell_schedule_mon_thu = converted
        target_field = "bell_schedule_mon_thu"

    db.commit()
    return {"synced": True, "target": target_field, "count": len(converted)}


@router.get("/sounds", response_model=list[BellSoundItem])
def list_bell_sounds():
    return _list_all_sounds()


@router.post("/sounds/upload", response_model=BellSoundItem)
async def upload_bell_sound(file: UploadFile = File(...)):
    safe_name = _sanitize_filename(file.filename or "ozel_zil.mp3")
    content = await file.read()
    if len(content) > _MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413, detail="Ses dosyası 15 MB sınırını aşamaz."
        )
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Boş ses dosyası yüklenemez.")

    dest_dir = _ensure_sounds_dir()
    dest = dest_dir / safe_name
    dest.write_bytes(content)

    return BellSoundItem(
        key=f"custom:{safe_name}",
        name=dest.stem.replace("_", " "),
        category="ozel",
        description=f"Yüklenen özel ses dosyası ({dest.suffix.upper().lstrip('.')})",
        is_custom=True,
        filename=safe_name,
        size_bytes=len(content),
    )


@router.get("/sounds/file/{filename}")
def get_bell_sound_file(filename: str):
    dest_dir = _ensure_sounds_dir().resolve()
    candidate = (dest_dir / filename).resolve()
    if not str(candidate).startswith(str(dest_dir)) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="Ses dosyası bulunamadı.")
    return FileResponse(candidate)


@router.delete("/sounds/{filename}")
def delete_bell_sound_file(filename: str):
    dest_dir = _ensure_sounds_dir().resolve()
    candidate = (dest_dir / filename).resolve()
    if not str(candidate).startswith(str(dest_dir)) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="Ses dosyası bulunamadı.")
    candidate.unlink()
    return {"deleted": True, "filename": filename}


@router.post("/announcements", response_model=BellAnnouncementOut)
def create_announcement(
    payload: BellAnnouncementCreate,
    term_id: int = Query(...),
    db: Session = Depends(get_db),
):
    _ensure_term_bell_defaults(db, term_id)
    ann = BellAnnouncement(
        term_id=term_id,
        title=payload.title.strip(),
        time_hhmm=payload.time_hhmm,
        weekdays=payload.weekdays,
        specific_date=payload.specific_date or None,
        sound_key=payload.sound_key or None,
        tts_text=payload.tts_text.strip(),
        is_active=payload.is_active,
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)
    return BellAnnouncementOut.model_validate(ann)


@router.put("/announcements/{ann_id}", response_model=BellAnnouncementOut)
def update_announcement(
    ann_id: int,
    payload: BellAnnouncementUpdate,
    db: Session = Depends(get_db),
):
    ann = db.get(BellAnnouncement, ann_id)
    if not ann:
        raise HTTPException(status_code=404, detail="Zamanlanmış anons bulunamadı.")

    for key, val in payload.model_dump(exclude_unset=True).items():
        if hasattr(ann, key):
            setattr(ann, key, val)
    db.commit()
    db.refresh(ann)
    return BellAnnouncementOut.model_validate(ann)


@router.delete("/announcements/{ann_id}")
def delete_announcement(ann_id: int, db: Session = Depends(get_db)):
    ann = db.get(BellAnnouncement, ann_id)
    if not ann:
        raise HTTPException(status_code=404, detail="Zamanlanmış anons bulunamadı.")
    db.delete(ann)
    db.commit()
    return {"deleted": True, "id": ann_id}


@router.post("/trigger", response_model=BellLogOut)
def trigger_bell(
    payload: BellTriggerRequest,
    term_id: int = Query(...),
    db: Session = Depends(get_db),
):
    bell_cfg, _ = _ensure_term_bell_defaults(db, term_id)
    log = BellLog(
        term_id=term_id,
        event_type=payload.event_type,
        label=payload.label,
        sound_key=payload.sound_key,
        profile_name=payload.profile_name,
        source=payload.source,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    if bell_cfg.audio_output_mode in ("server", "both") and payload.sound_key.startswith(
        "custom:"
    ):
        fname = payload.sound_key.split("custom:", 1)[1]
        dest_dir = _ensure_sounds_dir().resolve()
        candidate = (dest_dir / fname).resolve()
        if str(candidate).startswith(str(dest_dir)) and candidate.is_file():
            try_play_server_audio(candidate, bell_cfg.master_volume)

    return BellLogOut.model_validate(log)


@router.get("/logs", response_model=list[BellLogOut])
def list_bell_logs(
    term_id: int = Query(...),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    rows = (
        db.execute(
            select(BellLog)
            .where(BellLog.term_id == term_id)
            .order_by(BellLog.id.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )
    return [BellLogOut.model_validate(r) for r in rows]


@router.delete("/logs")
def clear_bell_logs(term_id: int = Query(...), db: Session = Depends(get_db)):
    db.execute(delete(BellLog).where(BellLog.term_id == term_id))
    db.commit()
    return {"cleared": True}
