import type { HealthResponse } from "../types/health";
import type {
  AcademicTerm,
  Assignment,
  AssignmentTeacher,
  BilsaImportResult,
  Building,
  CalendarEvent,
  ClassRoom,
  Department,
  ExcelImportResult,
  ImportEntity,
  ImportSourcePreset,
  ProgramVersion,
  Room,
  SchoolSettings,
  SmartImportResult,
  Subject,
  Teacher,
  TermSummaryStats,
} from "../types/definitions";
import type {
  CheckMoveResponse,
  PreflightResult,
  SolveTimetableResponse,
  TimetableSlotDetail,
  VersionCompareResponse,
} from "../types/timetable";
import type {
  DutyAssignmentDetail,
  DutyCandidate,
  DutyLocation,
  DutySolveResponse,
} from "../types/duty";
import type {
  DailyStatusResponse,
  LeaveRecord,
  LeaveType,
  SubstitutionRecord,
} from "../types/leaves";
import type {
  EkDersMonthly,
  ExamCommission,
  ExamCommissionType,
} from "../types/ekders";
import type {
  ExamDetailResponse,
  ExamGenerateResponse,
  ExamRecord,
} from "../types/exams";
import type {
  AnnouncementRecord,
  AuditLogRecord,
  IbeBusiness,
  IbeConflict,
  IbePlacementDetail,
  KioskBoardData,
  UserRecord,
} from "../types/ibe_kiosk";
import type {
  GlobalSearchResponse,
  LiveStatusResponse,
  SmartInsightsResponse,
} from "../types/smart";
import type {
  CourseGroupDetail,
  CourseSessionItem,
  CourseType,
} from "../types/courses";
import type {
  ResponsibilityExamCreate,
  ResponsibilityExamItem,
  ResponsibilitySessionCreate,
  ResponsibilitySessionItem,
  ResponsibilitySolveResponse,
  ResponsibilitySyncResponse,
} from "../types/exams";
import type {
  BellAnnouncement,
  BellDaySchedule,
  BellLog,
  BellOverview,
  BellProfile,
  BellSettings,
  BellSlotItem,
  BellSoundItem,
} from "../types/bell";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let detail = `Sunucu hatası: HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody.detail) detail = errBody.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/api/health");
}

// --- Terms & Program Versions ---
export function listTerms(): Promise<AcademicTerm[]> {
  return request<AcademicTerm[]>("/api/terms");
}

export function createTerm(payload: {
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}): Promise<AcademicTerm> {
  return request<AcademicTerm>("/api/terms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function activateTerm(termId: number): Promise<AcademicTerm> {
  return request<AcademicTerm>(`/api/terms/${termId}/activate`, {
    method: "POST",
  });
}

export function archiveTerm(termId: number): Promise<AcademicTerm> {
  return request<AcademicTerm>(`/api/terms/${termId}/archive`, {
    method: "POST",
  });
}

export function cloneTerm(
  termId: number,
  payload: { name: string; start_date: string; end_date: string }
): Promise<AcademicTerm> {
  return request<AcademicTerm>(`/api/terms/${termId}/clone`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getTermSummary(termId: number): Promise<TermSummaryStats> {
  return request<TermSummaryStats>(`/api/terms/${termId}/summary`);
}

export function seedDemoData(): Promise<AcademicTerm> {
  return request<AcademicTerm>("/api/terms/seed-demo", { method: "POST" });
}

export function listProgramVersions(termId: number): Promise<ProgramVersion[]> {
  return request<ProgramVersion[]>(`/api/terms/${termId}/versions`);
}

export function createProgramVersion(
  termId: number,
  payload: {
    name: string;
    effective_from?: string | null;
    notes?: string | null;
    source_version_id?: number | null;
  }
): Promise<ProgramVersion> {
  return request<ProgramVersion>(`/api/terms/${termId}/versions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function activateProgramVersion(
  termId: number,
  versionId: number,
  effectiveFrom: string
): Promise<ProgramVersion> {
  return request<ProgramVersion>(
    `/api/terms/${termId}/versions/${versionId}/activate`,
    {
      method: "POST",
      body: JSON.stringify({ effective_from: effectiveFrom }),
    }
  );
}

// --- School Settings ---
export function getSchoolSettings(termId: number): Promise<SchoolSettings> {
  return request<SchoolSettings>(`/api/settings?term_id=${termId}`);
}

export function updateSchoolSettings(
  termId: number,
  payload: Omit<SchoolSettings, "id" | "term_id">
): Promise<SchoolSettings> {
  return request<SchoolSettings>(`/api/settings?term_id=${termId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

// --- Departments ---
export function listDepartments(termId: number): Promise<Department[]> {
  return request<Department[]>(`/api/departments?term_id=${termId}`);
}

export function createDepartment(
  payload: Omit<Department, "id">
): Promise<Department> {
  return request<Department>("/api/departments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteDepartment(id: number): Promise<void> {
  return request<void>(`/api/departments/${id}`, { method: "DELETE" });
}

// --- Rooms ---
export function listRooms(termId: number): Promise<Room[]> {
  return request<Room[]>(`/api/rooms?term_id=${termId}`);
}

export function createRoom(payload: Omit<Room, "id">): Promise<Room> {
  return request<Room>("/api/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteRoom(id: number): Promise<void> {
  return request<void>(`/api/rooms/${id}`, { method: "DELETE" });
}

// --- Teachers ---
export function listTeachers(termId: number): Promise<Teacher[]> {
  return request<Teacher[]>(`/api/teachers?term_id=${termId}`);
}

export function createTeacher(payload: Omit<Teacher, "id">): Promise<Teacher> {
  return request<Teacher>("/api/teachers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateTeacher(
  id: number,
  payload: Omit<Teacher, "id" | "term_id">
): Promise<Teacher> {
  return request<Teacher>(`/api/teachers/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteTeacher(id: number): Promise<void> {
  return request<void>(`/api/teachers/${id}`, { method: "DELETE" });
}

export function deactivateTeacher(
  id: number,
  payload: {
    end_date: string;
    status_note: string;
    replacement_teacher_id: number | null;
    program_version_id: number | null;
  }
): Promise<{ teacher: Teacher; transferred_assignments: number }> {
  return request<{ teacher: Teacher; transferred_assignments: number }>(
    `/api/teachers/${id}/deactivate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

// --- Classes ---
export function listClasses(termId: number): Promise<ClassRoom[]> {
  return request<ClassRoom[]>(`/api/classes?term_id=${termId}`);
}

export function createClass(payload: Omit<ClassRoom, "id">): Promise<ClassRoom> {
  return request<ClassRoom>("/api/classes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteClass(id: number): Promise<void> {
  return request<void>(`/api/classes/${id}`, { method: "DELETE" });
}

// --- Subjects ---
export function listSubjects(termId: number): Promise<Subject[]> {
  return request<Subject[]>(`/api/subjects?term_id=${termId}`);
}

export function createSubject(payload: Omit<Subject, "id">): Promise<Subject> {
  return request<Subject>("/api/subjects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteSubject(id: number): Promise<void> {
  return request<void>(`/api/subjects/${id}`, { method: "DELETE" });
}

// --- Assignments ---
export function listAssignments(
  termId: number,
  programVersionId: number
): Promise<Assignment[]> {
  return request<Assignment[]>(
    `/api/assignments?term_id=${termId}&program_version_id=${programVersionId}`
  );
}

export function createAssignment(payload: {
  term_id: number;
  program_version_id: number;
  class_id: number;
  subject_id: number;
  weekly_hours: number;
  block_pattern: string;
  group_count: number;
  teachers: AssignmentTeacher[];
}): Promise<Assignment> {
  return request<Assignment>("/api/assignments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAssignment(id: number): Promise<void> {
  return request<void>(`/api/assignments/${id}`, { method: "DELETE" });
}

// --- Calendar Events ---
export function listCalendarEvents(termId: number): Promise<CalendarEvent[]> {
  return request<CalendarEvent[]>(`/api/calendar-events?term_id=${termId}`);
}

export function createCalendarEvent(
  payload: Omit<CalendarEvent, "id">
): Promise<CalendarEvent> {
  return request<CalendarEvent>("/api/calendar-events", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteCalendarEvent(id: number): Promise<void> {
  return request<void>(`/api/calendar-events/${id}`, { method: "DELETE" });
}

export function updateCalendarEvent(
  eventId: number,
  payload: Omit<CalendarEvent, "id" | "term_id">
): Promise<CalendarEvent> {
  return request<CalendarEvent>(`/api/calendar-events/${eventId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function seedTrHolidays(termId: number): Promise<CalendarEvent[]> {
  return request<CalendarEvent[]>(
    `/api/calendar-events/seed-tr-holidays?term_id=${termId}`,
    { method: "POST" }
  );
}

// --- Excel & Akıllı İçe Aktarım ---
export function getImportTemplateUrl(entity: ImportEntity): string {
  return `${API_BASE_URL}/api/import/template/${entity}`;
}

export function importExcel(
  entity: "teachers" | "classes",
  termId: number,
  file: File
): Promise<ExcelImportResult> {
  const form = new FormData();
  form.append("file", file);
  return request<ExcelImportResult>(
    `/api/import/${entity}?term_id=${termId}`,
    {
      method: "POST",
      body: form,
    }
  );
}

export function smartImportData(params: {
  entity: ImportEntity;
  termId: number;
  examId?: number | null;
  sourcePreset: ImportSourcePreset;
  duplicateMode: "skip" | "update";
  dryRun: boolean;
  includeTcNo?: boolean;
  file?: File | null;
  pastedText?: string;
}): Promise<SmartImportResult> {
  const qs = new URLSearchParams({
    entity: params.entity,
    term_id: String(params.termId),
    source_preset: params.sourcePreset,
    duplicate_mode: params.duplicateMode,
    dry_run: String(params.dryRun),
    include_tc_no: String(Boolean(params.includeTcNo)),
  });
  if (params.examId) {
    qs.set("exam_id", String(params.examId));
  }
  const form = new FormData();
  if (params.file) {
    form.append("file", params.file);
  }
  if (params.pastedText && params.pastedText.trim()) {
    form.append("pasted_text", params.pastedText);
  }
  return request<SmartImportResult>(`/api/import/smart?${qs.toString()}`, {
    method: "POST",
    body: form,
  });
}

export function importBilsaPdfs(params: {
  termName: string;
  schoolName: string;
  ogretmenSinifListesi?: File | null;
  ogretmenElProgrami?: File | null;
  sinifElProgrami?: File | null;
  ogretmenNobetListesi?: File | null;
}): Promise<BilsaImportResult> {
  const form = new FormData();
  form.append("term_name", params.termName);
  form.append("school_name", params.schoolName);
  if (params.ogretmenSinifListesi) {
    form.append("ogretmen_sinif_listesi", params.ogretmenSinifListesi);
  }
  if (params.ogretmenElProgrami) {
    form.append("ogretmen_el_programi", params.ogretmenElProgrami);
  }
  if (params.sinifElProgrami) {
    form.append("sinif_el_programi", params.sinifElProgrami);
  }
  if (params.ogretmenNobetListesi) {
    form.append("ogretmen_nobet_listesi", params.ogretmenNobetListesi);
  }
  return request<BilsaImportResult>("/api/import/bilsa-pdf", {
    method: "POST",
    body: form,
  });
}

// --- Timetable & OR-Tools Solver ---
export function getTimetable(
  termId: number,
  programVersionId: number
): Promise<TimetableSlotDetail[]> {
  return request<TimetableSlotDetail[]>(
    `/api/timetable?term_id=${termId}&program_version_id=${programVersionId}`
  );
}

export function runPreflight(
  termId: number,
  programVersionId: number
): Promise<PreflightResult> {
  return request<PreflightResult>(
    `/api/timetable/preflight?term_id=${termId}&program_version_id=${programVersionId}`,
    { method: "POST" }
  );
}

export function solveTimetable(payload: {
  term_id: number;
  program_version_id: number;
  preserve_existing?: boolean;
  time_limit_seconds?: number;
}): Promise<SolveTimetableResponse> {
  return request<SolveTimetableResponse>("/api/timetable/solve", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function checkSlotMove(payload: {
  term_id: number;
  program_version_id: number;
  slot_id: number;
  target_day: number;
  target_period: number;
}): Promise<CheckMoveResponse> {
  return request<CheckMoveResponse>("/api/timetable/check-move", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function moveTimetableSlot(payload: {
  term_id: number;
  program_version_id: number;
  slot_id: number;
  target_day: number;
  target_period: number;
  force?: boolean;
}): Promise<TimetableSlotDetail> {
  return request<TimetableSlotDetail>("/api/timetable/move", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function toggleSlotLock(slotId: number): Promise<TimetableSlotDetail> {
  return request<TimetableSlotDetail>(`/api/timetable/slots/${slotId}/toggle-lock`, {
    method: "POST",
  });
}

export function compareTimetableVersions(
  termId: number,
  versionAId: number,
  versionBId: number
): Promise<VersionCompareResponse> {
  return request<VersionCompareResponse>(
    `/api/timetable/compare?term_id=${termId}&version_a_id=${versionAId}&version_b_id=${versionBId}`
  );
}

// --- Duty Schedule ---
export function listDutyLocations(termId: number): Promise<DutyLocation[]> {
  return request<DutyLocation[]>(`/api/duty/locations?term_id=${termId}`);
}

export function createDutyLocation(
  payload: Omit<DutyLocation, "id">
): Promise<DutyLocation> {
  return request<DutyLocation>("/api/duty/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteDutyLocation(locationId: number): Promise<void> {
  return request<void>(`/api/duty/locations/${locationId}`, {
    method: "DELETE",
  });
}

export function updateDutyLocation(
  locationId: number,
  payload: {
    name: string;
    building: string;
    shift: DutyLocation["shift"];
    required_teachers: number;
    is_active?: boolean;
  }
): Promise<DutyLocation> {
  return request<DutyLocation>(`/api/duty/locations/${locationId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function updateDutyAssignment(
  assignmentId: number,
  payload: {
    teacher_id?: number;
    day?: number;
    location_id?: number;
    is_locked?: boolean;
    force?: boolean;
  }
): Promise<DutyAssignmentDetail> {
  return request<DutyAssignmentDetail>(`/api/duty/schedule/${assignmentId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function assignDutyManual(payload: {
  term_id: number;
  program_version_id: number;
  rotation_index: number;
  day: number;
  location_id: number;
  teacher_id: number;
  is_locked?: boolean;
  force?: boolean;
}): Promise<DutyAssignmentDetail> {
  return request<DutyAssignmentDetail>("/api/duty/schedule/assign", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteDutyAssignment(assignmentId: number): Promise<void> {
  return request<void>(`/api/duty/schedule/${assignmentId}`, {
    method: "DELETE",
  });
}

export function clearDutySchedule(
  termId: number,
  programVersionId: number,
  rotationIndex: number,
  keepLocked = true
): Promise<{ deleted: number }> {
  return request<{ deleted: number }>(
    `/api/duty/schedule?term_id=${termId}&program_version_id=${programVersionId}&rotation_index=${rotationIndex}&keep_locked=${keepLocked}`,
    { method: "DELETE" }
  );
}

export function getDutyCandidates(
  termId: number,
  programVersionId: number,
  rotationIndex: number,
  day: number,
  locationId: number
): Promise<DutyCandidate[]> {
  return request<DutyCandidate[]>(
    `/api/duty/candidates?term_id=${termId}&program_version_id=${programVersionId}&rotation_index=${rotationIndex}&day=${day}&location_id=${locationId}`
  );
}

export function getDutySchedule(
  termId: number,
  programVersionId: number,
  rotationIndex: number
): Promise<DutyAssignmentDetail[]> {
  return request<DutyAssignmentDetail[]>(
    `/api/duty/schedule?term_id=${termId}&program_version_id=${programVersionId}&rotation_index=${rotationIndex}`
  );
}

export function solveDutySchedule(payload: {
  term_id: number;
  program_version_id: number;
  rotation_index: number;
}): Promise<DutySolveResponse> {
  return request<DutySolveResponse>("/api/duty/solve", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function rotateDutySchedule(payload: {
  term_id: number;
  program_version_id: number;
  source_rotation_index: number;
  target_rotation_index: number;
}): Promise<DutySolveResponse> {
  return request<DutySolveResponse>("/api/duty/rotate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function toggleDutyLock(
  assignmentId: number
): Promise<DutyAssignmentDetail> {
  return request<DutyAssignmentDetail>(
    `/api/duty/schedule/${assignmentId}/toggle-lock`,
    { method: "POST" }
  );
}

// --- Leaves & Daily Substitution ---
export function listLeaves(termId: number): Promise<LeaveRecord[]> {
  return request<LeaveRecord[]>(`/api/leaves?term_id=${termId}`);
}

export function createLeave(payload: {
  term_id: number;
  teacher_id: number;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  start_period?: number | null;
  end_period?: number | null;
  notes?: string | null;
}): Promise<LeaveRecord> {
  return request<LeaveRecord>("/api/leaves", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteLeave(leaveId: number): Promise<void> {
  return request<void>(`/api/leaves/${leaveId}`, { method: "DELETE" });
}

export function getDailyStatus(
  termId: number,
  date: string,
  programVersionId?: number | null
): Promise<DailyStatusResponse> {
  const verQuery = programVersionId ? `&program_version_id=${programVersionId}` : "";
  return request<DailyStatusResponse>(
    `/api/daily-status?term_id=${termId}&date=${date}${verQuery}`
  );
}

export function assignSubstitution(payload: {
  term_id: number;
  leave_id: number;
  date: string;
  period: number;
  class_id: number;
  subject_id: number;
  original_teacher_id: number;
  substitute_teacher_id: number;
  group_label: string;
}): Promise<SubstitutionRecord> {
  return request<SubstitutionRecord>("/api/substitutions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteSubstitution(subId: number): Promise<void> {
  return request<void>(`/api/substitutions/${subId}`, { method: "DELETE" });
}

// --- Ek Ders & Sınav Komisyonları ---
export function listExamCommissions(termId: number): Promise<ExamCommission[]> {
  return request<ExamCommission[]>(`/api/ekders/commissions?term_id=${termId}`);
}

export function createExamCommission(payload: {
  term_id: number;
  teacher_id: number;
  exam_date: string;
  exam_type: ExamCommissionType;
  exam_name: string;
  role?: string;
  hours: number;
}): Promise<ExamCommission> {
  return request<ExamCommission>("/api/ekders/commissions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createBulkExamCommissions(payload: {
  term_id: number;
  teacher_ids: number[];
  exam_date: string;
  exam_type: ExamCommissionType;
  exam_name: string;
  role: string;
  hours: number;
}): Promise<ExamCommission[]> {
  return request<ExamCommission[]>("/api/ekders/commissions/bulk", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteExamCommission(commId: number): Promise<void> {
  return request<void>(`/api/ekders/commissions/${commId}`, {
    method: "DELETE",
  });
}

export function calculateMonthlyEkDers(
  termId: number,
  year: number,
  month: number
): Promise<EkDersMonthly[]> {
  return request<EkDersMonthly[]>("/api/ekders/calculate", {
    method: "POST",
    body: JSON.stringify({ term_id: termId, year, month }),
  });
}

export function getMonthlyEkDers(
  termId: number,
  year: number,
  month: number
): Promise<EkDersMonthly[]> {
  return request<EkDersMonthly[]>(
    `/api/ekders/monthly?term_id=${termId}&year=${year}&month=${month}`
  );
}

export function overrideEkDersCell(
  recordId: number,
  field: string,
  value: number
): Promise<EkDersMonthly> {
  return request<EkDersMonthly>(`/api/ekders/monthly/${recordId}/override`, {
    method: "PUT",
    body: JSON.stringify({ field, value }),
  });
}

// --- Reports & Backups ---
export interface BackupItem {
  filename: string;
  path: string;
  size_bytes: number;
  created_at: string;
}

export function getReportUrl(pathWithQuery: string): string {
  return `${API_BASE_URL}${pathWithQuery}`;
}

export function listBackups(targetDir?: string): Promise<BackupItem[]> {
  const q = targetDir ? `?target_dir=${encodeURIComponent(targetDir)}` : "";
  return request<BackupItem[]>(`/api/backups${q}`);
}

export function createBackup(
  reason = "manual",
  targetDir?: string
): Promise<BackupItem> {
  return request<BackupItem>("/api/backups", {
    method: "POST",
    body: JSON.stringify({ reason, target_dir: targetDir || null }),
  });
}

export function restoreBackup(
  filename: string,
  targetDir?: string
): Promise<{ restored_from: string; database_path: string }> {
  return request<{ restored_from: string; database_path: string }>(
    "/api/backups/restore",
    {
      method: "POST",
      body: JSON.stringify({ filename, target_dir: targetDir || null }),
    }
  );
}

// --- Kelebek Sınav ---
export function listExams(termId: number): Promise<ExamRecord[]> {
  return request<ExamRecord[]>(`/api/exams?term_id=${termId}`);
}

export function createExam(payload: {
  term_id: number;
  name: string;
  exam_date: string;
  period: number;
}): Promise<ExamRecord> {
  return request<ExamRecord>("/api/exams", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteExam(examId: number): Promise<void> {
  return request<void>(`/api/exams/${examId}`, { method: "DELETE" });
}

export function seedSampleExamStudents(examId: number): Promise<{ created: number }> {
  return request<{ created: number }>(`/api/exams/${examId}/seed-sample-students`, {
    method: "POST",
  });
}

export function importExamStudents(
  examId: number,
  file: File
): Promise<{ created: number }> {
  const form = new FormData();
  form.append("file", file);
  return request<{ created: number }>(`/api/exams/${examId}/import-students`, {
    method: "POST",
    body: form,
  });
}

export function addExamRoom(
  examId: number,
  payload: { room_name: string; rows: number; cols: number; capacity: number }
): Promise<unknown> {
  return request(`/api/exams/${examId}/rooms`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateExamPlan(
  examId: number,
  proctorsPerRoom = 1
): Promise<ExamGenerateResponse> {
  return request<ExamGenerateResponse>(`/api/exams/${examId}/generate`, {
    method: "POST",
    body: JSON.stringify({ proctors_per_room: proctorsPerRoom }),
  });
}

export function getExamDetail(examId: number): Promise<ExamDetailResponse> {
  return request<ExamDetailResponse>(`/api/exams/${examId}/detail`);
}

export function syncExamProctorsToEkDers(
  examId: number,
  hours = 5
): Promise<{ synced: number; skipped: number }> {
  return request<{ synced: number; skipped: number }>(
    `/api/exams/${examId}/sync-to-ekders?hours=${hours}`,
    { method: "POST" }
  );
}

// --- MTAL İBE ---
export function listIbeBusinesses(termId: number): Promise<IbeBusiness[]> {
  return request<IbeBusiness[]>(`/api/ibe/businesses?term_id=${termId}`);
}

export function createIbeBusiness(
  payload: Omit<IbeBusiness, "id">
): Promise<IbeBusiness> {
  return request<IbeBusiness>("/api/ibe/businesses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteIbeBusiness(id: number): Promise<void> {
  return request<void>(`/api/ibe/businesses/${id}`, { method: "DELETE" });
}

export function listIbePlacements(termId: number): Promise<IbePlacementDetail[]> {
  return request<IbePlacementDetail[]>(`/api/ibe/placements?term_id=${termId}`);
}

export function createIbePlacement(payload: {
  term_id: number;
  business_id: number;
  student_name: string;
  student_no: string;
  class_id: number | null;
  coordinator_teacher_id: number;
  supervision_day: number;
  weekly_hours: number;
}): Promise<IbePlacementDetail> {
  return request<IbePlacementDetail>("/api/ibe/placements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteIbePlacement(id: number): Promise<void> {
  return request<void>(`/api/ibe/placements/${id}`, { method: "DELETE" });
}

export function checkIbeConflicts(
  termId: number,
  programVersionId?: number | null
): Promise<IbeConflict[]> {
  const q = programVersionId ? `&program_version_id=${programVersionId}` : "";
  return request<IbeConflict[]>(`/api/ibe/conflicts?term_id=${termId}${q}`);
}

// --- Kiosk, Auth & Audit ---
export function getKioskBoard(date?: string): Promise<KioskBoardData> {
  const q = date ? `?date=${date}` : "";
  return request<KioskBoardData>(`/api/kiosk/board${q}`);
}

export function listAnnouncements(termId: number): Promise<AnnouncementRecord[]> {
  return request<AnnouncementRecord[]>(
    `/api/kiosk/announcements?term_id=${termId}`
  );
}

export function createAnnouncement(payload: {
  term_id: number;
  title: string;
  body: string;
  is_active: boolean;
}): Promise<AnnouncementRecord> {
  return request<AnnouncementRecord>("/api/kiosk/announcements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAnnouncement(id: number): Promise<void> {
  return request<void>(`/api/kiosk/announcements/${id}`, { method: "DELETE" });
}

export function loginUser(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: UserRecord }> {
  return request<{ token: string; user: UserRecord }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listUsers(): Promise<UserRecord[]> {
  return request<UserRecord[]>("/api/auth/users");
}

export function createUser(payload: {
  username: string;
  full_name: string;
  role: UserRecord["role"];
  password: string;
}): Promise<UserRecord> {
  return request<UserRecord>("/api/auth/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listAuditLogs(limit = 100): Promise<AuditLogRecord[]> {
  return request<AuditLogRecord[]>(`/api/audit-logs?limit=${limit}`);
}

// --- DYK & Açık Lise / MAÖL ---
export function listCourses(
  termId: number,
  courseType = "ALL"
): Promise<CourseGroupDetail[]> {
  return request<CourseGroupDetail[]>(
    `/api/courses?term_id=${termId}&course_type=${encodeURIComponent(courseType)}`
  );
}

export function createCourse(payload: {
  term_id: number;
  course_type: CourseType;
  name: string;
  subject_name: string;
  grade_level: number;
  teacher_id: number;
  room_id: number | null;
  student_count: number;
  start_date: string | null;
  end_date: string | null;
}): Promise<CourseGroupDetail> {
  return request<CourseGroupDetail>("/api/courses", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteCourse(courseId: number): Promise<void> {
  return request<void>(`/api/courses/${courseId}`, { method: "DELETE" });
}

export function addCourseSession(
  courseId: number,
  payload: { day: number; start_time: string; end_time: string; hours: number }
): Promise<CourseSessionItem> {
  return request<CourseSessionItem>(`/api/courses/${courseId}/sessions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteCourseSession(sessionId: number): Promise<void> {
  return request<void>(`/api/courses/sessions/${sessionId}`, {
    method: "DELETE",
  });
}

// --- Sorumluluk Sınavı Programlama API ---

export function listResponsibilitySessions(
  termId: number
): Promise<ResponsibilitySessionItem[]> {
  return request<ResponsibilitySessionItem[]>(
    `/api/responsibility/sessions?term_id=${termId}`
  );
}

export function createResponsibilitySession(
  payload: ResponsibilitySessionCreate
): Promise<ResponsibilitySessionItem> {
  return request<ResponsibilitySessionItem>("/api/responsibility/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteResponsibilitySession(sessionId: number): Promise<void> {
  return request<void>(`/api/responsibility/sessions/${sessionId}`, {
    method: "DELETE",
  });
}

export function listResponsibilityExams(
  sessionId: number
): Promise<ResponsibilityExamItem[]> {
  return request<ResponsibilityExamItem[]>(
    `/api/responsibility/sessions/${sessionId}/exams`
  );
}

export function createResponsibilityExam(
  sessionId: number,
  payload: ResponsibilityExamCreate
): Promise<ResponsibilityExamItem> {
  return request<ResponsibilityExamItem>(
    `/api/responsibility/sessions/${sessionId}/exams`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function deleteResponsibilityExam(examId: number): Promise<void> {
  return request<void>(`/api/responsibility/exams/${examId}`, {
    method: "DELETE",
  });
}

export function seedResponsibilitySample(
  sessionId: number
): Promise<ResponsibilityExamItem[]> {
  return request<ResponsibilityExamItem[]>(
    `/api/responsibility/sessions/${sessionId}/seed-sample`,
    { method: "POST" }
  );
}

export function solveResponsibilitySession(
  sessionId: number
): Promise<ResponsibilitySolveResponse> {
  return request<ResponsibilitySolveResponse>(
    `/api/responsibility/sessions/${sessionId}/solve`,
    { method: "POST" }
  );
}

export function syncResponsibilityToEkDers(
  sessionId: number,
  hoursPerExam = 5
): Promise<ResponsibilitySyncResponse> {
  return request<ResponsibilitySyncResponse>(
    `/api/responsibility/sessions/${sessionId}/sync-to-ekders`,
    {
      method: "POST",
      body: JSON.stringify({ hours_per_exam: hoursPerExam }),
    }
  );
}

export function getResponsibilityPdfUrl(sessionId: number): string {
  return getReportUrl(`/api/responsibility/sessions/${sessionId}/pdf`);
}

// --- Binalar / Bloklar ---

export function listBuildings(termId: number): Promise<Building[]> {
  return request<Building[]>(`/api/buildings?term_id=${termId}`);
}

export function createBuilding(
  payload: Omit<Building, "id">
): Promise<Building> {
  return request<Building>("/api/buildings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteBuilding(buildingId: number): Promise<void> {
  return request<void>(`/api/buildings/${buildingId}`, {
    method: "DELETE",
  });
}

// --- Akıllı Analiz, Anlık Durum & Hızlı Arama ---

export function getSmartInsights(
  termId: number,
  programVersionId?: number | null
): Promise<SmartInsightsResponse> {
  const qs = programVersionId
    ? `term_id=${termId}&program_version_id=${programVersionId}`
    : `term_id=${termId}`;
  return request<SmartInsightsResponse>(`/api/smart/insights?${qs}`);
}

export function getLiveStatus(
  termId: number,
  programVersionId: number | null | undefined,
  day: number,
  period: number
): Promise<LiveStatusResponse> {
  const params = new URLSearchParams({
    term_id: String(termId),
    day: String(day),
    period: String(period),
  });
  if (programVersionId) {
    params.set("program_version_id", String(programVersionId));
  }
  return request<LiveStatusResponse>(`/api/smart/live-status?${params.toString()}`);
}

export function globalSearch(
  termId: number,
  q: string
): Promise<GlobalSearchResponse> {
  const params = new URLSearchParams({
    term_id: String(termId),
    q,
  });
  return request<GlobalSearchResponse>(`/api/smart/search?${params.toString()}`);
}

// --- Okul Zil & Anons Sistemi ---
export function getBellOverview(
  termId: number,
  targetDate?: string
): Promise<BellOverview> {
  const params = new URLSearchParams({ term_id: String(termId) });
  if (targetDate) params.set("target_date", targetDate);
  return request<BellOverview>(`/api/bell/overview?${params.toString()}`);
}

export function updateBellSettings(
  termId: number,
  payload: Partial<BellSettings> & {
    clear_override?: boolean;
    clear_mute?: boolean;
  }
): Promise<BellSettings> {
  return request<BellSettings>(`/api/bell/settings?term_id=${termId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function createBellProfile(
  termId: number,
  payload: {
    name: string;
    profile_type: string;
    weekdays: number[];
    is_active: boolean;
    student_bell_offset_min: number;
    slots: BellSlotItem[];
  }
): Promise<BellProfile> {
  return request<BellProfile>(`/api/bell/profiles?term_id=${termId}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateBellProfile(
  profileId: number,
  payload: Partial<{
    name: string;
    profile_type: string;
    weekdays: number[];
    is_active: boolean;
    student_bell_offset_min: number;
    slots: BellSlotItem[];
  }>
): Promise<BellProfile> {
  return request<BellProfile>(`/api/bell/profiles/${profileId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteBellProfile(profileId: number): Promise<void> {
  return request<void>(`/api/bell/profiles/${profileId}`, { method: "DELETE" });
}

export function generateBellSlots(payload: {
  start_hhmm: string;
  period_count: number;
  lesson_min: number;
  break_min: number;
  lunch_after_period: number | null;
  lunch_min: number;
}): Promise<{ slots: BellSlotItem[] }> {
  return request<{ slots: BellSlotItem[] }>("/api/bell/profiles/generate-slots", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function syncBellProfileToSchool(
  profileId: number
): Promise<{ synced: boolean; target: string; count: number }> {
  return request<{ synced: boolean; target: string; count: number }>(
    `/api/bell/profiles/${profileId}/sync-school`,
    { method: "POST" }
  );
}

export function listBellSounds(): Promise<BellSoundItem[]> {
  return request<BellSoundItem[]>("/api/bell/sounds");
}

export function uploadBellSound(file: File): Promise<BellSoundItem> {
  const form = new FormData();
  form.append("file", file);
  return request<BellSoundItem>("/api/bell/sounds/upload", {
    method: "POST",
    body: form,
  });
}

export function deleteBellSound(filename: string): Promise<void> {
  return request<void>(`/api/bell/sounds/${encodeURIComponent(filename)}`, {
    method: "DELETE",
  });
}

export function getBellSoundFileUrl(filename: string): string {
  return `${API_BASE_URL}/api/bell/sounds/file/${encodeURIComponent(filename)}`;
}

export function createBellAnnouncement(
  termId: number,
  payload: {
    title: string;
    time_hhmm: string;
    weekdays: number[];
    specific_date: string | null;
    sound_key: string | null;
    tts_text: string;
    is_active: boolean;
  }
): Promise<BellAnnouncement> {
  return request<BellAnnouncement>(`/api/bell/announcements?term_id=${termId}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateBellAnnouncement(
  annId: number,
  payload: Partial<{
    title: string;
    time_hhmm: string;
    weekdays: number[];
    specific_date: string | null;
    sound_key: string | null;
    tts_text: string;
    is_active: boolean;
  }>
): Promise<BellAnnouncement> {
  return request<BellAnnouncement>(`/api/bell/announcements/${annId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deleteBellAnnouncement(annId: number): Promise<void> {
  return request<void>(`/api/bell/announcements/${annId}`, { method: "DELETE" });
}

export function triggerBell(
  termId: number,
  payload: {
    event_type: string;
    label: string;
    sound_key: string;
    profile_name: string;
    source: "auto" | "manual";
  }
): Promise<BellLog> {
  return request<BellLog>(`/api/bell/trigger?term_id=${termId}`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listBellLogs(termId: number, limit = 50): Promise<BellLog[]> {
  return request<BellLog[]>(`/api/bell/logs?term_id=${termId}&limit=${limit}`);
}

export function clearBellLogs(termId: number): Promise<void> {
  return request<void>(`/api/bell/logs?term_id=${termId}`, { method: "DELETE" });
}

export function updateBellDaySchedule(
  termId: number,
  weekday: number,
  payload: Partial<{
    label: string;
    is_enabled: boolean;
    student_bell_offset_min: number;
    slots: BellSlotItem[];
  }>
): Promise<BellDaySchedule> {
  return request<BellDaySchedule>(`/api/bell/days/${weekday}?term_id=${termId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function copyBellDaySchedule(
  termId: number,
  sourceWeekday: number,
  targetWeekdays: number[],
  copyEnabled = true
): Promise<BellDaySchedule[]> {
  return request<BellDaySchedule[]>(
    `/api/bell/days/${sourceWeekday}/copy?term_id=${termId}`,
    {
      method: "POST",
      body: JSON.stringify({
        target_weekdays: targetWeekdays,
        copy_enabled: copyEnabled,
      }),
    }
  );
}

export function shiftBellDaySchedule(
  termId: number,
  weekday: number,
  deltaMinutes: number
): Promise<BellDaySchedule> {
  return request<BellDaySchedule>(
    `/api/bell/days/${weekday}/shift?term_id=${termId}`,
    {
      method: "POST",
      body: JSON.stringify({ delta_minutes: deltaMinutes }),
    }
  );
}

export function applyBellProfileToDays(
  termId: number,
  profileId: number,
  targetWeekdays: number[],
  enableDays = true
): Promise<BellDaySchedule[]> {
  return request<BellDaySchedule[]>(
    `/api/bell/days/apply-profile?term_id=${termId}`,
    {
      method: "POST",
      body: JSON.stringify({
        profile_id: profileId,
        target_weekdays: targetWeekdays,
        enable_days: enableDays,
      }),
    }
  );
}

export function syncBellDayToSchool(
  termId: number,
  weekday: number
): Promise<{ synced: boolean; target: string; count: number }> {
  return request<{ synced: boolean; target: string; count: number }>(
    `/api/bell/days/${weekday}/sync-school?term_id=${termId}`,
    { method: "POST" }
  );
}

export function seedBellDemo(
  termId: number,
  reset = true
): Promise<{ seeded: boolean; term_id: number; days: number; announcements: number }> {
  return request<{ seeded: boolean; term_id: number; days: number; announcements: number }>(
    `/api/bell/seed-demo?term_id=${termId}&reset=${reset ? "true" : "false"}`,
    { method: "POST" }
  );
}
