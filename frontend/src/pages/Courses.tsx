import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Download, Plus, Trash2 } from "lucide-react";
import type { AcademicTerm, Room, Teacher } from "../types/definitions";
import type { CourseGroupDetail, CourseType } from "../types/courses";
import {
  addCourseSession,
  createCourse,
  deleteCourse,
  deleteCourseSession,
  getReportUrl,
  listCourses,
  listRooms,
  listTeachers,
} from "../services/api";

interface CoursesProps {
  selectedTerm: AcademicTerm | null;
}

const ALL_DAYS = [
  { index: 0, label: "Pazartesi" },
  { index: 1, label: "Salı" },
  { index: 2, label: "Çarşamba" },
  { index: 3, label: "Perşembe" },
  { index: 4, label: "Cuma" },
  { index: 5, label: "Cumartesi" },
  { index: 6, label: "Pazar" },
];

export function Courses({ selectedTerm }: CoursesProps) {
  const [filterType, setFilterType] = useState<"ALL" | CourseType>("ALL");
  const [courses, setCourses] = useState<CourseGroupDetail[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const [courseType, setCourseType] = useState<CourseType>("DYK");
  const [name, setName] = useState("");
  const [subjectName, setSubjectName] = useState("");
  const [gradeLevel, setGradeLevel] = useState(12);
  const [teacherId, setTeacherId] = useState<number | "">("");
  const [roomId, setRoomId] = useState<number | "">("");
  const [studentCount, setStudentCount] = useState(18);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Oturum ekleme state'i (kurs id -> form)
  const [sessDay, setSessDay] = useState<Record<number, number>>({});
  const [sessStart, setSessStart] = useState<Record<number, string>>({});
  const [sessEnd, setSessEnd] = useState<Record<number, string>>({});
  const [sessHours, setSessHours] = useState<Record<number, number>>({});

  const loadData = useCallback(async () => {
    if (!selectedTerm) return;
    const [cList, tList, rList] = await Promise.all([
      listCourses(selectedTerm.id, filterType),
      listTeachers(selectedTerm.id),
      listRooms(selectedTerm.id),
    ]);
    setCourses(cList);
    setTeachers(tList.filter((t) => t.is_active));
    setRooms(rList);
  }, [selectedTerm, filterType]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateCourse = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !name.trim() || !subjectName.trim() || !teacherId)
      return;
    setErr(null);
    try {
      await createCourse({
        term_id: selectedTerm.id,
        course_type: courseType,
        name: name.trim(),
        subject_name: subjectName.trim(),
        grade_level: gradeLevel,
        teacher_id: Number(teacherId),
        room_id: roomId ? Number(roomId) : null,
        student_count: studentCount,
        start_date: startDate || null,
        end_date: endDate || null,
      });
      setName("");
      setSubjectName("");
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Kurs eklenemedi");
    }
  };

  const handleAddSession = async (e: FormEvent, courseId: number) => {
    e.preventDefault();
    setErr(null);
    try {
      await addCourseSession(courseId, {
        day: sessDay[courseId] ?? 5,
        start_time: sessStart[courseId] ?? "09:00",
        end_time: sessEnd[courseId] ?? "12:00",
        hours: sessHours[courseId] ?? 4,
      });
      await loadData();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Oturum eklenemedi");
    }
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        DYK ve Açık Lise (MAÖL) kursları için önce bir eğitim-öğretim dönemi
        seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            DYK, Açık Lise (MAÖL) ve Egzersiz Kursları
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Hafta içi ve hafta sonu DYK, Açık Lise ve bireysel Egzersiz (Satranç,
            Spor, Kodlama — haftalık max 6s) oturumlarını yönetin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterType}
            onChange={(e) =>
              setFilterType(e.target.value as "ALL" | CourseType)
            }
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
          >
            <option value="ALL">Tümü (DYK + Açık Lise + Egzersiz)</option>
            <option value="DYK">Yalnızca DYK</option>
            <option value="Açık Lise / MAÖL">Yalnızca Açık Lise / MAÖL</option>
            <option value="Egzersiz">Yalnızca Egzersiz</option>
          </select>

          <a
            href={getReportUrl(
              `/api/courses/pdf?term_id=${selectedTerm.id}&course_type=${encodeURIComponent(filterType)}`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            Kurs Programı PDF
          </a>
        </div>
      </div>

      {err && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-err-bg)] text-[var(--status-err)] text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* Yeni Kurs Grubu Formu */}
      {!readonly && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-base font-display font-semibold">
            Yeni DYK / Açık Lise (MAÖL) Kurs Grubu
          </h2>
          <form
            onSubmit={handleCreateCourse}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end"
          >
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Kurs Türü
              </label>
              <select
                value={courseType}
                onChange={(e) => setCourseType(e.target.value as CourseType)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="DYK">DYK (Destekleme ve Yetiştirme)</option>
                <option value="Açık Lise / MAÖL">Açık Lise / MAÖL</option>
                <option value="Egzersiz">Egzersiz (Satranç, Spor, Kodlama vb.)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Kurs / Grup Adı
              </label>
              <input
                type="text"
                required
                placeholder="Örn: 12. Sınıf TYT Matematik"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Ders Adı
              </label>
              <input
                type="text"
                required
                placeholder="Matematik"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Öğretmen
              </label>
              <select
                required
                value={teacherId}
                onChange={(e) => setTeacherId(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Seçiniz...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.branch})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Derslik / Atölye
              </label>
              <select
                value={roomId}
                onChange={(e) =>
                  setRoomId(e.target.value ? Number(e.target.value) : "")
                }
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Opsiyonel</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <div className="w-1/2">
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Seviye
                </label>
                <input
                  type="number"
                  min={5}
                  max={12}
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                />
              </div>
              <div className="w-1/2">
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Öğrenci
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={studentCount}
                  onChange={(e) => setStudentCount(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Başlangıç (Opsiyonel)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Bitiş (Opsiyonel)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div className="lg:col-span-2 flex justify-end">
              <button
                type="submit"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Kurs Grubunu Oluştur
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Kurs Listesi ve Haftalık Oturumlar */}
      <div className="space-y-4">
        {courses.map((cg) => (
          <section
            key={cg.id}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className={`px-2 py-0.5 rounded text-xs font-semibold ${
                    cg.course_type === "DYK"
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : cg.course_type === "Egzersiz"
                        ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                        : "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                  }`}
                >
                  {cg.course_type}
                </span>
                <h3 className="text-sm font-display font-semibold">
                  {cg.name} ({cg.subject_name})
                </h3>
                <span className="text-xs text-[var(--text-secondary)]">
                  • {cg.teacher_name}
                  {cg.room_name ? ` • ${cg.room_name}` : ""} •{" "}
                  {cg.student_count} öğrenci
                </span>
              </div>

              {!readonly && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCourse(cg.id);
                    await loadData();
                  }}
                  className="p-1 text-[var(--status-err)] cursor-pointer"
                  title="Kursu Sil"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {cg.sessions.map((s) => (
                <span
                  key={s.id}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                >
                  <strong>{ALL_DAYS[s.day]?.label}</strong> {s.start_time}–
                  {s.end_time} ({s.hours}s)
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCourseSession(s.id);
                        await loadData();
                      }}
                      className="text-[var(--status-err)] cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>

            {!readonly && (
              <form
                onSubmit={(e) => void handleAddSession(e, cg.id)}
                className="flex flex-wrap items-center gap-2 pt-1 text-xs"
              >
                <select
                  value={sessDay[cg.id] ?? 5}
                  onChange={(e) =>
                    setSessDay((p) => ({
                      ...p,
                      [cg.id]: Number(e.target.value),
                    }))
                  }
                  className="px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]"
                >
                  {ALL_DAYS.map((d) => (
                    <option key={d.index} value={d.index}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  value={sessStart[cg.id] ?? "09:00"}
                  onChange={(e) =>
                    setSessStart((p) => ({ ...p, [cg.id]: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
                <span>–</span>
                <input
                  type="time"
                  value={sessEnd[cg.id] ?? "12:00"}
                  onChange={(e) =>
                    setSessEnd((p) => ({ ...p, [cg.id]: e.target.value }))
                  }
                  className="px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={sessHours[cg.id] ?? 4}
                  onChange={(e) =>
                    setSessHours((p) => ({
                      ...p,
                      [cg.id]: Number(e.target.value),
                    }))
                  }
                  className="w-16 px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                  title="Ders Saati"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[var(--accent)] text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Oturum Ekle
                </button>
              </form>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
