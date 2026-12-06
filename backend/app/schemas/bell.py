from typing import Any
from pydantic import BaseModel, ConfigDict, Field


class BellSlotItem(BaseModel):
    period: int = Field(ge=1, le=20)
    label: str = Field(default="", max_length=60)
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")
    student_bell: bool = True
    teacher_bell: bool = True
    exit_bell: bool = True
    is_lunch_after: bool = False


class BellProfileCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    profile_type: str = Field(default="custom", max_length=30)
    weekdays: list[int] = Field(default_factory=list)
    is_active: bool = True
    student_bell_offset_min: int = Field(default=2, ge=0, le=15)
    slots: list[BellSlotItem] = Field(default_factory=list)


class BellProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    profile_type: str | None = Field(default=None, max_length=30)
    weekdays: list[int] | None = None
    is_active: bool | None = None
    student_bell_offset_min: int | None = Field(default=None, ge=0, le=15)
    slots: list[BellSlotItem] | None = None


class BellProfileOut(BaseModel):
    id: int
    term_id: int
    name: str
    profile_type: str
    weekdays: list[int]
    is_active: bool
    student_bell_offset_min: int
    slots: list[dict[str, Any]]
    created_at: str

    model_config = ConfigDict(from_attributes=True)


class GenerateSlotsRequest(BaseModel):
    start_hhmm: str = Field(default="08:30", pattern=r"^\d{2}:\d{2}$")
    period_count: int = Field(default=8, ge=1, le=16)
    lesson_min: int = Field(default=40, ge=10, le=90)
    break_min: int = Field(default=10, ge=0, le=60)
    lunch_after_period: int | None = Field(default=5, ge=1, le=15)
    lunch_min: int = Field(default=45, ge=5, le=120)


class BellSettingsUpdate(BaseModel):
    is_enabled: bool | None = None
    active_override_profile_id: int | None = None
    clear_override: bool = False
    override_date: str | None = None
    mute_until: str | None = None
    clear_mute: bool = False
    skip_holidays: bool | None = None
    skip_weekends: bool | None = None
    master_volume: int | None = Field(default=None, ge=0, le=100)
    student_sound: str | None = Field(default=None, max_length=160)
    teacher_sound: str | None = Field(default=None, max_length=160)
    exit_sound: str | None = Field(default=None, max_length=160)
    lunch_sound: str | None = Field(default=None, max_length=160)
    anthem_sound: str | None = Field(default=None, max_length=160)
    emergency_sound: str | None = Field(default=None, max_length=160)
    break_music_enabled: bool | None = None
    break_music_volume: int | None = Field(default=None, ge=0, le=100)
    break_music_sound: str | None = Field(default=None, max_length=160)
    audio_output_mode: str | None = Field(default=None, max_length=20)


class BellSettingsOut(BaseModel):
    id: int
    term_id: int
    is_enabled: bool
    active_override_profile_id: int | None
    override_date: str | None
    mute_until: str | None
    skip_holidays: bool
    skip_weekends: bool
    master_volume: int
    student_sound: str
    teacher_sound: str
    exit_sound: str
    lunch_sound: str
    anthem_sound: str
    emergency_sound: str
    break_music_enabled: bool
    break_music_volume: int
    break_music_sound: str | None
    audio_output_mode: str

    model_config = ConfigDict(from_attributes=True)


class BellAnnouncementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    time_hhmm: str = Field(pattern=r"^\d{2}:\d{2}$")
    weekdays: list[int] = Field(default_factory=list)
    specific_date: str | None = None
    sound_key: str | None = Field(default=None, max_length=160)
    tts_text: str = ""
    is_active: bool = True


class BellAnnouncementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    time_hhmm: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    weekdays: list[int] | None = None
    specific_date: str | None = None
    sound_key: str | None = None
    tts_text: str | None = None
    is_active: bool | None = None


class BellAnnouncementOut(BaseModel):
    id: int
    term_id: int
    title: str
    time_hhmm: str
    weekdays: list[int]
    specific_date: str | None
    sound_key: str | None
    tts_text: str
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class BellTriggerRequest(BaseModel):
    event_type: str = Field(default="manual", max_length=30)
    label: str = Field(default="Manuel Zil", max_length=200)
    sound_key: str = Field(default="builtin:westminster", max_length=160)
    profile_name: str = Field(default="", max_length=120)
    source: str = Field(default="manual", max_length=20)


class BellLogOut(BaseModel):
    id: int
    term_id: int
    triggered_at: str
    event_type: str
    label: str
    sound_key: str
    profile_name: str
    source: str

    model_config = ConfigDict(from_attributes=True)


class BellSoundItem(BaseModel):
    key: str
    name: str
    category: str
    description: str
    is_custom: bool = False
    filename: str | None = None
    size_bytes: int | None = None


class BellDayScheduleOut(BaseModel):
    id: int
    term_id: int
    weekday: int
    label: str
    is_enabled: bool
    student_bell_offset_min: int
    slots: list[dict[str, Any]]

    model_config = ConfigDict(from_attributes=True)


class BellDayScheduleUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=80)
    is_enabled: bool | None = None
    student_bell_offset_min: int | None = Field(default=None, ge=0, le=15)
    slots: list[BellSlotItem] | None = None


class CopyDayScheduleRequest(BaseModel):
    target_weekdays: list[int] = Field(min_length=1)
    copy_enabled: bool = True


class ShiftDayScheduleRequest(BaseModel):
    delta_minutes: int = Field(ge=-180, le=180)


class ApplyProfileToDaysRequest(BaseModel):
    profile_id: int
    target_weekdays: list[int] = Field(min_length=1)
    enable_days: bool = True


class BellOverviewOut(BaseModel):
    term_id: int
    target_date: str
    weekday: int
    settings: BellSettingsOut
    profiles: list[BellProfileOut]
    day_schedules: list[BellDayScheduleOut]
    active_profile: BellProfileOut | None
    active_day_name: str | None = None
    active_schedule_name: str | None = None
    is_override: bool
    is_silent_day: bool
    silent_reason: str | None
    is_muted: bool
    live_status: dict[str, Any]
    today_schedule: list[dict[str, Any]]
    announcements: list[BellAnnouncementOut]
    sounds: list[BellSoundItem]
    recent_logs: list[BellLogOut]
