export type CourseType = "DYK" | "Açık Lise / MAÖL" | "Egzersiz";

export interface CourseSessionItem {
  id: number;
  course_group_id: number;
  day: number;
  start_time: string;
  end_time: string;
  hours: number;
}

export interface CourseGroupDetail {
  id: number;
  term_id: number;
  course_type: CourseType;
  name: string;
  subject_name: string;
  grade_level: number;
  teacher_id: number;
  teacher_name: string;
  room_id: number | null;
  room_name: string | null;
  student_count: number;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  sessions: CourseSessionItem[];
}
