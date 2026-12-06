import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Plus, Trash2, UserCheck } from "lucide-react";
import type { AcademicTerm, Teacher } from "../types/definitions";
import type {
  DailyStatusResponse,
  LeaveRecord,
  LeaveType,
  VacantLessonItem,
} from "../types/leaves";
import {
  assignSubstitution,
  createLeave,
  deleteLeave,
  deleteSubstitution,
  getDailyStatus,
  listLeaves,
  listTeachers,
} from "../services/api";
import { formatDateTr } from "../utils/date";

interface LeavesProps {
  selectedTerm: AcademicTerm | null;
}

const LEAVE_TYPES: LeaveType[] = [
  "Rapor",
  "Sevk",
  "Mazeret İzni",
  "Görevli İzinli",
  "Sendika / İdari",
];

export function Leaves({ selectedTerm }: LeavesProps) {
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [dailyStatus, setDailyStatus] = useState<DailyStatusResponse | null>(
    null
  );
  const [selectedCandidateMap, setSelectedCandidateMap] = useState<
    Record<string, number>
  >({});

  // Yeni izin formu
  const [teacherId, setTeacherId] = useState<number | "">("");
  const [leaveType, setLeaveType] = useState<LeaveType>("Rapor");
  const [startDate, setStartDate] = useState(selectedDate);
  const [endDate, setEndDate] = useState(selectedDate);
  const [isHourly, setIsHourly] = useState(false);
  const [startPeriod, setStartPeriod] = useState(1);
  const [endPeriod, setEndPeriod] = useState(2);
  const [notes, setNotes] = useState("");

  const loadData = useCallback(async () => {
    if (!selectedTerm) return;
    const [tList, lList, status] = await Promise.all([
      listTeachers(selectedTerm.id),
      listLeaves(selectedTerm.id),
      getDailyStatus(selectedTerm.id, selectedDate),
    ]);
    setTeachers(tList.filter((t) => t.is_active));
    setLeaves(lList);
    setDailyStatus(status);
  }, [selectedTerm, selectedDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !teacherId) return;
    await createLeave({
      term_id: selectedTerm.id,
      teacher_id: Number(teacherId),
      leave_type: leaveType,
      start_date: startDate,
      end_date: endDate,
      start_period: isHourly ? startPeriod : null,
      end_period: isHourly ? endPeriod : null,
      notes: notes.trim() || null,
    });
    setNotes("");
    await loadData();
  };

  const handleAssignSub = async (item: VacantLessonItem) => {
    if (!selectedTerm) return;
    const key = `${item.period}-${item.class_id}-${item.original_teacher_id}-${item.group_label}`;
    const chosenId =
      selectedCandidateMap[key] || item.candidates[0]?.teacher_id;
    if (!chosenId) return;

    await assignSubstitution({
      term_id: selectedTerm.id,
      leave_id: item.leave_id,
      date: selectedDate,
      period: item.period,
      class_id: item.class_id,
      subject_id: item.subject_id,
      original_teacher_id: item.original_teacher_id,
      substitute_teacher_id: chosenId,
      group_label: item.group_label,
    });
    await loadData();
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        İzin ve ikame yönetimi için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            İzin, Saatlik Sevk ve Boş Ders İkame Yönetimi
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} — Tarih bazlı yürürlükteki program sürümüne göre
            boş dersler ve ikame önerileri otomatik hesaplanır.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
          />
          <button
            type="button"
            onClick={() =>
              setSelectedDate(new Date().toISOString().slice(0, 10))
            }
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            Bugün
          </button>
        </div>
      </div>

      {/* Yeni İzin / Saatlik Sevk Formu */}
      {!readonly && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <h2 className="text-base font-display font-semibold">
            Yeni İzin / Rapor / Saatlik Sevk Kaydı
          </h2>
          <form
            onSubmit={handleCreateLeave}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Öğretmen
              </label>
              <select
                required
                value={teacherId}
                onChange={(e) => setTeacherId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Öğretmen Seçin...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.branch})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                İzin Türü
              </label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                {LEAVE_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {lt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Başlangıç
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Bitiş
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHourly}
                  onChange={(e) => setIsHourly(e.target.checked)}
                />
                Saatlik / Yarım Gün
              </label>
            </div>

            {isHourly && (
              <div className="lg:col-span-2 flex items-center gap-2 text-xs">
                <span>Saat Aralığı:</span>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={startPeriod}
                  onChange={(e) => setStartPeriod(Number(e.target.value))}
                  className="w-16 px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
                <span>–</span>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={endPeriod}
                  onChange={(e) => setEndPeriod(Number(e.target.value))}
                  className="w-16 px-2 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                />
              </div>
            )}

            <div className={isHourly ? "lg:col-span-3" : "lg:col-span-5"}>
              <input
                type="text"
                placeholder="Açıklama (Opsiyonel)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Kaydet
            </button>
          </form>
        </section>
      )}

      {/* Günlük Durum & İkame Paneli */}
      {dailyStatus && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-display font-semibold">
              {formatDateTr(dailyStatus.date)} Günlük Durum & Boş Ders İkamesi
            </h2>
            {dailyStatus.program_version_name && (
              <span className="text-xs px-2.5 py-1 rounded bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                Aktif Sürüm: {dailyStatus.program_version_name}
              </span>
            )}
          </div>

          {dailyStatus.affected_duties.length > 0 && (
            <div className="rounded-lg bg-[var(--status-warn-bg)] text-[var(--status-warn)] p-3 text-xs space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Nöbeti Boş Kalan Öğretmenler
              </div>
              {dailyStatus.affected_duties.map((ad, idx) => (
                <div key={idx}>
                  • <strong>{ad.teacher_name}</strong> ({ad.location_name}) —{" "}
                  Önerilen Yedekler:{" "}
                  {ad.suggested_replacements.join(", ") || "Uygun yedek yok"}
                </div>
              ))}
            </div>
          )}

          {dailyStatus.affected_coordinators.length > 0 && (
            <div className="rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] p-3 text-xs">
              İşletme Koordinatörlüğü Etkilenenler:{" "}
              {dailyStatus.affected_coordinators.join(", ")}
            </div>
          )}

          {dailyStatus.vacant_lessons.length === 0 ? (
            <div className="text-sm text-[var(--text-secondary)] py-3">
              Seçili tarihte boş geçecek ders saati bulunmuyor.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                    <th className="py-2 pr-3">Saat</th>
                    <th className="py-2 pr-3">Sınıf</th>
                    <th className="py-2 pr-3">Ders / Grup</th>
                    <th className="py-2 pr-3">İzinli Öğretmen</th>
                    <th className="py-2 pr-3">İkame Öğretmen</th>
                    <th className="py-2 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyStatus.vacant_lessons.map((item, idx) => {
                    const key = `${item.period}-${item.class_id}-${item.original_teacher_id}-${item.group_label}`;
                    return (
                      <tr
                        key={idx}
                        className="border-b border-[var(--border-subtle)] last:border-0"
                      >
                        <td className="py-2.5 pr-3 font-semibold tabular-nums">
                          {item.period}. Ders
                        </td>
                        <td className="py-2.5 pr-3 font-medium">
                          {item.class_name}
                        </td>
                        <td className="py-2.5 pr-3 text-xs">
                          {item.subject_name} ({item.group_label})
                        </td>
                        <td className="py-2.5 pr-3 text-xs">
                          {item.original_teacher_name}
                        </td>
                        <td className="py-2.5 pr-3">
                          {item.assigned_substitution ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-xs font-medium">
                              <UserCheck className="w-3.5 h-3.5" />
                              {
                                item.assigned_substitution
                                  .substitute_teacher_name
                              }
                            </span>
                          ) : (
                            <select
                              value={
                                selectedCandidateMap[key] ??
                                item.candidates[0]?.teacher_id ??
                                ""
                              }
                              onChange={(e) =>
                                setSelectedCandidateMap((prev) => ({
                                  ...prev,
                                  [key]: Number(e.target.value),
                                }))
                              }
                              className="px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs max-w-[240px]"
                            >
                              {item.candidates.length === 0 ? (
                                <option value="">Boşta öğretmen yok</option>
                              ) : (
                                item.candidates.map((c) => (
                                  <option key={c.teacher_id} value={c.teacher_id}>
                                    {c.teacher_name} — {c.reason}
                                  </option>
                                ))
                              )}
                            </select>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          {!readonly &&
                            (item.assigned_substitution ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteSubstitution(
                                    item.assigned_substitution!.id
                                  );
                                  await loadData();
                                }}
                                className="text-xs text-[var(--status-err)] hover:underline cursor-pointer"
                              >
                                İptal Et
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={item.candidates.length === 0}
                                onClick={() => void handleAssignSub(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs cursor-pointer disabled:opacity-40"
                              >
                                <Check className="w-3.5 h-3.5" />
                                İkame Ata
                              </button>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Dönem İzin Listesi */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <h2 className="text-base font-display font-semibold">
          Dönem İzin ve Sevk Kayıtları
        </h2>
        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Öğretmen</th>
              <th className="py-2 pr-3">Tür</th>
              <th className="py-2 pr-3">Tarih</th>
              <th className="py-2 pr-3">Kapsam</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {leaves.map((lv) => (
              <tr
                key={lv.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">{lv.teacher_name}</td>
                <td className="py-2 pr-3 text-xs">{lv.leave_type}</td>
                <td className="py-2 pr-3 text-xs tabular-nums">
                  {formatDateTr(lv.start_date)} – {formatDateTr(lv.end_date)}
                </td>
                <td className="py-2 pr-3 text-xs">
                  {lv.start_period && lv.end_period
                    ? `${lv.start_period}–${lv.end_period}. Saatler`
                    : "Tam Gün"}
                </td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteLeave(lv.id);
                        await loadData();
                      }}
                      className="p-1 text-[var(--status-err)] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
