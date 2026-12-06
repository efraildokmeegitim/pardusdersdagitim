from typing import Literal
from pydantic import BaseModel, Field


class SlotTeacherDetail(BaseModel):
    teacher_id: int
    teacher_name: str
    room_id: int | None
    room_name: str | None
    group_label: str


class TimetableSlotDetail(BaseModel):
    id: int
    assignment_id: int
    class_id: int
    class_name: str
    subject_id: int
    subject_name: str
    short_code: str
    day: int
    period: int
    is_locked: bool
    is_night_shift: bool
    teachers: list[SlotTeacherDetail]


class PreflightIssueOut(BaseModel):
    level: Literal["error", "warning"]
    code: str
    message: str
    entity_type: str
    entity_id: int | None = None


class PreflightResultOut(BaseModel):
    ok: bool
    issues: list[PreflightIssueOut]


class SolveTimetableRequest(BaseModel):
    term_id: int
    program_version_id: int
    preserve_existing: bool = False
    time_limit_seconds: float = Field(default=15.0, ge=1.0, le=120.0)


class SolveTimetableResponse(BaseModel):
    status: Literal["optimal", "feasible", "infeasible", "error"]
    message: str
    solve_time_ms: int
    stats: dict[str, int]
    slots: list[TimetableSlotDetail]


class CheckMoveRequest(BaseModel):
    term_id: int
    program_version_id: int
    slot_id: int
    target_day: int = Field(..., ge=0, le=4)
    target_period: int = Field(..., ge=1, le=14)


class CheckMoveResponse(BaseModel):
    ok: bool
    issues: list[PreflightIssueOut]


class MoveSlotRequest(CheckMoveRequest):
    force: bool = False


class VersionDiffItem(BaseModel):
    class_name: str
    subject_name: str
    change_type: Literal["added", "removed", "moved"]
    detail: str


class VersionCompareResponse(BaseModel):
    version_a_name: str
    version_b_name: str
    unchanged_count: int
    changes: list[VersionDiffItem]
