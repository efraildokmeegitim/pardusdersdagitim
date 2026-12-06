import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarClock, Download, Play, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import type { AcademicTerm, Teacher } from "../../types/definitions";
import type { ResponsibilityExamItem, ResponsibilitySessionItem } from "../../types/exams";
import {
  createResponsibilityExam,
  createResponsibilitySession,
  deleteResponsibilityExam,
  deleteResponsibilitySession,
  getResponsibilityPdfUrl,
  listResponsibilityExams,
  listResponsibilitySessions,
  listTeachers,
  seedResponsibilitySample,
  solveResponsibilitySession,
  syncResponsibilityToEkDers,
} from "../../services/api";
import { formatDateTr } from "../../utils/date";

interface ResponsibilityTabProps {
  selectedTerm: AcademicTerm;
}

export function ResponsibilityTab({ selectedTerm }: ResponsibilityTabProps) {
  const readonly = selectedTerm.is_readonly;

  const [sessions, setSessions] = useState<ResponsibilitySessionItem[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [exams, setExams] = useState<ResponsibilityExamItem[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [msg, setMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  // Oturum oluşturma formu
  const [sessName, setSessName] = useState("2025-2026 Haziran Sorumluluk Sınavları");
  const [startDate, setStartDate] = useState("2026-06-15");
  const [endDate, setEndDate] = useState("2026-06-19");
  const [dailySlotsStr, setDailySlotsStr] = useState("09:00, 11:00, 13:30, 15:30");
  const [roomsStr, setRoomsStr] = useState("Derslik 1, Derslik 2, Derslik 3, Derslik 4");

  // Sınav ekleme formu
  const [courseName, setCourseName] = useState("");
  const [gradeLevel, setGradeLevel] = useState(9);
  const [examType, setExamType] = useState("Yazılı");
  const [studentsInput, setStudentsInput] = useState("");
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<number[]>([]);

  const loadSessions = useCallback(async () => {
    const list = await listResponsibilitySessions(selectedTerm.id);
    setSessions(list);
    if (list.length > 0 && (!selectedSessionId || !list.some((s) => s.id === selectedSessionId))) {
      setSelectedSessionId(list[0].id);
    } else if (list.length === 0) {
      setSelectedSessionId(null);
    }
  }, [selectedTerm.id, selectedSessionId]);

  const loadExams = useCallback(async () => {
    if (!selectedSessionId) {
      setExams([]);
      return;
    }
    const list = await listResponsibilityExams(selectedSessionId);
    setExams(list);
  }, [selectedSessionId]);

  useEffect(() => {
    void loadSessions();
    void listTeachers(selectedTerm.id).then(setTeachers);
  }, [loadSessions, selectedTerm.id]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const selectedSession = sessions.find((s) => s.id === selectedSessionId) || null;

  const handleCreateSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessName.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const created = await createResponsibilitySession({
        term_id: selectedTerm.id,
        name: sessName.trim(),
        start_date: startDate,
        end_date: endDate,
        daily_slots: dailySlotsStr
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        room_names: roomsStr
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      });
      setSelectedSessionId(created.id);
      setMsg({ text: `"${created.name}" oturumu oluşturuldu.` });
      await loadSessions();
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Oturum oluşturulamadı.", isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSession = async (id: number) => {
    setBusy(true);
    try {
      await deleteResponsibilitySession(id);
      if (selectedSessionId === id) setSelectedSessionId(null);
      await loadSessions();
    } finally {
      setBusy(false);
    }
  };

  const handleAddExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId || !courseName.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const studentList = studentsInput
        .split(/[\n,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      await createResponsibilityExam(selectedSessionId, {
        course_name: courseName.trim(),
        grade_level: gradeLevel,
        exam_type: examType,
        student_names: studentList,
        commission_teacher_ids: selectedTeacherIds,
      });
      setCourseName("");
      setStudentsInput("");
      setSelectedTeacherIds([]);
      await Promise.all([loadExams(), loadSessions()]);
      setMsg({ text: "Sorumluluk sınavı eklendi." });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Sınav eklenemedi.", isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleSeedSample = async () => {
    if (!selectedSessionId) return;
    setBusy(true);
    setMsg(null);
    try {
      await seedResponsibilitySample(selectedSessionId);
      await Promise.all([loadExams(), loadSessions()]);
      setMsg({ text: "Örnek sorumluluk sınavları oturuma eklendi." });
    } finally {
      setBusy(false);
    }
  };

  const handleSolve = async () => {
    if (!selectedSessionId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await solveResponsibilitySession(selectedSessionId);
      await Promise.all([loadExams(), loadSessions()]);
      setMsg({ text: res.message, isError: res.unplaced_count > 0 });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Çözümleme başarısız.", isError: true });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncEkDers = async () => {
    if (!selectedSessionId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await syncResponsibilityToEkDers(selectedSessionId, 5);
      setMsg({ text: res.message });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "Ek Ders aktarımı başarısız.", isError: true });
    } finally {
      setBusy(false);
    }
  };

  const toggleTeacher = (id: number) => {
    setSelectedTeacherIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`px-4 py-2.5 rounded-lg text-sm ${
            msg.isError
              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30"
              : "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Oturum Oluşturma */}
      {!readonly && (
        <form
          onSubmit={handleCreateSession}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-xs font-medium mb-1">Sorumluluk Oturumu Adı</label>
            <input
              value={sessName}
              onChange={(e) => setSessName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Başlangıç</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Bitiş</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Günlük Saatler</label>
            <input
              value={dailySlotsStr}
              onChange={(e) => setDailySlotsStr(e.target.value)}
              placeholder="09:00, 11:00, 13:30"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium mb-1">Derslikler</label>
              <input
                value={roomsStr}
                onChange={(e) => setRoomsStr(e.target.value)}
                placeholder="Derslik 1, Derslik 2"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium shrink-0 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Oluştur
            </button>
          </div>
        </form>
      )}

      {/* Oturum Seçici */}
      {sessions.length > 0 && (
        <div className="flex flex-wrap gap-2 items-center">
          {sessions.map((s) => (
            <div
              key={s.id}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${
                s.id === selectedSessionId
                  ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)] font-medium"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              }`}
              onClick={() => setSelectedSessionId(s.id)}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>
                {s.name} ({formatDateTr(s.start_date)} – {formatDateTr(s.end_date)}) ·{" "}
                {s.scheduled_count}/{s.exam_count}
              </span>
              {!readonly && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    void handleDeleteSession(s.id);
                  }}
                  className="text-[var(--text-secondary)] hover:text-rose-500"
                  title="Oturumu Sil"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {selectedSession && (
        <>
          {/* Eylem Çubuğu */}
          <div className="flex flex-wrap gap-2 items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="text-sm">
              <span className="font-semibold">{selectedSession.name}</span>
              <span className="text-xs text-[var(--text-secondary)] ml-2">
                Slotlar: {selectedSession.daily_slots.join(", ")} | Derslikler:{" "}
                {selectedSession.room_names.join(", ")}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {!readonly && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSeedSample}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-app)] disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Örnek Sınav Yükle
                  </button>
                  <button
                    type="button"
                    disabled={busy || exams.length === 0}
                    onClick={handleSolve}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    OR-Tools ile Programla
                  </button>
                  <button
                    type="button"
                    disabled={busy || selectedSession.scheduled_count === 0}
                    onClick={handleSyncEkDers}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ek Ders&apos;e Aktar (5s)
                  </button>
                </>
              )}
              <a
                href={getResponsibilityPdfUrl(selectedSession.id)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-app)]"
              >
                <Download className="w-3.5 h-3.5" />
                Takvim PDF
              </a>
            </div>
          </div>

          {/* Yeni Sınav Ekleme Formu */}
          {!readonly && (
            <form
              onSubmit={handleAddExam}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold">Sorumluluk Sınavı Ekle</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium mb-1">Ders Adı</label>
                  <input
                    value={courseName}
                    onChange={(e) => setCourseName(e.target.value)}
                    placeholder="Örn: Türk Dili ve Edebiyatı"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sınıf Düzeyi</label>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                  >
                    {[9, 10, 11, 12].map((g) => (
                      <option key={g} value={g}>
                        {g}. Sınıf
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sınav Türü</label>
                  <select
                    value={examType}
                    onChange={(e) => setExamType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                  >
                    <option value="Yazılı">Yazılı</option>
                    <option value="Uygulamalı">Uygulamalı</option>
                    <option value="Yazılı+Uygulamalı">Yazılı + Uygulamalı</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Sınava Girecek Öğrenciler (virgül veya satır ile ayırın)
                  </label>
                  <textarea
                    rows={2}
                    value={studentsInput}
                    onChange={(e) => setStudentsInput(e.target.value)}
                    placeholder="Ahmet Yılmaz (9A-101), Ayşe Kaya (9B-114)"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Komisyon Öğretmenleri ({selectedTeacherIds.length} seçili)
                  </label>
                  <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                    {teachers.length === 0 ? (
                      <span className="text-xs text-[var(--text-secondary)]">
                        Döneme ait öğretmen bulunamadı.
                      </span>
                    ) : (
                      teachers.map((t) => {
                        const active = selectedTeacherIds.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => toggleTeacher(t.id)}
                            className={`px-2 py-1 rounded text-xs border transition ${
                              active
                                ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {t.full_name}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  Sınavı Ekle
                </button>
              </div>
            </form>
          )}

          {/* Sınav Takvimi Tablosu */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] bg-[var(--bg-app)]/50">
                <tr>
                  <th className="text-left px-4 py-2.5">Tarih / Saat</th>
                  <th className="text-left px-4 py-2.5">Derslik</th>
                  <th className="text-left px-4 py-2.5">Sınıf & Ders</th>
                  <th className="text-left px-4 py-2.5">Komisyon Öğretmenleri</th>
                  <th className="text-left px-4 py-2.5">Öğrenciler</th>
                  {!readonly && <th className="text-right px-4 py-2.5">İşlem</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {exams.length === 0 ? (
                  <tr>
                    <td
                      colSpan={readonly ? 5 : 6}
                      className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]"
                    >
                      Bu oturumda henüz sorumluluk sınavı yok. Yukarıdan ekleyin veya &quot;Örnek Sınav Yükle&quot;ye tıklayın.
                    </td>
                  </tr>
                ) : (
                  exams.map((ex) => (
                    <tr key={ex.id} className="hover:bg-[var(--bg-app)]/40">
                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                        {ex.scheduled_date ? (
                          <div>
                            <div className="font-medium">{formatDateTr(ex.scheduled_date)}</div>
                            <div className="text-xs text-[var(--text-secondary)]">
                              {ex.scheduled_time}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-amber-600 dark:text-amber-400">
                            Planlanmadı
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {ex.room_name ? (
                          <span className="px-2 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)] text-xs font-medium">
                            {ex.room_name}
                          </span>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">
                          {ex.grade_level}. Sınıf — {ex.course_name}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)]">{ex.exam_type}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {ex.commission_teacher_names.length > 0
                          ? ex.commission_teacher_names.join(", ")
                          : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        <span className="font-medium mr-1.5">
                          ({ex.student_names.length} öğrenci)
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {ex.student_names.join(", ")}
                        </span>
                      </td>
                      {!readonly && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteResponsibilityExam(ex.id);
                              await Promise.all([loadExams(), loadSessions()]);
                            }}
                            className="text-[var(--text-secondary)] hover:text-rose-500 p-1"
                            title="Sınavı Sil"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
