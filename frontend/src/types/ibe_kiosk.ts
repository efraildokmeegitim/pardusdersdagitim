import type { BellDailyEvent } from "./bell";

export interface IbeBusiness {
  id: number;
  term_id: number;
  name: string;
  sector: string;
  address: string;
  contact_person: string;
  phone: string;
  master_trainer: string;
}

export interface IbePlacementDetail {
  id: number;
  term_id: number;
  business_id: number;
  business_name: string;
  student_name: string;
  student_no: string;
  class_id: number | null;
  class_name: string;
  coordinator_teacher_id: number;
  coordinator_name: string;
  supervision_day: number;
  weekly_hours: number;
}

export interface IbeConflict {
  placement_id: number;
  coordinator_name: string;
  business_name: string;
  student_name: string;
  day_name: string;
  message: string;
}

export interface KioskBoardData {
  date: string;
  weekday: number;
  school_name: string;
  term_name: string;
  bells: { period: number; start: string; end: string }[];
  active_bell_profile?: string | null;
  bell_events?: BellDailyEvent[];
  duties: { location: string; teacher: string }[];
  leaves: { teacher: string; leave_type: string; scope: string }[];
  substitutions: {
    period: number;
    original_teacher: string;
    substitute_teacher: string;
  }[];
  announcements: { id: number; title: string; body: string }[];
}

export interface AnnouncementRecord {
  id: number;
  term_id: number;
  title: string;
  body: string;
  is_active: boolean;
  created_at: string;
}

export interface UserRecord {
  id: number;
  username: string;
  full_name: string;
  role: "Müdür" | "Müdür Yardımcısı" | "Alan Şefi";
  is_active: boolean;
}

export interface AuditLogRecord {
  id: number;
  username: string;
  user_role: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
}
