import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Play, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import type { AcademicTerm } from "../types/definitions";
import type { ExamDetailResponse, ExamRecord } from "../types/exams";
import {
  addExamRoom,
  createExam,
  deleteExam,
  generateExamPlan,
  getExamDetail,
  getReportUrl,
  importExamStudents,
  listExams,
  seedSampleExamStudents,
  syncExamProctorsToEkDers,
} from "../services/api";
import { formatDateTr } from "../utils/date";
import { ResponsibilityTab } from "../components/exams/ResponsibilityTab";

interface ExamsProps {
  selectedTerm: AcademicTerm | null;
}

const GRADE_BADGE: Record<number, string> = {
  9: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  10: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  11: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  12: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
};

export function Exams({ selectedTerm }: ExamsProps) {
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [activeTab, setActiveTab] = useState<"kelebek" | "responsibility">("kelebek");
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ExamDetailResponse | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [examDate, setExamDate] = useState("2026-11-25");
  const [period, setPeriod] = useState(2);

  const [roomName, setRoomName] = useState("Salon 1");
  const [rows, setRows] = useState(5);
  const [cols, setCols] = useState(4);

  const loadExams = useCallback(async () => {
    if (!selectedTerm) return;
    const list = await listExams(selectedTerm.id);
    setExams(list);
    if (list.length > 0 && !selectedExamId) {
      setSelectedExamId(list[0].id);
    }
  }, [selectedTerm, selectedExamId]);

  const loadDetail = useCallback(async () => {
    if (!selectedExamId) {
      setDetail(null);
      return;
    }
    const d = await getExamDetail(selectedExamId);
    setDetail(d);
  }, [selectedExamId]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleCreateExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !name.trim()) return;
    const created = await createExam({
      term_id: selectedTerm.id,
      name: name.trim(),
      exam_date: examDate,
      period,
    });
    setName("");
    setSelectedExamId(created.id);
    await loadExams();
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedExamId || !roomName.trim()) return;
    await addExamRoom(selectedExamId, {
      room_name: roomName.trim(),
      rows,
      cols,
      capacity: rows * cols,
    });
    await loadDetail();
  };

  const handleImportStudents = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedExamId) return;
    const res = await importExamStudents(selectedExamId, file);
    setMsg(`${res.created} öğrenci Excel'den yüklendi.`);
    e.target.value = "";
    await loadDetail();
  };

  const handleGenerate = async () => {
    if (!selectedExamId) return;
    const res = await generateExamPlan(selectedExamId, 1);
    setMsg(
      `Kelebek planı oluşturuldu: ${res.placed_count} öğrenci yerleşti, yan yana aynı seviye çakışması: ${res.same_grade_adjacent_count}, atanan gözetmen: ${res.proctors_assigned}.`
    );
    await loadDetail();
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        Kelebek sınav sistemi için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            {activeTab === "kelebek"
              ? "Kelebek Sınav Sistemi ve Gözetmen Dağıtımı"
              : "Sorumluluk Sınavı Programlama Modülü"}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {activeTab === "kelebek"
              ? "Farklı sınıf seviyelerini karıştırarak oturma planı üretir ve sınav saatinde boşta olan öğretmenleri gözetmen olarak atar."
              : "Öğrenci, komisyon öğretmeni ve derslik çakışması olmadan OR-Tools ile sorumluluk sınavı takvimi oluşturur."}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab("kelebek")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              activeTab === "kelebek"
                ? "bg-[var(--accent)] text-white"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Kelebek Ortak Sınav
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("responsibility")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              activeTab === "responsibility"
                ? "bg-[var(--accent)] text-white"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Sorumluluk Sınavları
          </button>
        </div>
      </div>

      {activeTab === "responsibility" ? (
        <ResponsibilityTab selectedTerm={selectedTerm} />
      ) : (
        <>

      {msg && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {msg}
        </div>
      )}

      {/* Sınav Oluşturma */}
      {!readonly && (
        <form
          onSubmit={handleCreateExam}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
        >
          <input
            type="text"
            required
            placeholder="Sınav Adı (Örn: 1. Dönem Ortak Matematik)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
          />
          <input
            type="date"
            required
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
          />
          <input
            type="number"
            min={1}
            max={14}
            value={period}
            onChange={(e) => setPeriod(Number(e.target.value))}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
            title="Sınav Saati"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Sınav Oluştur
          </button>
        </form>
      )}

      {/* Sınav Seçici ve Araçlar */}
      {exams.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3">
          <select
            value={selectedExamId ?? ""}
            onChange={(e) => setSelectedExamId(Number(e.target.value))}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm font-medium"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({formatDateTr(ex.exam_date)} • {ex.period}. Ders)
              </option>
            ))}
          </select>

          {detail && (
            <>
              <span className="text-xs text-[var(--text-secondary)] px-2">
                Öğrenci: <strong>{detail.student_count}</strong> • Salon:{" "}
                <strong>{detail.rooms.length}</strong>
              </span>

              {!readonly && selectedExamId && (
                <>
                  <a
                    href={getReportUrl("/api/exams/student-template")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Şablon
                  </a>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Excel Yükle
                    <input
                      type="file"
                      accept=".xlsx"
                      className="hidden"
                      onChange={handleImportStudents}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await seedSampleExamStudents(selectedExamId);
                      setMsg(`${r.created} karma örnek öğrenci eklendi.`);
                      await loadDetail();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    40 Örnek Öğrenci
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Kelebek & Gözetmen Dağıt
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await syncExamProctorsToEkDers(
                        selectedExamId,
                        5
                      );
                      setMsg(
                        `Ek derse aktarıldı: ${res.synced} gözetmen eklendi, ${res.skipped} zaten mevcuttu.`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                  >
                    Gözetmenleri Ek Derse Aktar (5s)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteExam(selectedExamId);
                      setSelectedExamId(null);
                      await loadExams();
                    }}
                    className="p-1.5 text-[var(--status-err)] cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}

              {selectedExamId && (
                <a
                  href={getReportUrl(`/api/exams/${selectedExamId}/pdf`)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  Yoklama & Kapı PDF
                </a>
              )}
            </>
          )}
        </div>
      )}

      {/* Salon Ekleme & Oturma Krokisi */}
      {detail && (
        <div className="space-y-5">
          {!readonly && (
            <form
              onSubmit={handleAddRoom}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
            >
              <span className="font-semibold">Salon Ekle:</span>
              <input
                type="text"
                required
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)]"
                placeholder="Salon Adı"
              />
              <label className="flex items-center gap-1">
                Sıra (Satır):
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={rows}
                  onChange={(e) => setRows(Number(e.target.value))}
                  className="w-14 px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1">
                Sütun:
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={cols}
                  onChange={(e) => setCols(Number(e.target.value))}
                  className="w-14 px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
              </label>
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-[var(--accent)] text-white cursor-pointer"
              >
                Salon Ekle
              </button>
            </form>
          )}

          {detail.rooms.map((room) => (
            <section
              key={room.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-display font-semibold">
                  {room.room_name} ({room.seats.length}/{room.capacity} öğrenci)
                </h2>
                <div className="text-xs text-[var(--text-secondary)]">
                  Gözetmen:{" "}
                  <strong>
                    {room.proctors
                      .map((p) => `${p.teacher_name} (${p.role})`)
                      .join(", ") || "Atanmadı"}
                  </strong>
                </div>
              </div>

              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${room.cols}, minmax(120px, 1fr))`,
                }}
              >
                {room.seats.map((seat) => (
                  <div
                    key={seat.seat_no}
                    className={`rounded-lg border p-2 text-[11px] leading-tight ${
                      GRADE_BADGE[seat.grade_level] ??
                      "border-[var(--border-subtle)] bg-[var(--bg-app)]"
                    }`}
                  >
                    <div className="flex justify-between font-bold">
                      <span>#{seat.seat_no}</span>
                      <span>{seat.class_name}</span>
                    </div>
                    <div className="truncate mt-0.5">{seat.full_name}</div>
                    <div className="text-[10px] opacity-80">
                      No: {seat.student_no}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
