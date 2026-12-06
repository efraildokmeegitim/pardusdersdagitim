export interface DutyLocation {
  id: number;
  term_id: number;
  name: string;
  building: string;
  shift: "Tam Gün" | "Sabahçı" | "Öğlenci";
  required_teachers: number;
  is_active: boolean;
}

export interface DutyAssignmentDetail {
  id: number;
  rotation_index: number;
  day: number;
  location_id: number;
  location_name: string;
  location_shift: string;
  teacher_id: number;
  teacher_name: string;
  teacher_branch: string;
  is_locked: boolean;
}

export interface DutySolveResponse {
  status: "optimal" | "feasible" | "infeasible";
  message: string;
  solve_time_ms: number;
  assignments: DutyAssignmentDetail[];
}

export interface DutyCandidate {
  teacher_id: number;
  full_name: string;
  branch: string;
  weekly_duty_count: number;
  same_building: boolean;
  teaches_today: boolean;
  has_duty_today: boolean;
  duty_today_location: string | null;
  is_coordinator_today: boolean;
  is_exempt: boolean;
  eligible: boolean;
  warning: string | null;
}
