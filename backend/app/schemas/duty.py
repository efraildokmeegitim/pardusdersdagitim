from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class DutyLocationCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=120)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    shift: Literal["Tam Gün", "Sabahçı", "Öğlenci"] = "Tam Gün"
    required_teachers: int = Field(default=1, ge=1, le=10)
    is_active: bool = True


class DutyLocationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    name: str
    building: str
    shift: str
    required_teachers: int
    is_active: bool


class DutyAssignmentDetail(BaseModel):
    id: int
    rotation_index: int
    day: int
    location_id: int
    location_name: str
    location_shift: str
    teacher_id: int
    teacher_name: str
    teacher_branch: str
    is_locked: bool


class DutySolveRequest(BaseModel):
    term_id: int
    program_version_id: int
    rotation_index: int = Field(default=0, ge=0, le=12)


class DutyRotateRequest(BaseModel):
    term_id: int
    program_version_id: int
    source_rotation_index: int = Field(..., ge=0, le=12)
    target_rotation_index: int = Field(..., ge=0, le=12)


class DutySolveResponse(BaseModel):
    status: Literal["optimal", "feasible", "infeasible"]
    message: str
    solve_time_ms: int
    assignments: list[DutyAssignmentDetail]


class DutyManualAssignRequest(BaseModel):
    term_id: int
    program_version_id: int
    rotation_index: int = Field(default=0, ge=0, le=12)
    day: int = Field(..., ge=0, le=4)
    location_id: int
    teacher_id: int
    is_locked: bool = True
    force: bool = False


class DutyCandidateRead(BaseModel):
    teacher_id: int
    full_name: str
    branch: str
    weekly_duty_count: int
    same_building: bool
    teaches_today: bool
    has_duty_today: bool
    duty_today_location: str | None
    is_coordinator_today: bool
    is_exempt: bool
    eligible: bool
    warning: str | None


class DutyLocationUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    shift: Literal["Tam Gün", "Sabahçı", "Öğlenci"] = "Tam Gün"
    required_teachers: int = Field(default=1, ge=1, le=10)
    is_active: bool = True


class DutyAssignmentUpdateRequest(BaseModel):
    teacher_id: int | None = None
    day: int | None = Field(default=None, ge=0, le=4)
    location_id: int | None = None
    is_locked: bool | None = None
    force: bool = False
