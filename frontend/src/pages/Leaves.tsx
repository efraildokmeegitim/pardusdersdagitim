import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Plus,
  Search,
  Trash2,
  UserCheck,
} from "lucide-react";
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

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return new Date().toISOString().slice(0, 10);
  }
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return d.toISOString().slice(0, 10);
}

function getLeaveTypeBadge(lt: LeaveType): string {
  if (lt === "Rapor") return "bg-[var(--status-err-bg)] text-[var(--status-err)]";
  if (lt === "Sevk" || lt === "Mazeret İzni")
    return "bg-[var(--status-warn-bg)] text-[var(--status-warn)]";
  if (lt === "Görevli İzinli")
    return "bg-[var(--accent-soft)] text-[var(--accent)]";
  return "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]";
}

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

  // Açılır/kapanır form & arama
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveSearch, setLeaveSearch] = useState("");

  // Yeni izin formu
  const [teacherId, setTeacherId] = useState<number | "">("");
  const [leaveType, setLeaveType] = useState<LeaveType>("Rapor");
  const [startDate, setStartDate] = useState(selectedDate);
  const [endDate, setEndDate] = useState(selectedDate);
  const [isHourly, setIsHourly] = useState(false);
  const [startPeriod, setStartPeriod] = useState(1);
  const [endPeriod, setEndPeriod] = useState(2);
  const [notes, setNotes] = useState("");

  const changeSelectedDate = (nextDate: string) => {
    setSelectedDate(nextDate);
    setStartDate(nextDate);
    setEndDate(nextDate);
  };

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
    setShowLeaveForm(false);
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

  const dailySummary = useMemo(() => {
    const activeLeavesCount = leaves.filter(
      (lv) => lv.start_date <= selectedDate && lv.end_date >= selectedDate
    ).length;
    const vacantList = dailyStatus?.vacant_lessons ?? [];
    const totalVacant = vacantList.length;
    const filledCount = vacantList.filter(
      (v) => v.assigned_substitution !== null
    ).length;
    const pendingCount = totalVacant - filledCount;
    return { activeLeavesCount, totalVacant, filledCount, pendingCount };
  }, [leaves, selectedDate, dailyStatus]);

  const filteredLeaves = useMemo(() => {
    const q = leaveSearch.trim().toLocaleLowerCase("tr");
    if (!q) return leaves;
    return leaves.filter(
      (lv) =>
        lv.teacher_name.toLocaleLowerCase("tr").includes(q) ||
        lv.leave_type.toLocaleLowerCase("tr").includes(q)
    );
  }, [leaves, leaveSearch]);

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        İzin ve ikame yönetimi için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Üst Başlık + Hızlı Tarih Geçişi */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            İzin, Saatlik Sevk ve Boş Ders İkame Yönetimi
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} — Tarih bazlı yürürlükteki program sürümüne göre
            boş dersler ve ikame önerileri otomatik hesaplanır.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 shadow-[var(--shadow-xs)]">
            <button
              type="button"
              onClick={() => changeSelectedDate(shiftIsoDate(selectedDate, -1))}
              aria-label="Önceki gün"
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => changeSelectedDate(e.target.value)}
              className="px-2.5 py-1 bg-transparent text-xs font-medium tabular-nums focus:outline-none"
            />
            <button
              type="button"
              onClick={() => changeSelectedDate(shiftIsoDate(selectedDate, 1))}
              aria-label="Sonraki gün"
              className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              changeSelectedDate(new Date().toISOString().slice(0, 10))
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Bugün
          </button>

          {!readonly && (
            <button
              type="button"
              onClick={() => setShowLeaveForm((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                showLeaveForm
                  ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yeni İzin / Rapor</span>
              {showLeaveForm ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Günlük Özet Kartları */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
          <div className="text-xs text-[var(--text-secondary)]">
            Seçili Günde İzinli
          </div>
          <div className="mt-1 text-2xl font-display font-bold tabular-nums">
            {dailySummary.activeLeavesCount}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
          <div className="text-xs text-[var(--text-secondary)]">
            Toplam Boş Ders
          </div>
          <div className="mt-1 text-2xl font-display font-bold tabular-nums">
            {dailySummary.totalVacant}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
          <div className="text-xs text-[var(--text-secondary)]">
            İkame Atanan
          </div>
          <div className="mt-1 text-2xl font-display font-bold tabular-nums text-[var(--status-ok)]">
            {dailySummary.filledCount}
          </div>
        </div>
        <div
          className={`rounded-xl border p-4 shadow-[var(--shadow-xs)] ${
            dailySummary.pendingCount > 0
              ? "border-amber-500/30 bg-[var(--status-warn-bg)]/50"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          }`}
        >
          <div className="text-xs text-[var(--text-secondary)]">
            Bekleyen Ders
          </div>
          <div
            className={`mt-1 text-2xl font-display font-bold tabular-nums ${
              dailySummary.pendingCount > 0
                ? "text-[var(--status-warn)]"
                : "text-[var(--status-ok)]"
            }`}
          >
            {dailySummary.pendingCount}
          </div>
        </div>
      </section>

      {/* Açılır/Kapanır Yeni İzin / Saatlik Sevk Formu */}
      {!readonly && showLeaveForm && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-[var(--shadow-xs)] poys-fade-in">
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
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
          <div className="p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-display font-semibold">
              {formatDateTr(dailyStatus.date)} Günlük Durum & Boş Ders İkamesi
            </h2>
            {dailyStatus.program_version_name && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-medium">
                Aktif Sürüm: {dailyStatus.program_version_name}
              </span>
            )}
          </div>

          <div className="p-5 space-y-4">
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
              <div className="text-sm text-[var(--text-secondary)] py-3 text-center">
                Seçili tarihte boş geçecek ders saati bulunmuyor.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[50vh] overflow-y-auto rounded-lg border border-[var(--border-subtle)]">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                    <tr className="text-xs text-[var(--text-secondary)]">
                      <th className="py-2.5 pl-4 pr-3 font-semibold">Saat</th>
                      <th className="py-2.5 px-3 font-semibold">Sınıf</th>
                      <th className="py-2.5 px-3 font-semibold">Ders / Grup</th>
                      <th className="py-2.5 px-3 font-semibold">
                        İzinli Öğretmen
                      </th>
                      <th className="py-2.5 px-3 font-semibold">
                        Önerilen İkame Öğretmen
                      </th>
                      <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                        İşlem
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {dailyStatus.vacant_lessons.map((item, idx) => {
                      const key = `${item.period}-${item.class_id}-${item.original_teacher_id}-${item.group_label}`;
                      const topCandidate = item.candidates[0];
                      return (
                        <tr
                          key={idx}
                          className="hover:bg-[var(--bg-surface-muted)]/50 transition-colors"
                        >
                          <td className="py-2.5 pl-4 pr-3 font-semibold tabular-nums whitespace-nowrap">
                            {item.period}. Ders
                          </td>
                          <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {item.class_name}
                          </td>
                          <td className="py-2.5 px-3 text-xs">
                            {item.subject_name} ({item.group_label})
                          </td>
                          <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)]">
                            {item.original_teacher_name}
                          </td>
                          <td className="py-2.5 px-3">
                            {item.assigned_substitution ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-xs font-medium">
                                <UserCheck className="w-3.5 h-3.5" />
                                {
                                  item.assigned_substitution
                                    .substitute_teacher_name
                                }
                              </span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <select
                                  value={
                                    selectedCandidateMap[key] ??
                                    topCandidate?.teacher_id ??
                                    ""
                                  }
                                  onChange={(e) =>
                                    setSelectedCandidateMap((prev) => ({
                                      ...prev,
                                      [key]: Number(e.target.value),
                                    }))
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs max-w-[260px]"
                                >
                                  {item.candidates.length === 0 ? (
                                    <option value="">Boşta öğretmen yok</option>
                                  ) : (
                                    item.candidates.map((c) => (
                                      <option
                                        key={c.teacher_id}
                                        value={c.teacher_id}
                                      >
                                        {c.teacher_name} — {c.reason}
                                      </option>
                                    ))
                                  )}
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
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
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-40 transition-colors"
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
          </div>
        </section>
      )}

      {/* Dönem İzin Listesi */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-display font-semibold">
              Dönem İzin ve Sevk Kayıtları
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
              {filteredLeaves.length}
            </span>
          </div>
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={leaveSearch}
              onChange={(e) => setLeaveSearch(e.target.value)}
              placeholder="Öğretmen veya izin türü ara..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[40vh] overflow-y-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Öğretmen</th>
                <th className="py-2.5 px-3 font-semibold">Tür</th>
                <th className="py-2.5 px-3 font-semibold">Tarih</th>
                <th className="py-2.5 px-3 font-semibold">Kapsam</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                  Sil
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredLeaves.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-[var(--text-secondary)]"
                  >
                    Kayıtlı izin bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredLeaves.map((lv) => (
                  <tr
                    key={lv.id}
                    className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                  >
                    <td className="py-2.5 pl-5 pr-3 font-medium">
                      {lv.teacher_name}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${getLeaveTypeBadge(
                          lv.leave_type
                        )}`}
                      >
                        {lv.leave_type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs tabular-nums">
                      {formatDateTr(lv.start_date)} –{" "}
                      {formatDateTr(lv.end_date)}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      {lv.start_period && lv.end_period
                        ? `${lv.start_period}–${lv.end_period}. Saatler`
                        : "Tam Gün"}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      {!readonly && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteLeave(lv.id);
                            await loadData();
                          }}
                          aria-label="İzin kaydını sil"
                          className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
