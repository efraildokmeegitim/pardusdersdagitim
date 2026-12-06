from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field


class OrmBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- Academic Terms ---
class AcademicTermCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    is_active: bool = False


class AcademicTermRead(OrmBase):
    id: int
    name: str
    start_date: str
    end_date: str
    is_active: bool
    is_readonly: bool
    created_at: str


class TermCloneRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


class TermSummaryStats(BaseModel):
    teachers_active: int
    teachers_inactive: int
    classes: int
    rooms: int
    departments: int
    subjects: int
    assignments: int
    program_versions: int


# --- Program Versions (Dönem İçi Çoklu Program Sürümleri) ---
class ProgramVersionCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    effective_from: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: str | None = None
    source_version_id: int | None = None


class ProgramVersionActivateRequest(BaseModel):
    effective_from: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")


class ProgramVersionRead(OrmBase):
    id: int
    term_id: int
    name: str
    effective_from: str | None
    effective_to: str | None
    status: Literal["draft", "active", "archived"]
    notes: str | None
    created_at: str


# --- School Settings ---
class BellSlot(BaseModel):
    period: int = Field(..., ge=1, le=14)
    start: str
    end: str


class SchoolSettingsUpdate(BaseModel):
    school_name: str = Field(..., min_length=2, max_length=200)
    school_type: Literal["MTAL", "Anadolu", "Ortaokul", "İlkokul"]
    shift_mode: Literal["Normal", "İkili Öğretim"]
    institution_code: str = ""
    principal_name: str = ""
    vice_principal_names: list[str] = Field(default_factory=list)
    max_daily_periods: int = Field(default=12, ge=6, le=14)
    night_shift_start_period: int = Field(default=9, ge=6, le=14)
    bell_schedule_mon_thu: list[BellSlot] = Field(default_factory=list)
    bell_schedule_fri: list[BellSlot] = Field(default_factory=list)
    bell_schedule_by_day: dict[str, list[BellSlot]] = Field(default_factory=dict)
    backup_dir: str = "backups"
    legislation_params: dict[str, Any] = Field(default_factory=dict)


class SchoolSettingsRead(OrmBase):
    id: int
    term_id: int
    school_name: str
    school_type: str
    shift_mode: str
    institution_code: str
    principal_name: str
    vice_principal_names: list[str]
    max_daily_periods: int
    night_shift_start_period: int
    bell_schedule_mon_thu: list[dict[str, Any]]
    bell_schedule_fri: list[dict[str, Any]]
    bell_schedule_by_day: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
    backup_dir: str
    legislation_params: dict[str, Any]


# --- Departments ---
class DepartmentCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=150)
    code: str = ""
    chief_teacher_id: int | None = None


class DepartmentUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    code: str = ""
    chief_teacher_id: int | None = None


class DepartmentRead(OrmBase):
    id: int
    term_id: int
    name: str
    code: str
    chief_teacher_id: int | None


# --- Buildings ---
class BuildingCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=1, max_length=80)
    code: str = Field(default="", max_length=20)
    description: str = Field(default="", max_length=200)


class BuildingRead(OrmBase):
    id: int
    term_id: int
    name: str
    code: str
    description: str


# --- Rooms ---
class RoomCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=1, max_length=120)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    room_type: Literal["Normal", "Atölye", "Laboratuvar", "Spor Salonu"] = "Normal"
    capacity: int = Field(default=30, ge=1, le=500)
    department_id: int | None = None
    closed_slots: dict[str, list[int]] = Field(default_factory=dict)


class RoomUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    room_type: Literal["Normal", "Atölye", "Laboratuvar", "Spor Salonu"] = "Normal"
    capacity: int = Field(default=30, ge=1, le=500)
    department_id: int | None = None
    closed_slots: dict[str, list[int]] = Field(default_factory=dict)


class RoomRead(OrmBase):
    id: int
    term_id: int
    name: str
    building: str
    room_type: str
    capacity: int
    department_id: int | None
    closed_slots: dict[str, list[int]]


# --- Teachers ---
CadreType = Literal[
    "Genel Bilgi",
    "Atölye/Lab",
    "Sınıf",
    "İdareci",
    "BTR",
    "Rehber Öğretmen",
    "Ücretli",
    "Başka Okuldan Görevli",
]
EducationLevel = Literal["Lisans", "Yüksek Lisans", "Doktora"]
ChiefType = Literal["Yok", "Alan Şefi", "Atölye Şefi"]


class TeacherCreate(BaseModel):
    term_id: int
    full_name: str = Field(..., min_length=2, max_length=150)
    tc_no: str | None = None
    branch: str = Field(..., min_length=2, max_length=120)
    cadre_type: CadreType = "Genel Bilgi"
    education_level: EducationLevel = "Lisans"
    salary_hours: int = Field(default=15, ge=0, le=40)
    max_ekders: int = Field(default=15, ge=0, le=50)
    chief_type: ChiefType = "Yok"
    coordinator_hours: int = Field(default=0, ge=0, le=40)
    coordinator_days: list[int] = Field(default_factory=list)
    duty_exempt: bool = False
    has_class_guidance: bool = False
    has_club: bool = False
    dyk_hours: int = Field(default=0, ge=0, le=30)
    exercise_hours: int = Field(default=0, ge=0, le=20)
    closed_slots: dict[str, list[int]] = Field(default_factory=dict)
    start_date: str | None = None
    end_date: str | None = None
    is_active: bool = True
    status_note: str | None = None


class TeacherUpdate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    tc_no: str | None = None
    branch: str = Field(..., min_length=2, max_length=120)
    cadre_type: CadreType = "Genel Bilgi"
    education_level: EducationLevel = "Lisans"
    salary_hours: int = Field(default=15, ge=0, le=40)
    max_ekders: int = Field(default=15, ge=0, le=50)
    chief_type: ChiefType = "Yok"
    coordinator_hours: int = Field(default=0, ge=0, le=40)
    coordinator_days: list[int] = Field(default_factory=list)
    duty_exempt: bool = False
    has_class_guidance: bool = False
    has_club: bool = False
    dyk_hours: int = Field(default=0, ge=0, le=30)
    exercise_hours: int = Field(default=0, ge=0, le=20)
    closed_slots: dict[str, list[int]] = Field(default_factory=dict)
    start_date: str | None = None
    end_date: str | None = None
    is_active: bool = True
    status_note: str | None = None


class TeacherDeactivateRequest(BaseModel):
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    status_note: str = Field(..., min_length=2, max_length=250)
    replacement_teacher_id: int | None = None
    program_version_id: int | None = None


class TeacherDeactivateResponse(BaseModel):
    teacher: "TeacherRead"
    transferred_assignments: int


class TeacherRead(OrmBase):
    id: int
    term_id: int
    full_name: str
    tc_no: str | None
    branch: str
    cadre_type: str
    education_level: str
    salary_hours: int
    max_ekders: int
    chief_type: str
    coordinator_hours: int
    coordinator_days: list[int]
    duty_exempt: bool
    has_class_guidance: bool
    has_club: bool
    dyk_hours: int
    exercise_hours: int
    closed_slots: dict[str, list[int]]
    start_date: str | None
    end_date: str | None
    is_active: bool
    status_note: str | None


# --- Classes ---
class ClassRoomCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=1, max_length=80)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    grade_level: int = Field(default=9, ge=1, le=12)
    shift: Literal["Tam Gün", "Sabahçı", "Öğlenci"] = "Tam Gün"
    department_id: int | None = None
    homeroom_teacher_id: int | None = None
    daily_hours_matrix: dict[str, int] = Field(
        default_factory=lambda: {"0": 8, "1": 8, "2": 8, "3": 8, "4": 8}
    )
    ibe_days: list[int] = Field(default_factory=list)


class ClassRoomUpdate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    building: str = Field(default="Ana Bina", min_length=1, max_length=80)
    grade_level: int = Field(default=9, ge=1, le=12)
    shift: Literal["Tam Gün", "Sabahçı", "Öğlenci"] = "Tam Gün"
    department_id: int | None = None
    homeroom_teacher_id: int | None = None
    daily_hours_matrix: dict[str, int] = Field(
        default_factory=lambda: {"0": 8, "1": 8, "2": 8, "3": 8, "4": 8}
    )
    ibe_days: list[int] = Field(default_factory=list)


class ClassRoomRead(OrmBase):
    id: int
    term_id: int
    name: str
    building: str
    grade_level: int
    shift: str
    department_id: int | None
    homeroom_teacher_id: int | None
    daily_hours_matrix: dict[str, int]
    ibe_days: list[int]


# --- Subjects ---
class SubjectCreate(BaseModel):
    term_id: int
    name: str = Field(..., min_length=2, max_length=150)
    short_code: str = Field(..., min_length=1, max_length=20)
    weekly_hours: int = Field(default=2, ge=1, le=30)
    default_block_pattern: str = "2"
    is_workshop_group: bool = False
    required_room_type: Literal["Normal", "Atölye", "Laboratuvar", "Spor Salonu"] = "Normal"


class SubjectUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    short_code: str = Field(..., min_length=1, max_length=20)
    weekly_hours: int = Field(default=2, ge=1, le=30)
    default_block_pattern: str = "2"
    is_workshop_group: bool = False
    required_room_type: Literal["Normal", "Atölye", "Laboratuvar", "Spor Salonu"] = "Normal"


class SubjectRead(OrmBase):
    id: int
    term_id: int
    name: str
    short_code: str
    weekly_hours: int
    default_block_pattern: str
    is_workshop_group: bool
    required_room_type: str


# --- Assignments ---
class AssignmentTeacherInput(BaseModel):
    teacher_id: int
    room_id: int | None = None
    group_label: str = "Grup 1"


class AssignmentTeacherRead(OrmBase):
    id: int
    assignment_id: int
    teacher_id: int
    room_id: int | None
    group_label: str


class AssignmentCreate(BaseModel):
    term_id: int
    program_version_id: int
    class_id: int
    subject_id: int
    weekly_hours: int = Field(..., ge=1, le=30)
    block_pattern: str = "2"
    group_count: int = Field(default=1, ge=1, le=6)
    teachers: list[AssignmentTeacherInput] = Field(..., min_length=1)


class AssignmentUpdate(BaseModel):
    class_id: int
    subject_id: int
    weekly_hours: int = Field(..., ge=1, le=30)
    block_pattern: str = "2"
    group_count: int = Field(default=1, ge=1, le=6)
    teachers: list[AssignmentTeacherInput] = Field(..., min_length=1)


class AssignmentRead(OrmBase):
    id: int
    term_id: int
    program_version_id: int
    class_id: int
    subject_id: int
    weekly_hours: int
    block_pattern: str
    group_count: int
    teachers: list[AssignmentTeacherRead]


# --- Calendar Events ---
class CalendarEventCreate(BaseModel):
    term_id: int
    title: str = Field(..., min_length=2, max_length=150)
    event_type: Literal["Resmi Tatil", "Ara Tatil", "Kar Tatili", "İdari İzin", "Seminer Dönemi"] = "Resmi Tatil"
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    ekders_effect: Literal["kesilir", "odenecek", "sadece_gorev", "seminer_15"] = "kesilir"


class CalendarEventUpdate(BaseModel):
    title: str = Field(..., min_length=2, max_length=150)
    event_type: Literal["Resmi Tatil", "Ara Tatil", "Kar Tatili", "İdari İzin", "Seminer Dönemi"] = "Resmi Tatil"
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    ekders_effect: Literal["kesilir", "odenecek", "sadece_gorev", "seminer_15"] = "kesilir"


class CalendarEventRead(OrmBase):
    id: int
    term_id: int
    title: str
    event_type: str
    start_date: str
    end_date: str
    ekders_effect: str


# --- Excel & Smart Import ---
class ExcelImportResult(BaseModel):
    created: int
    skipped: int
    errors: list[str]


class SmartImportResult(BaseModel):
    entity: Literal["teachers", "classes", "subjects", "exam_students"]
    source_format: str
    dry_run: bool
    created: int
    updated: int
    skipped: int
    detected_headers: list[str]
    preview_rows: list[dict[str, Any]]
    warnings: list[str]
    errors: list[str]


class BilsaImportResult(BaseModel):
    term_id: int
    version_id: int
    buildings: int
    departments: int
    rooms: int
    teachers: int
    classes: int
    subjects: int
    assignments: int
    timetable_slots: int
    duty_locations: int
    duty_assignments: int
    warnings: list[str]
