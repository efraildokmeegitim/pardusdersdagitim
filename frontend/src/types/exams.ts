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
