export interface SmartInsight {
  severity: "error" | "warning" | "info" | "ok";
  title: string;
  detail: string;
  action_nav: string;
  action_label: string;
}

export interface SmartStats {
  total_placed_slots: number;
  total_assigned_hours: number;
  building_switches: number;
  duty_assigned_count: number;
  duty_required_total: number;
  active_buildings: number;
}

export interface SmartInsightsResponse {
  insights: SmartInsight[];
  stats: SmartStats;
}

export interface FreeTeacherItem {
  id: number;
  full_name: string;
  branch: string;
  cadre_type: string;
  daily_load: number;
}

export interface DutyTeacherTodayItem {
  teacher_id: number;
  teacher_name: string;
  location_name: string;
  building: string;
}

export interface LiveStatusResponse {
  day: number;
  period: number;
  busy_count: number;
  free_teachers: FreeTeacherItem[];
  duty_teachers: DutyTeacherTodayItem[];
}

export interface GlobalSearchResponse {
  teachers: { id: number; full_name: string; branch: string }[];
  classes: { id: number; name: string; building: string; grade_level: number }[];
  subjects: { id: number; name: string; short_code: string }[];
  rooms: { id: number; name: string; building: string; room_type: string }[];
  duty_locations: { id: number; name: string; building: string }[];
}
