export interface ExamRecord {
  id: number;
  term_id: number;
  name: string;
  exam_date: string;
  period: number;
  notes: string | null;
}

export interface ExamSeatDetail {
  seat_no: number;
  seat_row: number;
  seat_col: number;
  student_id: number;
  student_no: string;
  full_name: string;
  class_name: string;
  grade_level: number;
}

export interface ExamProctorDetail {
  teacher_id: number;
  teacher_name: string;
  role: string;
}

export interface ExamRoomDetail {
  id: number;
  room_name: string;
  rows: number;
  cols: number;
  capacity: number;
  seats: ExamSeatDetail[];
  proctors: ExamProctorDetail[];
}

export interface ExamDetailResponse {
  exam: ExamRecord;
  student_count: number;
  rooms: ExamRoomDetail[];
}

export interface ExamGenerateResponse {
  placed_count: number;
  unplaced_count: number;
  same_grade_adjacent_count: number;
  proctors_assigned: number;
}

export interface ResponsibilitySessionItem {
  id: number;
  term_id: number;
  name: string;
  start_date: string;
  end_date: string;
  daily_slots: string[];
  room_names: string[];
  created_at: string;
  exam_count: number;
  scheduled_count: number;
}

export interface ResponsibilitySessionCreate {
  term_id: number;
  name: string;
  start_date: string;
  end_date: string;
  daily_slots: string[];
  room_names: string[];
}

export interface ResponsibilityExamItem {
  id: number;
  session_id: number;
  course_name: string;
  grade_level: number;
  exam_type: string;
  student_names: string[];
  commission_teacher_ids: number[];
  commission_teacher_names: string[];
  scheduled_date: string | null;
  scheduled_time: string | null;
  room_name: string | null;
  notes: string;
}

export interface ResponsibilityExamCreate {
  course_name: string;
  grade_level: number;
  exam_type: string;
  student_names: string[];
  commission_teacher_ids: number[];
  notes?: string;
}

export interface ResponsibilitySolveResponse {
  status: string;
  placed_count: number;
  unplaced_count: number;
  unplaced_exam_ids: number[];
  message: string;
}

export interface ResponsibilitySyncResponse {
  synced_count: number;
  session_id: number;
  message: string;
}
