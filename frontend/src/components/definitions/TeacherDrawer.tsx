import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Moon,
  RotateCcw,
  Save,
  Sun,
  UserCog,
  X,
} from "lucide-react";
import type { CadreType, Teacher } from "../../types/definitions";
import { updateTeacher } from "../../services/api";
import { WEEKDAYS_TR } from "../../utils/date";

interface TeacherDrawerProps {
  teacher: Teacher;
  teachersList: Teacher[];
  maxPeriods: number;
  readonly: boolean;
  onClose: () => void;
  onSelectTeacher: (teacher: Teacher) => void;
  onTeacherUpdated: (updated: Teacher) => void;
}

const CADRE_TYPES: CadreType[] = [
  "Genel Bilgi",
  "Atölye/Lab",
  "Sınıf",
  "İdareci",
  "BTR",
  "Rehber Öğretmen",
  "Ücretli",
  "Başka Okuldan Görevli",
];

type DrawerTab = "slots" | "info";
type SaveState = "idle" | "saving" | "saved" | "error";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase("tr");
  return (
    parts[0][0] + parts[parts.length - 1][0]
  ).toLocaleUpperCase("tr");
}

function buildUpdatePayload(
  t: Teacher,
  overrides: Partial<Omit<Teacher, "id" | "term_id">> = {}
): Omit<Teacher, "id" | "term_id"> {
  return {
    full_name: t.full_name,
    tc_no: t.tc_no,
    branch: t.branch,
    cadre_type: t.cadre_type,
    education_level: t.education_level,
    salary_hours: t.salary_hours,
    max_ekders: t.max_ekders,
    chief_type: t.chief_type,
    coordinator_hours: t.coordinator_hours,
    coordinator_days: t.coordinator_days,
    duty_exempt: t.duty_exempt,
    has_class_guidance: t.has_class_guidance,
    has_club: t.has_club,
    dyk_hours: t.dyk_hours,
    exercise_hours: t.exercise_hours,
    closed_slots: t.closed_slots,
    start_date: t.start_date,
    end_date: t.end_date,
    is_active: t.is_active,
    status_note: t.status_note,
    ...overrides,
  };
}

function cloneSlots(slots: Record<string, number[]>): Record<string, number[]> {
  const copy: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(slots ?? {})) {
    copy[k] = [...v];
  }
  return copy;
}

export function TeacherDrawer({
  teacher,
  teachersList,
  maxPeriods,
  readonly,
  onClose,
  onSelectTeacher,
  onTeacherUpdated,
}: TeacherDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("slots");
  const [draftSlots, setDraftSlots] = useState<Record<string, number[]>>(() =>
    cloneSlots(teacher.closed_slots)
  );
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  // Öğretmen bilgileri formu state'leri
  const [fullName, setFullName] = useState(teacher.full_name);
  const [branch, setBranch] = useState(teacher.branch);
  const [cadreType, setCadreType] = useState<CadreType>(teacher.cadre_type);
  const [eduLevel, setEduLevel] = useState<Teacher["education_level"]>(
    teacher.education_level
  );
  const [chiefType, setChiefType] = useState<Teacher["chief_type"]>(
    teacher.chief_type
  );
  const [salaryHours, setSalaryHours] = useState(teacher.salary_hours);
  const [maxEkders, setMaxEkders] = useState(teacher.max_ekders);
  const [dutyExempt, setDutyExempt] = useState(teacher.duty_exempt);

  // Sürükleyerek boyama referansları
  const dragModeRef = useRef<"close" | "open" | null>(null);
  const draftSlotsRef = useRef<Record<string, number[]>>(draftSlots);
  const didMutateOnDragRef = useRef(false);

  // Öğretmen değiştiğinde çekmece içi state'leri senkronize et
  useEffect(() => {
    const cloned = cloneSlots(teacher.closed_slots);
    setDraftSlots(cloned);
    draftSlotsRef.current = cloned;
    setFullName(teacher.full_name);
    setBranch(teacher.branch);
    setCadreType(teacher.cadre_type);
    setEduLevel(teacher.education_level);
    setChiefType(teacher.chief_type);
    setSalaryHours(teacher.salary_hours);
    setMaxEkders(teacher.max_ekders);
    setDutyExempt(teacher.duty_exempt);
    setSaveState("idle");
    setSaveError(null);
  }, [teacher]);

  const currentIndex = useMemo(
    () => teachersList.findIndex((t) => t.id === teacher.id),
    [teachersList, teacher.id]
  );
  const prevTeacher =
    currentIndex > 0 ? teachersList[currentIndex - 1] : null;
  const nextTeacher =
    currentIndex >= 0 && currentIndex < teachersList.length - 1
      ? teachersList[currentIndex + 1]
      : null;

  const effectivePeriodCount = useMemo(() => {
    let maxExisting = 0;
    for (const arr of Object.values(draftSlots)) {
      for (const p of arr) {
        if (p > maxExisting) maxExisting = p;
      }
    }
    const clampedBase = Math.max(8, Math.min(12, maxPeriods || 12));
    return Math.min(12, Math.max(clampedBase, maxExisting));
  }, [draftSlots, maxPeriods]);

  const periods = useMemo(
    () => Array.from({ length: effectivePeriodCount }, (_, i) => i + 1),
    [effectivePeriodCount]
  );

  const totalSlots = WEEKDAYS_TR.length * effectivePeriodCount;
  const closedCount = useMemo(() => {
    let count = 0;
    for (const day of WEEKDAYS_TR) {
      const arr = draftSlots[String(day.index)] ?? [];
      count += arr.filter((p) => p >= 1 && p <= effectivePeriodCount).length;
    }
    return count;
  }, [draftSlots, effectivePeriodCount]);
  const openCount = totalSlots - closedCount;

  const persistSlots = useCallback(
    async (slotsToSave: Record<string, number[]>) => {
      if (readonly) return;
      setSaveState("saving");
      setSaveError(null);
      try {
        const updated = await updateTeacher(
          teacher.id,
          buildUpdatePayload(teacher, { closed_slots: slotsToSave })
        );
        onTeacherUpdated(updated);
        setSaveState("saved");
      } catch (err) {
        setSaveState("error");
        setSaveError(
          err instanceof Error ? err.message : "Kayıt sırasında hata oluştu."
        );
      }
    },
    [teacher, readonly, onTeacherUpdated]
  );

  // "Kaydedildi" rozetini 2 saniye sonra sakinleştir
  useEffect(() => {
    if (saveState !== "saved") return;
    const timer = window.setTimeout(() => setSaveState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [saveState]);

  // Sürükleme bitişini yakala (pencere genelinde mouseup)
  useEffect(() => {
    const handleWindowMouseUp = () => {
      if (dragModeRef.current !== null) {
        dragModeRef.current = null;
        if (didMutateOnDragRef.current) {
          didMutateOnDragRef.current = false;
          void persistSlots(draftSlotsRef.current);
        }
      }
    };
    window.addEventListener("mouseup", handleWindowMouseUp);
    return () => window.removeEventListener("mouseup", handleWindowMouseUp);
  }, [persistSlots]);

  // Klavye kısayolları: Escape kapatır, Alt+Sol/Sağ öğretmen değiştirir
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isEditingField) return;

      if (e.altKey && e.key === "ArrowLeft" && prevTeacher) {
        e.preventDefault();
        onSelectTeacher(prevTeacher);
      } else if (e.altKey && e.key === "ArrowRight" && nextTeacher) {
        e.preventDefault();
        onSelectTeacher(nextTeacher);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, prevTeacher, nextTeacher, onSelectTeacher]);

  const applyCellMode = (
    day: number,
    period: number,
    mode: "close" | "open"
  ) => {
    const key = String(day);
    const current = draftSlotsRef.current[key] ?? [];
    const exists = current.includes(period);
    if (mode === "close" && exists) return;
    if (mode === "open" && !exists) return;

    const nextDaySlots =
      mode === "close"
        ? [...current, period].sort((a, b) => a - b)
        : current.filter((p) => p !== period);

    const nextSlots = {
      ...draftSlotsRef.current,
      [key]: nextDaySlots,
    };
    draftSlotsRef.current = nextSlots;
    setDraftSlots(nextSlots);
    didMutateOnDragRef.current = true;
  };

  const handleCellMouseDown = (day: number, period: number) => {
    if (readonly) return;
    const key = String(day);
    const isClosed = (draftSlotsRef.current[key] ?? []).includes(period);
    const mode: "close" | "open" = isClosed ? "open" : "close";
    dragModeRef.current = mode;
    didMutateOnDragRef.current = false;
    applyCellMode(day, period, mode);
  };

  const handleCellMouseEnter = (day: number, period: number) => {
    if (readonly || !dragModeRef.current) return;
    applyCellMode(day, period, dragModeRef.current);
  };

  const handleCellKeyDown = (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    day: number,
    period: number
  ) => {
    if (readonly) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const key = String(day);
      const isClosed = (draftSlotsRef.current[key] ?? []).includes(period);
      applyCellMode(day, period, isClosed ? "open" : "close");
      didMutateOnDragRef.current = false;
      void persistSlots(draftSlotsRef.current);
    }
  };

  const toggleWholeDay = (dayIndex: number) => {
    if (readonly) return;
    const key = String(dayIndex);
    const current = draftSlotsRef.current[key] ?? [];
    const allClosed = periods.every((p) => current.includes(p));
    const nextSlots = {
      ...draftSlotsRef.current,
      [key]: allClosed ? [] : [...periods],
    };
    draftSlotsRef.current = nextSlots;
    setDraftSlots(nextSlots);
    void persistSlots(nextSlots);
  };

  const toggleWholePeriod = (period: number) => {
    if (readonly) return;
    const allClosed = WEEKDAYS_TR.every((d) =>
      (draftSlotsRef.current[String(d.index)] ?? []).includes(period)
    );
    const nextSlots = cloneSlots(draftSlotsRef.current);
    for (const d of WEEKDAYS_TR) {
      const key = String(d.index);
      const arr = nextSlots[key] ?? [];
      if (allClosed) {
        nextSlots[key] = arr.filter((p) => p !== period);
      } else if (!arr.includes(period)) {
        nextSlots[key] = [...arr, period].sort((a, b) => a - b);
      }
    }
    draftSlotsRef.current = nextSlots;
    setDraftSlots(nextSlots);
    void persistSlots(nextSlots);
  };

  const applyPreset = (preset: "morning" | "afternoon" | "clear") => {
    if (readonly) return;
    const nextSlots: Record<string, number[]> = {};
    for (const d of WEEKDAYS_TR) {
      const key = String(d.index);
      if (preset === "clear") {
        nextSlots[key] = [];
      } else if (preset === "morning") {
        const current = new Set(draftSlotsRef.current[key] ?? []);
        periods.filter((p) => p <= 4).forEach((p) => current.add(p));
        nextSlots[key] = Array.from(current).sort((a, b) => a - b);
      } else {
        const current = new Set(draftSlotsRef.current[key] ?? []);
        periods.filter((p) => p >= 5).forEach((p) => current.add(p));
        nextSlots[key] = Array.from(current).sort((a, b) => a - b);
      }
    }
    draftSlotsRef.current = nextSlots;
    setDraftSlots(nextSlots);
    void persistSlots(nextSlots);
  };

  const handleSaveInfo = async (e: FormEvent) => {
    e.preventDefault();
    if (readonly || !fullName.trim() || !branch.trim()) return;
    setSaveState("saving");
    setSaveError(null);
    try {
      const updated = await updateTeacher(
        teacher.id,
        buildUpdatePayload(teacher, {
          full_name: fullName.trim(),
          branch: branch.trim(),
          cadre_type: cadreType,
          education_level: eduLevel,
          chief_type: chiefType,
          salary_hours: salaryHours,
          max_ekders: maxEkders,
          duty_exempt: dutyExempt,
        })
      );
      onTeacherUpdated(updated);
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      setSaveError(
        err instanceof Error ? err.message : "Bilgiler güncellenemedi."
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px] poys-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`${teacher.full_name} düzenleme çekmecesi`}
    >
      <aside className="w-full max-w-2xl h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] shadow-[var(--shadow-drawer)] flex flex-col poys-slide-in-right">
        {/* Üst Başlık & Öğretmen Geçiş Çubuğu */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] font-display font-bold text-sm flex items-center justify-center shrink-0 border border-[var(--accent)]/15">
                {getInitials(teacher.full_name)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-display font-bold truncate">
                    {teacher.full_name}
                  </h3>
                  {!teacher.is_active && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--status-err-bg)] text-[var(--status-err)]">
                      Pasif
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  {teacher.branch} • {teacher.cadre_type} •{" "}
                  <span className="tabular-nums">
                    {teacher.salary_hours}/{teacher.max_ekders}s
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {saveState === "saving" && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] text-[11px] font-medium">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Kaydediliyor...
                </span>
              )}
              {saveState === "saved" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-[11px] font-medium">
                  <Check className="w-3 h-3" />
                  Kaydedildi
                </span>
              )}
              {saveState === "error" && (
                <span
                  title={saveError ?? undefined}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err)] text-[11px] font-medium"
                >
                  <AlertCircle className="w-3 h-3" />
                  Hata
                </span>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Çekmeceyi kapat"
                className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Sekmeler + Önceki/Sonraki Öğretmen */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex rounded-lg bg-[var(--bg-surface-muted)] p-1 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("slots")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  activeTab === "slots"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Kapalı Saatler
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                    closedCount > 0
                      ? "bg-[var(--status-err-bg)] text-[var(--status-err)]"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                  }`}
                >
                  {closedCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("info")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  activeTab === "info"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <UserCog className="w-3.5 h-3.5" />
                Öğretmen Bilgileri
              </button>
            </div>

            {teachersList.length > 1 && currentIndex >= 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!prevTeacher}
                  onClick={() => prevTeacher && onSelectTeacher(prevTeacher)}
                  title="Önceki Öğretmen (Alt + Sol Ok)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Önceki
                </button>
                <span className="px-2 text-xs text-[var(--text-secondary)] tabular-nums font-medium">
                  {currentIndex + 1} / {teachersList.length}
                </span>
                <button
                  type="button"
                  disabled={!nextTeacher}
                  onClick={() => nextTeacher && onSelectTeacher(nextTeacher)}
                  title="Sonraki Öğretmen (Alt + Sağ Ok)"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Sonraki
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Çekmece İçeriği */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {saveError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[var(--status-err-bg)] text-[var(--status-err)] text-xs">
              {saveError}
            </div>
          )}

          {activeTab === "slots" ? (
            <>
              {/* Özet ve Açıklama */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)]">Kapalı: </span>
                    <strong className="tabular-nums text-[var(--status-err)]">
                      {closedCount} saat
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">Müsait: </span>
                    <strong className="tabular-nums text-[var(--status-ok)]">
                      {openCount} saat
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[var(--bg-surface)] border border-[var(--border-strong)] inline-block" />
                    Müsait
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[var(--status-err)] inline-block" />
                    Kapalı
                  </span>
                </div>
              </div>

              {/* Hızlı İşlemler */}
              {!readonly && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyPreset("morning")}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      Sabahları Kapat (1-4)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("afternoon")}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Moon className="w-3.5 h-3.5 text-indigo-500" />
                      Öğleden Sonra Kapat (5+)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset("clear")}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Tümünü Aç
                    </button>
                  </div>
                </div>
              )}

              {/* Etkileşimli Gün × Saat Matrisi */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] select-none">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr>
                        <th className="py-2 pr-3 text-left font-medium text-[var(--text-secondary)]">
                          Gün / Saat
                        </th>
                        {periods.map((p) => (
                          <th key={p} className="p-1 text-center">
                            <button
                              type="button"
                              disabled={readonly}
                              onClick={() => toggleWholePeriod(p)}
                              title={`${p}. saati tüm günlerde aç/kapat`}
                              className="w-8 h-7 rounded-md font-semibold tabular-nums text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:cursor-default"
                            >
                              {p}
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {WEEKDAYS_TR.map((day) => {
                        const dayClosed =
                          draftSlots[String(day.index)] ?? [];
                        const dayClosedCount = dayClosed.filter(
                          (p) => p >= 1 && p <= effectivePeriodCount
                        ).length;
                        return (
                          <tr
                            key={day.index}
                            className="border-t border-[var(--border-subtle)]"
                          >
                            <td className="py-2 pr-3">
                              <button
                                type="button"
                                disabled={readonly}
                                onClick={() => toggleWholeDay(day.index)}
                                title={`${day.label} gününün tüm saatlerini aç/kapat`}
                                className="inline-flex items-center gap-1.5 font-medium text-left hover:text-[var(--accent)] transition-colors cursor-pointer disabled:cursor-default"
                              >
                                <span>{day.label}</span>
                                {dayClosedCount > 0 && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--status-err-bg)] text-[var(--status-err)] tabular-nums">
                                    {dayClosedCount}
                                  </span>
                                )}
                              </button>
                            </td>
                            {periods.map((p) => {
                              const isClosed = dayClosed.includes(p);
                              return (
                                <td key={p} className="p-1 text-center">
                                  <button
                                    type="button"
                                    disabled={readonly}
                                    onMouseDown={() =>
                                      handleCellMouseDown(day.index, p)
                                    }
                                    onMouseEnter={() =>
                                      handleCellMouseEnter(day.index, p)
                                    }
                                    onKeyDown={(e) =>
                                      handleCellKeyDown(e, day.index, p)
                                    }
                                    aria-label={`${day.label} ${p}. saat: ${
                                      isClosed ? "Kapalı" : "Müsait"
                                    }`}
                                    aria-pressed={isClosed}
                                    className={`w-8 h-8 rounded-lg text-[11px] font-semibold transition-all duration-100 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                                      isClosed
                                        ? "bg-[var(--status-err)] text-white shadow-[var(--shadow-xs)] hover:opacity-90"
                                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                    }`}
                                  >
                                    {isClosed ? "X" : "✓"}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="mt-3 text-[11px] text-[var(--text-secondary)]">
                  İpucu: Hücrelerin üzerinde fareyi basılı tutup sürükleyerek
                  toplu kapatıp açabilirsiniz. Gün adına veya saat numarasına
                  tıklayarak tüm satır/sütunu değiştirebilirsiniz.
                </p>
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveInfo} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Ad Soyad
                  </label>
                  <input
                    type="text"
                    required
                    disabled={readonly}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Branş
                  </label>
                  <input
                    type="text"
                    required
                    disabled={readonly}
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Kadro Türü
                  </label>
                  <select
                    disabled={readonly}
                    value={cadreType}
                    onChange={(e) => setCadreType(e.target.value as CadreType)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm disabled:opacity-60"
                  >
                    {CADRE_TYPES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Öğrenim Durumu
                  </label>
                  <select
                    disabled={readonly}
                    value={eduLevel}
                    onChange={(e) =>
                      setEduLevel(e.target.value as Teacher["education_level"])
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm disabled:opacity-60"
                  >
                    <option value="Lisans">Lisans</option>
                    <option value="Yüksek Lisans">Yüksek Lisans (%7)</option>
                    <option value="Doktora">Doktora (%20)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Şeflik Görevi
                  </label>
                  <select
                    disabled={readonly}
                    value={chiefType}
                    onChange={(e) =>
                      setChiefType(e.target.value as Teacher["chief_type"])
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm disabled:opacity-60"
                  >
                    <option value="Yok">Yok</option>
                    <option value="Alan Şefi">Alan Şefi (10s)</option>
                    <option value="Atölye Şefi">Atölye Şefi (6s)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Maaş Karşılığı (Saat)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    disabled={readonly}
                    value={salaryHours}
                    onChange={(e) => setSalaryHours(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Azami Ek Ders (Saat)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    disabled={readonly}
                    value={maxEkders}
                    onChange={(e) => setMaxEkders(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={readonly}
                      checked={dutyExempt}
                      onChange={(e) => setDutyExempt(e.target.checked)}
                    />
                    Nöbet görevinden muaf
                  </label>
                </div>
              </div>

              {!readonly && (
                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium shadow-[var(--shadow-xs)] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Bilgileri Kaydet
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </aside>
    </div>
  );
}
