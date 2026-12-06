export interface SlotTeacherDetail {
  teacher_id: number;
  teacher_name: string;
  room_id: number | null;
  room_name: string | null;
  group_label: string;
}

export interface TimetableSlotDetail {
  id: number;
  assignment_id: number;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  short_code: string;
  day: number;
  period: number;
  is_locked: boolean;
  is_night_shift: boolean;
  teachers: SlotTeacherDetail[];
}

export interface PreflightIssue {
  level: "error" | "warning";
  code: string;
  message: string;
  entity_type: string;
  entity_id: number | null;
}

export interface PreflightResult {
  ok: boolean;
  issues: PreflightIssue[];
}

export interface SolveTimetableResponse {
  status: "optimal" | "feasible" | "infeasible" | "error";
  message: string;
  solve_time_ms: number;
  stats: Record<string, number>;
  slots: TimetableSlotDetail[];
}

export interface CheckMoveResponse {
  ok: boolean;
  issues: PreflightIssue[];
}

export interface VersionDiffItem {
  class_name: string;
  subject_name: string;
  change_type: "added" | "removed" | "moved";
  detail: string;
}

export interface VersionCompareResponse {
  version_a_name: string;
  version_b_name: string;
  unchanged_count: number;
  changes: VersionDiffItem[];
}
