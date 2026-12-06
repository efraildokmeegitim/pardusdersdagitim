export type LeaveType =
  | "Rapor"
  | "Sevk"
  | "Mazeret İzni"
  | "Görevli İzinli"
  | "Sendika / İdari";

export interface LeaveRecord {
  id: number;
  term_id: number;
  teacher_id: number;
  teacher_name: string;
  teacher_branch: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  start_period: number | null;
  end_period: number | null;
  notes: string | null;
}

export interface SubstitutionRecord {
  id: number;
  term_id: number;
  leave_id: number;
  date: string;
  period: number;
  class_id: number;
  subject_id: number;
  original_teacher_id: number;
  substitute_teacher_id: number;
  substitute_teacher_name: string;
  group_label: string;
  notes: string | null;
}

export interface SubstituteCandidate {
  teacher_id: number;
  teacher_name: string;
  branch: string;
  priority: number;
  reason: string;
}

export interface VacantLessonItem {
  leave_id: number;
  period: number;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  group_label: string;
  original_teacher_id: number;
  original_teacher_name: string;
  assigned_substitution: SubstitutionRecord | null;
  candidates: SubstituteCandidate[];
}

export interface AffectedDutyItem {
  teacher_id: number;
  teacher_name: string;
  location_name: string;
  suggested_replacements: string[];
}

export interface DailyStatusResponse {
  date: string;
  weekday: number;
  program_version_id: number | null;
  program_version_name: string | null;
  leaves: LeaveRecord[];
  vacant_lessons: VacantLessonItem[];
  affected_duties: AffectedDutyItem[];
  affected_coordinators: string[];
}
