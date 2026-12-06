from datetime import datetime, timezone
from typing import Any
from sqlalchemy import Boolean, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat()


def default_mon_thu_bells() -> list[dict[str, Any]]:
    return [
        {"period": 1, "start": "08:30", "end": "09:10"},
        {"period": 2, "start": "09:20", "end": "10:00"},
        {"period": 3, "start": "10:10", "end": "10:50"},
        {"period": 4, "start": "11:00", "end": "11:40"},
        {"period": 5, "start": "11:50", "end": "12:30"},
        {"period": 6, "start": "13:15", "end": "13:55"},
        {"period": 7, "start": "14:05", "end": "14:45"},
        {"period": 8, "start": "14:55", "end": "15:35"},
        {"period": 9, "start": "15:45", "end": "16:25"},
        {"period": 10, "start": "16:35", "end": "17:15"},
        {"period": 11, "start": "17:25", "end": "18:05"},
        {"period": 12, "start": "18:15", "end": "18:55"},
    ]


def default_fri_bells() -> list[dict[str, Any]]:
    return [
        {"period": 1, "start": "08:30", "end": "09:10"},
        {"period": 2, "start": "09:20", "end": "10:00"},
        {"period": 3, "start": "10:10", "end": "10:50"},
        {"period": 4, "start": "11:00", "end": "11:40"},
        {"period": 5, "start": "11:50", "end": "12:30"},
        {"period": 6, "start": "13:45", "end": "14:25"},
        {"period": 7, "start": "14:35", "end": "15:15"},
        {"period": 8, "start": "15:25", "end": "16:05"},
        {"period": 9, "start": "16:15", "end": "16:55"},
        {"period": 10, "start": "17:05", "end": "17:45"},
        {"period": 11, "start": "17:55", "end": "18:35"},
        {"period": 12, "start": "18:45", "end": "19:25"},
    ]


def default_legislation_params() -> dict[str, Any]:
    return {
        "salary_hours_general": 15,
        "salary_hours_workshop": 20,
        "salary_hours_primary": 18,
        "max_ekders_general": 15,
        "max_ekders_workshop": 24,
        "chief_hours_department": 10,
        "chief_hours_workshop": 6,
        "max_duty_hours": 3,
        "prep_divisor": 10,
        "btr_fixed_hours": 18,
        "yl_bonus_pct": 7,
        "dr_bonus_pct": 20,
        "seminar_daily_hours": 3,
    }


def default_daily_hours_matrix() -> dict[str, int]:
    return {"0": 8, "1": 8, "2": 8, "3": 8, "4": 8}


class AcademicTerm(Base):
    __tablename__ = "academic_terms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    start_date: Mapped[str] = mapped_column(String(10), nullable=False)
    end_date: Mapped[str] = mapped_column(String(10), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_readonly: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)


class ProgramVersion(Base):
    __tablename__ = "program_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    effective_from: Mapped[str | None] = mapped_column(String(10), nullable=True)
    effective_to: Mapped[str | None] = mapped_column(String(10), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="draft", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)


class SchoolSettings(Base):
    __tablename__ = "school_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    school_name: Mapped[str] = mapped_column(String(200), default="Pardus Anadolu / MTAL Lisesi", nullable=False)
    school_type: Mapped[str] = mapped_column(String(30), default="MTAL", nullable=False)
    shift_mode: Mapped[str] = mapped_column(String(30), default="Normal", nullable=False)
    institution_code: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    principal_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    vice_principal_names: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    max_daily_periods: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    night_shift_start_period: Mapped[int] = mapped_column(Integer, default=9, nullable=False)
    bell_schedule_mon_thu: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, default=default_mon_thu_bells, nullable=False
    )
    bell_schedule_fri: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON, default=default_fri_bells, nullable=False
    )
    bell_schedule_by_day: Mapped[dict[str, list[dict[str, Any]]]] = mapped_column(
        JSON, default=dict, nullable=False
    )
    backup_dir: Mapped[str] = mapped_column(String(300), default="backups", nullable=False)
    legislation_params: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=default_legislation_params, nullable=False
    )


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    chief_teacher_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("teachers.id", ondelete="SET NULL", use_alter=True, name="fk_dept_chief_teacher"),
        nullable=True,
    )


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    code: Mapped[str] = mapped_column(String(20), default="", nullable=False)
    description: Mapped[str] = mapped_column(String(200), default="", nullable=False)


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    building: Mapped[str] = mapped_column(String(80), default="Ana Bina", nullable=False)
    room_type: Mapped[str] = mapped_column(String(40), default="Normal", nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    department_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True
    )
    closed_slots: Mapped[dict[str, list[int]]] = mapped_column(JSON, default=dict, nullable=False)


class Teacher(Base):
    __tablename__ = "teachers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    tc_no: Mapped[str | None] = mapped_column(String(11), nullable=True)
    branch: Mapped[str] = mapped_column(String(120), nullable=False)
    cadre_type: Mapped[str] = mapped_column(String(50), default="Genel Bilgi", nullable=False)
    education_level: Mapped[str] = mapped_column(String(30), default="Lisans", nullable=False)
    salary_hours: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    max_ekders: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    chief_type: Mapped[str] = mapped_column(String(30), default="Yok", nullable=False)
    coordinator_hours: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    coordinator_days: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)
    duty_exempt: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    has_class_guidance: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    has_club: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    dyk_hours: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    exercise_hours: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    closed_slots: Mapped[dict[str, list[int]]] = mapped_column(JSON, default=dict, nullable=False)
    start_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    end_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    status_note: Mapped[str | None] = mapped_column(String(250), nullable=True)


class ClassRoom(Base):
    __tablename__ = "classes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    building: Mapped[str] = mapped_column(String(80), default="Ana Bina", nullable=False)
    grade_level: Mapped[int] = mapped_column(Integer, default=9, nullable=False)
    shift: Mapped[str] = mapped_column(String(30), default="Tam Gün", nullable=False)
    department_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True
    )
    homeroom_teacher_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="SET NULL"), nullable=True
    )
    daily_hours_matrix: Mapped[dict[str, int]] = mapped_column(
        JSON, default=default_daily_hours_matrix, nullable=False
    )
    ibe_days: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)


class Subject(Base):
    __tablename__ = "subjects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    short_code: Mapped[str] = mapped_column(String(20), nullable=False)
    weekly_hours: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    default_block_pattern: Mapped[str] = mapped_column(String(40), default="2", nullable=False)
    is_workshop_group: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    required_room_type: Mapped[str] = mapped_column(String(40), default="Normal", nullable=False)


class Assignment(Base):
    __tablename__ = "assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    program_version_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("program_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    class_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("classes.id", ondelete="CASCADE"), nullable=False
    )
    subject_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    weekly_hours: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    block_pattern: Mapped[str] = mapped_column(String(40), default="2", nullable=False)
    group_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    teachers: Mapped[list["AssignmentTeacher"]] = relationship(
        "AssignmentTeacher",
        back_populates="assignment",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class AssignmentTeacher(Base):
    __tablename__ = "assignment_teachers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    assignment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    room_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    group_label: Mapped[str] = mapped_column(String(50), default="Grup 1", nullable=False)

    assignment: Mapped[Assignment] = relationship("Assignment", back_populates="teachers")


class CalendarEvent(Base):
    __tablename__ = "calendar_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    event_type: Mapped[str] = mapped_column(String(40), default="Resmi Tatil", nullable=False)
    start_date: Mapped[str] = mapped_column(String(10), nullable=False)
    end_date: Mapped[str] = mapped_column(String(10), nullable=False)
    ekders_effect: Mapped[str] = mapped_column(String(30), default="kesilir", nullable=False)


class TimetableSlot(Base):
    __tablename__ = "timetable_slots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    program_version_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("program_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assignment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day: Mapped[int] = mapped_column(Integer, nullable=False)
    period: Mapped[int] = mapped_column(Integer, nullable=False)
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_night_shift: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class DutyLocation(Base):
    __tablename__ = "duty_locations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    building: Mapped[str] = mapped_column(String(80), default="Ana Bina", nullable=False)
    shift: Mapped[str] = mapped_column(String(30), default="Tam Gün", nullable=False)
    required_teachers: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class DutyAssignment(Base):
    __tablename__ = "duty_schedule"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    program_version_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("program_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rotation_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    day: Mapped[int] = mapped_column(Integer, nullable=False)
    location_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("duty_locations.id", ondelete="CASCADE"), nullable=False
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class TeacherLeave(Base):
    __tablename__ = "leaves"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    leave_type: Mapped[str] = mapped_column(String(40), default="Rapor", nullable=False)
    start_date: Mapped[str] = mapped_column(String(10), nullable=False)
    end_date: Mapped[str] = mapped_column(String(10), nullable=False)
    start_period: Mapped[int | None] = mapped_column(Integer, nullable=True)
    end_period: Mapped[int | None] = mapped_column(Integer, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class Substitution(Base):
    __tablename__ = "substitutions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    leave_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("leaves.id", ondelete="CASCADE"), nullable=False, index=True
    )
    date: Mapped[str] = mapped_column(String(10), nullable=False, index=True)
    period: Mapped[int] = mapped_column(Integer, nullable=False)
    class_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("classes.id", ondelete="CASCADE"), nullable=False
    )
    subject_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    original_teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    substitute_teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    group_label: Mapped[str] = mapped_column(String(50), default="Tam Sınıf", nullable=False)
    notes: Mapped[str | None] = mapped_column(String(250), nullable=True)


class ExamCommission(Base):
    __tablename__ = "exam_commissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exam_date: Mapped[str] = mapped_column(String(10), nullable=False)
    exam_type: Mapped[str] = mapped_column(String(60), default="Sorumluluk Sınavı", nullable=False)
    exam_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="Komisyon Üyesi", nullable=False)
    hours: Mapped[int] = mapped_column(Integer, default=5, nullable=False)


class EkDersMonthly(Base):
    __tablename__ = "ekders_monthly"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    month: Mapped[int] = mapped_column(Integer, nullable=False)
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    is_finalized: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    daily_hours: Mapped[dict[str, int]] = mapped_column(JSON, default=dict, nullable=False)
    gunduz_101: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    gece_102: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    hazirlik_planlama: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    seflik: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    koordinatorluk: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    nobet: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    ikame: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rehberlik_kulup: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    dyk: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    egzersiz: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sinav_gorevi: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    btr_rehber_sabit: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    yl_dr_esas_saat: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    yl_dr_bonus_pct: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sgk_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_hours: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    manual_overrides: Mapped[dict[str, int]] = mapped_column(JSON, default=dict, nullable=False)


class Exam(Base):
    __tablename__ = "exams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    exam_date: Mapped[str] = mapped_column(String(10), nullable=False)
    period: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class ExamStudent(Base):
    __tablename__ = "exam_students"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    exam_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True
    )
    student_no: Mapped[str] = mapped_column(String(30), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    class_name: Mapped[str] = mapped_column(String(60), nullable=False)
    grade_level: Mapped[int] = mapped_column(Integer, default=9, nullable=False)


class ExamRoom(Base):
    __tablename__ = "exam_rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    exam_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True
    )
    room_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    room_name: Mapped[str] = mapped_column(String(120), nullable=False)
    rows: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    cols: Mapped[int] = mapped_column(Integer, default=6, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, default=30, nullable=False)


class ExamSeating(Base):
    __tablename__ = "exam_seating"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    exam_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exam_room_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exam_rooms.id", ondelete="CASCADE"), nullable=False
    )
    student_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exam_students.id", ondelete="CASCADE"), nullable=False
    )
    seat_row: Mapped[int] = mapped_column(Integer, nullable=False)
    seat_col: Mapped[int] = mapped_column(Integer, nullable=False)
    seat_no: Mapped[int] = mapped_column(Integer, nullable=False)


class ExamProctor(Base):
    __tablename__ = "exam_proctors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    exam_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exam_room_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("exam_rooms.id", ondelete="CASCADE"), nullable=False
    )
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(40), default="Salon Başkanı", nullable=False)


class IbeBusiness(Base):
    __tablename__ = "ibe_businesses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    sector: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    address: Mapped[str] = mapped_column(String(250), default="", nullable=False)
    contact_person: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    phone: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    master_trainer: Mapped[str] = mapped_column(String(120), default="", nullable=False)


class IbePlacement(Base):
    __tablename__ = "ibe_placements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    business_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("ibe_businesses.id", ondelete="CASCADE"), nullable=False
    )
    student_name: Mapped[str] = mapped_column(String(150), nullable=False)
    student_no: Mapped[str] = mapped_column(String(30), default="", nullable=False)
    class_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("classes.id", ondelete="SET NULL"), nullable=True
    )
    coordinator_teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    supervision_day: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    weekly_hours: Mapped[int] = mapped_column(Integer, default=2, nullable=False)


class Announcement(Base):
    __tablename__ = "announcements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    body: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(60), nullable=False, unique=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="Müdür Yardımcısı", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(60), default="Sistem", nullable=False)
    user_role: Mapped[str] = mapped_column(String(40), default="İdare", nullable=False)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)


class CourseGroup(Base):
    __tablename__ = "course_groups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_type: Mapped[str] = mapped_column(String(40), default="DYK", nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    subject_name: Mapped[str] = mapped_column(String(120), nullable=False)
    grade_level: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    teacher_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("teachers.id", ondelete="CASCADE"), nullable=False
    )
    room_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    student_count: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    start_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    end_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    sessions: Mapped[list["CourseSession"]] = relationship(
        "CourseSession",
        back_populates="course_group",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class CourseSession(Base):
    __tablename__ = "course_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_group_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("course_groups.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day: Mapped[int] = mapped_column(Integer, nullable=False)
    start_time: Mapped[str] = mapped_column(String(5), default="09:00", nullable=False)
    end_time: Mapped[str] = mapped_column(String(5), default="10:30", nullable=False)
    hours: Mapped[int] = mapped_column(Integer, default=2, nullable=False)

    course_group: Mapped[CourseGroup] = relationship("CourseGroup", back_populates="sessions")


class ResponsibilitySession(Base):
    __tablename__ = "responsibility_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    start_date: Mapped[str] = mapped_column(String(10), nullable=False)
    end_date: Mapped[str] = mapped_column(String(10), nullable=False)
    daily_slots: Mapped[str] = mapped_column(Text, default='["09:00", "11:00", "13:30", "15:30"]')
    room_names: Mapped[str] = mapped_column(Text, default='["Derslik 1", "Derslik 2", "Derslik 3", "Derslik 4"]')
    created_at: Mapped[str] = mapped_column(String(32), default="")

    exams: Mapped[list["ResponsibilityExam"]] = relationship(
        "ResponsibilityExam",
        back_populates="session",
        cascade="all, delete-orphan",
    )


class ResponsibilityExam(Base):
    __tablename__ = "responsibility_exams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(
        ForeignKey("responsibility_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    course_name: Mapped[str] = mapped_column(String(200), nullable=False)
    grade_level: Mapped[int] = mapped_column(Integer, default=9)
    exam_type: Mapped[str] = mapped_column(String(40), default="Yazılı")
    student_names: Mapped[str] = mapped_column(Text, default="[]")
    commission_teacher_ids: Mapped[str] = mapped_column(Text, default="[]")
    scheduled_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    scheduled_time: Mapped[str | None] = mapped_column(String(10), nullable=True)
    room_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str] = mapped_column(String(300), default="")

    session: Mapped[ResponsibilitySession] = relationship("ResponsibilitySession", back_populates="exams")


class BellProfile(Base):
    __tablename__ = "bell_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    profile_type: Mapped[str] = mapped_column(String(30), default="normal", nullable=False)
    weekdays: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    student_bell_offset_min: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    slots: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)


class BellSettings(Base):
    __tablename__ = "bell_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    active_override_profile_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("bell_profiles.id", ondelete="SET NULL"), nullable=True
    )
    override_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    mute_until: Mapped[str | None] = mapped_column(String(40), nullable=True)
    skip_holidays: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    skip_weekends: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    master_volume: Mapped[int] = mapped_column(Integer, default=85, nullable=False)
    student_sound: Mapped[str] = mapped_column(String(160), default="builtin:westminster", nullable=False)
    teacher_sound: Mapped[str] = mapped_column(String(160), default="builtin:classic_chime", nullable=False)
    exit_sound: Mapped[str] = mapped_column(String(160), default="builtin:soft_bell", nullable=False)
    lunch_sound: Mapped[str] = mapped_column(String(160), default="builtin:melody_bright", nullable=False)
    anthem_sound: Mapped[str] = mapped_column(String(160), default="builtin:anthem_fanfare", nullable=False)
    emergency_sound: Mapped[str] = mapped_column(String(160), default="builtin:emergency_siren", nullable=False)
    break_music_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    break_music_volume: Mapped[int] = mapped_column(Integer, default=35, nullable=False)
    break_music_sound: Mapped[str | None] = mapped_column(String(160), nullable=True)
    audio_output_mode: Mapped[str] = mapped_column(String(20), default="browser", nullable=False)


class BellAnnouncement(Base):
    __tablename__ = "bell_announcements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    time_hhmm: Mapped[str] = mapped_column(String(5), nullable=False)
    weekdays: Mapped[list[int]] = mapped_column(JSON, default=list, nullable=False)
    specific_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    sound_key: Mapped[str | None] = mapped_column(String(160), nullable=True)
    tts_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class BellLog(Base):
    __tablename__ = "bell_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    triggered_at: Mapped[str] = mapped_column(String(40), default=_utc_now_iso, nullable=False)
    event_type: Mapped[str] = mapped_column(String(30), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    sound_key: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    profile_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    source: Mapped[str] = mapped_column(String(20), default="auto", nullable=False)


class BellDaySchedule(Base):
    __tablename__ = "bell_day_schedules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    term_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("academic_terms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    student_bell_offset_min: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    slots: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
