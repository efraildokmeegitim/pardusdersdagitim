export interface AcademicTerm {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  is_readonly: boolean;
  created_at: string;
}

export interface ProgramVersion {
  id: number;
  term_id: number;
  name: string;
  effective_from: string | null;
  effective_to: string | null;
  status: "draft" | "active" | "archived";
  notes: string | null;
  created_at: string;
}

export interface TermSummaryStats {
  teachers_active: number;
  teachers_inactive: number;
  classes: number;
  rooms: number;
  departments: number;
  subjects: number;
  assignments: number;
  program_versions: number;
}

export interface BellSlot {
  period: number;
  start: string;
  end: string;
}

export interface SchoolSettings {
  id: number;
  term_id: number;
  school_name: string;
  school_type: "MTAL" | "Anadolu" | "Ortaokul" | "İlkokul";
  shift_mode: "Normal" | "İkili Öğretim";
  institution_code: string;
  principal_name: string;
  vice_principal_names: string[];
  max_daily_periods: number;
  night_shift_start_period: number;
  bell_schedule_mon_thu: BellSlot[];
  bell_schedule_fri: BellSlot[];
  bell_schedule_by_day?: Record<string, BellSlot[]>;
  backup_dir: string;
  legislation_params: Record<string, number>;
}

export interface Department {
  id: number;
  term_id: number;
  name: string;
  code: string;
  chief_teacher_id: number | null;
}

export interface Building {
  id: number;
  term_id: number;
  name: string;
  code: string;
  description: string;
}

export interface Room {
  id: number;
  term_id: number;
  name: string;
  building: string;
  room_type: "Normal" | "Atölye" | "Laboratuvar" | "Spor Salonu";
  capacity: number;
  department_id: number | null;
  closed_slots: Record<string, number[]>;
}

export type CadreType =
  | "Genel Bilgi"
  | "Atölye/Lab"
  | "Sınıf"
  | "İdareci"
  | "BTR"
  | "Rehber Öğretmen"
  | "Ücretli"
  | "Başka Okuldan Görevli";

export interface Teacher {
  id: number;
  term_id: number;
  full_name: string;
  tc_no: string | null;
  branch: string;
  cadre_type: CadreType;
  education_level: "Lisans" | "Yüksek Lisans" | "Doktora";
  salary_hours: number;
  max_ekders: number;
  chief_type: "Yok" | "Alan Şefi" | "Atölye Şefi";
  coordinator_hours: number;
  coordinator_days: number[];
  duty_exempt: boolean;
  has_class_guidance: boolean;
  has_club: boolean;
  dyk_hours: number;
  exercise_hours: number;
  closed_slots: Record<string, number[]>;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  status_note: string | null;
}

export interface ClassRoom {
  id: number;
  term_id: number;
  name: string;
  building: string;
  grade_level: number;
  shift: "Tam Gün" | "Sabahçı" | "Öğlenci";
  department_id: number | null;
  homeroom_teacher_id: number | null;
  daily_hours_matrix: Record<string, number>;
  ibe_days: number[];
}

export interface Subject {
  id: number;
  term_id: number;
  name: string;
  short_code: string;
  weekly_hours: number;
  default_block_pattern: string;
  is_workshop_group: boolean;
  required_room_type: "Normal" | "Atölye" | "Laboratuvar" | "Spor Salonu";
}

export interface AssignmentTeacher {
  id?: number;
  assignment_id?: number;
  teacher_id: number;
  room_id: number | null;
  group_label: string;
}

export interface Assignment {
  id: number;
  term_id: number;
  program_version_id: number;
  class_id: number;
  subject_id: number;
  weekly_hours: number;
  block_pattern: string;
  group_count: number;
  teachers: AssignmentTeacher[];
}

export interface CalendarEvent {
  id: number;
  term_id: number;
  title: string;
  event_type:
    | "Resmi Tatil"
    | "Ara Tatil"
    | "Kar Tatili"
    | "İdari İzin"
    | "Seminer Dönemi";
  start_date: string;
  end_date: string;
  ekders_effect: "kesilir" | "odenecek" | "sadece_gorev" | "seminer_15";
}

export interface ExcelImportResult {
  created: number;
  skipped: number;
  errors: string[];
}

export type ImportEntity = "teachers" | "classes" | "subjects" | "exam_students";
export type ImportSourcePreset = "excel" | "mebbis" | "eokul";

export interface SmartImportResult {
  entity: ImportEntity;
  source_format: string;
  dry_run: boolean;
  created: number;
  updated: number;
  skipped: number;
  detected_headers: string[];
  preview_rows: Record<string, string | number>[];
  warnings: string[];
  errors: string[];
}

export interface BilsaImportResult {
  term_id: number;
  version_id: number;
  buildings: number;
  departments: number;
  rooms: number;
  teachers: number;
  classes: number;
  subjects: number;
  assignments: number;
  timetable_slots: number;
  duty_locations: number;
  duty_assignments: number;
  warnings: string[];
}
