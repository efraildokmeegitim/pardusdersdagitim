from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


LeaveType = Literal[
    "Rapor",
    "Sevk",
    "Mazeret İzni",
    "Görevli İzinli",
    "Sendika / İdari",
]


class LeaveCreate(BaseModel):
    term_id: int
    teacher_id: int
    leave_type: LeaveType = "Rapor"
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    start_period: int | None = Field(default=None, ge=1, le=14)
    end_period: int | None = Field(default=None, ge=1, le=14)
    notes: str | None = None


class LeaveRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    term_id: int
    teacher_id: int
    teacher_name: str
    teacher_branch: str
    leave_type: str
    start_date: str
    end_date: str
    start_period: int | None
    end_period: int | None
    notes: str | None


class SubstitutionCreate(BaseModel):
    term_id: int
    leave_id: int
    date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    period: int = Field(..., ge=1, le=14)
    class_id: int
    subject_id: int
    original_teacher_id: int
    substitute_teacher_id: int
    group_label: str = "Tam Sınıf"
    notes: str | None = None


class SubstitutionRead(BaseModel):
    id: int
    term_id: int
    leave_id: int
    date: str
    period: int
    class_id: int
    subject_id: int
    original_teacher_id: int
    substitute_teacher_id: int
    substitute_teacher_name: str
    group_label: str
    notes: str | None


class SubstituteCandidate(BaseModel):
    teacher_id: int
    teacher_name: str
    branch: str
    priority: int
    reason: str


class VacantLessonItem(BaseModel):
    leave_id: int
    period: int
    class_id: int
    class_name: str
    subject_id: int
    subject_name: str
    group_label: str
    original_teacher_id: int
    original_teacher_name: str
    assigned_substitution: SubstitutionRead | None = None
    candidates: list[SubstituteCandidate]


class AffectedDutyItem(BaseModel):
    teacher_id: int
    teacher_name: str
    location_name: str
    suggested_replacements: list[str]


class DailyStatusResponse(BaseModel):
    date: str
    weekday: int
    program_version_id: int | None
    program_version_name: str | None
    leaves: list[LeaveRead]
    vacant_lessons: list[VacantLessonItem]
    affected_duties: list[AffectedDutyItem]
    affected_coordinators: list[str]
