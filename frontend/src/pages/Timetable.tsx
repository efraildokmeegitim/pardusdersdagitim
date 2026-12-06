import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  GitCompare,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import type {
  AcademicTerm,
  ClassRoom,
  ProgramVersion,
  Room,
  SchoolSettings,
  Teacher,
} from "../types/definitions";
import type {
  PreflightIssue,
  TimetableSlotDetail,
  VersionCompareResponse,
} from "../types/timetable";
import {
  checkSlotMove,
  compareTimetableVersions,
  getReportUrl,
  getSchoolSettings,
  getTimetable,
  listClasses,
  listRooms,
  listTeachers,
  moveTimetableSlot,
  runPreflight,
  solveTimetable,
  toggleSlotLock,
} from "../services/api";
import { WEEKDAYS_TR } from "../utils/date";

type ViewMode = "class" | "teacher" | "room";

interface TimetableProps {
  selectedTerm: AcademicTerm | null;
  versions: ProgramVersion[];
  selectedVersion: ProgramVersion | null;
  initialTarget?: { viewMode: ViewMode; entityId: number } | null;
}

const SUBJECT_PALETTES = [
  "border-l-blue-500 bg-blue-50/80 dark:bg-blue-950/35",
  "border-l-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/35",
  "border-l-amber-500 bg-amber-50/80 dark:bg-amber-950/35",
  "border-l-cyan-500 bg-cyan-50/80 dark:bg-cyan-950/35",
  "border-l-rose-500 bg-rose-50/80 dark:bg-rose-950/35",
  "border-l-teal-500 bg-teal-50/80 dark:bg-teal-950/35",
  "border-l-orange-500 bg-orange-50/80 dark:bg-orange-950/35",
  "border-l-sky-500 bg-sky-50/80 dark:bg-sky-950/35",
];

function getSubjectCardClass(subjectName: string): string {
  let hash = 0;
  for (let i = 0; i < subjectName.length; i += 1) {
    hash = (hash * 31 + subjectName.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % SUBJECT_PALETTES.length;
  return SUBJECT_PALETTES[idx];
}

export function Timetable({
  selectedTerm,
  versions,
  selectedVersion,
  initialTarget,
}: TimetableProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("class");
  const [entitySearch, setEntitySearch] = useState("");
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [slots, setSlots] = useState<TimetableSlotDetail[]>([]);

  const [selectedEntityId, setSelectedEntityId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "warn" | "err";
    text: string;
  } | null>(null);
  const [issues, setIssues] = useState<PreflightIssue[]>([]);

  // Sürükle-bırak & Canlı Çakışma Uyarıcısı
  const [draggedSlot, setDraggedSlot] = useState<TimetableSlotDetail | null>(
    null
  );
  const [hoverTarget, setHoverTarget] = useState<{
    day: number;
    period: number;
  } | null>(null);
  const [liveIssues, setLiveIssues] = useState<PreflightIssue[]>([]);

  // Yan Yana Öğretmen Programı (Split View)
  const [splitTeacherOpen, setSplitTeacherOpen] = useState(false);
  const [splitTeacherId, setSplitTeacherId] = useState<number | null>(null);

  // Sürüm kıyaslama
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareAId, setCompareAId] = useState<number | "">("");
  const [compareBId, setCompareBId] = useState<number | "">("");
  const [compareResult, setCompareResult] =
    useState<VersionCompareResponse | null>(null);

  const loadData = useCallback(async () => {
    if (!selectedTerm || !selectedVersion) return;
    const [c, t, r, s, sl] = await Promise.all([
      listClasses(selectedTerm.id),
      listTeachers(selectedTerm.id),
      listRooms(selectedTerm.id),
      getSchoolSettings(selectedTerm.id),
      getTimetable(selectedTerm.id, selectedVersion.id),
    ]);
    setClasses(c);
    setTeachers(t);
    setRooms(r);
    setSettings(s);
    setSlots(sl);
  }, [selectedTerm, selectedVersion]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialTarget) {
      setViewMode(initialTarget.viewMode);
      setSelectedEntityId(initialTarget.entityId);
      setEntitySearch("");
    }
  }, [initialTarget]);

  useEffect(() => {
    if (initialTarget && initialTarget.viewMode === viewMode) {
      return;
    }
    if (viewMode === "class" && classes.length > 0) {
      if (!classes.some((c) => c.id === selectedEntityId)) {
        setSelectedEntityId(classes[0].id);
      }
    } else if (viewMode === "teacher" && teachers.length > 0) {
      if (!teachers.some((t) => t.id === selectedEntityId)) {
        setSelectedEntityId(teachers[0].id);
      }
    } else if (viewMode === "room" && rooms.length > 0) {
      if (!rooms.some((r) => r.id === selectedEntityId)) {
        setSelectedEntityId(rooms[0].id);
      }
    } else {
      setSelectedEntityId(null);
    }
  }, [viewMode, classes, teachers, rooms, initialTarget, selectedEntityId]);

  useEffect(() => {
    if (teachers.length > 0 && !teachers.some((t) => t.id === splitTeacherId)) {
      const firstActive = teachers.find((t) => t.is_active) ?? teachers[0];
      setSplitTeacherId(firstActive.id);
    }
  }, [teachers, splitTeacherId]);

  const maxPeriods = settings?.max_daily_periods ?? 12;
  const readonly = selectedTerm?.is_readonly ?? false;

  const activeEntityIds = useMemo(() => {
    const q = entitySearch.trim().toLocaleLowerCase("tr");
    if (viewMode === "class") {
      return classes
        .filter((c) => !q || c.name.toLocaleLowerCase("tr").includes(q))
        .map((c) => c.id);
    }
    if (viewMode === "teacher") {
      return teachers
        .filter(
          (t) =>
            !q ||
            t.full_name.toLocaleLowerCase("tr").includes(q) ||
            t.branch.toLocaleLowerCase("tr").includes(q)
        )
        .map((t) => t.id);
    }
    return rooms
      .filter((r) => !q || r.name.toLocaleLowerCase("tr").includes(q))
      .map((r) => r.id);
  }, [viewMode, classes, teachers, rooms, entitySearch]);

  const currentEntityIdx = selectedEntityId
    ? activeEntityIds.indexOf(selectedEntityId)
    : -1;
  const prevEntityId =
    currentEntityIdx > 0 ? activeEntityIds[currentEntityIdx - 1] : null;
  const nextEntityId =
    currentEntityIdx >= 0 && currentEntityIdx < activeEntityIds.length - 1
      ? activeEntityIds[currentEntityIdx + 1]
      : null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isField) return;
      if (e.altKey && e.key === "ArrowLeft" && prevEntityId !== null) {
        e.preventDefault();
        setSelectedEntityId(prevEntityId);
      } else if (e.altKey && e.key === "ArrowRight" && nextEntityId !== null) {
        e.preventDefault();
        setSelectedEntityId(nextEntityId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prevEntityId, nextEntityId]);

  const filteredSlots = useMemo(() => {
    if (!selectedEntityId) return [];
    if (viewMode === "class") {
      return slots.filter((s) => s.class_id === selectedEntityId);
    }
    if (viewMode === "teacher") {
      return slots.filter((s) =>
        s.teachers.some((t) => t.teacher_id === selectedEntityId)
      );
    }
    return slots.filter((s) =>
      s.teachers.some((t) => t.room_id === selectedEntityId)
    );
  }, [slots, viewMode, selectedEntityId]);

  const slotGrid = useMemo(() => {
    const map = new Map<string, TimetableSlotDetail[]>();
    for (const s of filteredSlots) {
      const key = `${s.day}-${s.period}`;
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    }
    return map;
  }, [filteredSlots]);

  const selectedClassObj =
    viewMode === "class"
      ? classes.find((c) => c.id === selectedEntityId) ?? null
      : null;

  // Split View öğretmen verisi
  const splitTeacherObj = useMemo(
    () => teachers.find((t) => t.id === splitTeacherId) ?? null,
    [teachers, splitTeacherId]
  );

  const splitTeacherGrid = useMemo(() => {
    const map = new Map<string, TimetableSlotDetail[]>();
    if (!splitTeacherId) return map;
    for (const s of slots) {
      if (s.teachers.some((t) => t.teacher_id === splitTeacherId)) {
        const key = `${s.day}-${s.period}`;
        const arr = map.get(key) ?? [];
        arr.push(s);
        map.set(key, arr);
      }
    }
    return map;
  }, [slots, splitTeacherId]);

  // Sürükleme sırasında tüm matris hücreleri için hızlı yerel uygunluk analizi
  const getCellDragHint = useCallback(
    (day: number, period: number, isIbe: boolean, outOfLimit: boolean) => {
      if (!draggedSlot) return null;
      if (draggedSlot.day === day && draggedSlot.period === period) {
        return { ok: true, reason: "Mevcut konum" };
      }
      if (isIbe || outOfLimit) {
        return { ok: false, reason: "Sınıf kapalı / İBE saati" };
      }
      const draggedTeacherIds = new Set(
        draggedSlot.teachers.map((t) => t.teacher_id)
      );
      const draggedRoomIds = new Set(
        draggedSlot.teachers
          .map((t) => t.room_id)
          .filter((id): id is number => id !== null)
      );

      for (const tid of draggedTeacherIds) {
        const tObj = teachers.find((t) => t.id === tid);
        const closed = tObj?.closed_slots?.[String(day)] ?? [];
        if (closed.includes(period)) {
          return {
            ok: false,
            reason: `${tObj?.full_name ?? "Öğretmen"} bu saatte kapalı`,
          };
        }
      }

      for (const s of slots) {
        if (s.id === draggedSlot.id) continue;
        if (s.day !== day || s.period !== period) continue;
        for (const st of s.teachers) {
          if (draggedTeacherIds.has(st.teacher_id)) {
            return {
              ok: false,
              reason: `${st.teacher_name} bu saatte ${s.class_name} dersinde`,
            };
          }
          if (st.room_id && draggedRoomIds.has(st.room_id)) {
            return {
              ok: false,
              reason: `${st.room_name ?? "Atölye"} bu saatte dolu`,
            };
          }
        }
      }
      return { ok: true, reason: "Taşımaya uygun" };
    },
    [draggedSlot, teachers, slots]
  );

  const handlePreflight = async () => {
    if (!selectedTerm || !selectedVersion) return;
    setBusy(true);
    try {
      const res = await runPreflight(selectedTerm.id, selectedVersion.id);
      setIssues(res.issues);
      setBanner(
        res.ok
          ? {
              type: "ok",
              text: "Ön kontrol başarılı: Dağıtım için imkânsız kısıt bulunmadı.",
            }
          : {
              type: "err",
              text: `Ön kontrol ${res.issues.filter((i) => i.level === "error").length} kritik hata tespit etti.`,
            }
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSolve = async (preserveExisting: boolean) => {
    if (!selectedTerm || !selectedVersion) return;
    setBusy(true);
    setIssues([]);
    try {
      const res = await solveTimetable({
        term_id: selectedTerm.id,
        program_version_id: selectedVersion.id,
        preserve_existing: preserveExisting,
      });
      setSlots(res.slots);
      setBanner({
        type:
          res.status === "optimal" || res.status === "feasible" ? "ok" : "err",
        text: `${res.message} (${res.solve_time_ms} ms)`,
      });
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Dağıtım hatası",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDragEnterCell = async (day: number, period: number) => {
    if (!draggedSlot || !selectedTerm || !selectedVersion) return;
    if (
      hoverTarget &&
      hoverTarget.day === day &&
      hoverTarget.period === period
    ) {
      return;
    }
    setHoverTarget({ day, period });
    try {
      const res = await checkSlotMove({
        term_id: selectedTerm.id,
        program_version_id: selectedVersion.id,
        slot_id: draggedSlot.id,
        target_day: day,
        target_period: period,
      });
      setLiveIssues(res.issues);
    } catch {
      setLiveIssues([]);
    }
  };

  const handleDropCell = async (day: number, period: number) => {
    if (!draggedSlot || !selectedTerm || !selectedVersion || readonly) return;
    try {
      await moveTimetableSlot({
        term_id: selectedTerm.id,
        program_version_id: selectedVersion.id,
        slot_id: draggedSlot.id,
        target_day: day,
        target_period: period,
      });
      setBanner({
        type: "ok",
        text: `${draggedSlot.subject_name} dersi ${WEEKDAYS_TR[day].label} ${period}. saate taşındı.`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Taşıma engellendi",
      });
    } finally {
      setDraggedSlot(null);
      setHoverTarget(null);
      setLiveIssues([]);
    }
  };

  const handleToggleLock = async (slot: TimetableSlotDetail) => {
    if (readonly) return;
    await toggleSlotLock(slot.id);
    await loadData();
  };

  const handleCompare = async () => {
    if (!selectedTerm || !compareAId || !compareBId) return;
    const res = await compareTimetableVersions(
      selectedTerm.id,
      Number(compareAId),
      Number(compareBId)
    );
    setCompareResult(res);
  };

  if (!selectedTerm || !selectedVersion) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        Ders dağıtımı için önce bir eğitim-öğretim dönemi ve program sürümü
        seçiniz.
      </div>
    );
  }

  const liveHasErr = liveIssues.some((i) => i.level === "error");

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Üst Başlık ve Kontrol Çubuğu */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Ders ve Atölye Dağıtımı
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} • {selectedVersion.name} — Sürükle-bırak ile
            taşıyın, sağ tıkla kilitleyin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePreflight()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4 text-[var(--status-warn)]" />
            Ön Kontrol
          </button>

          {!readonly && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSolve(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                <Play className="w-4 h-4" />
                {busy ? "Çözülüyor..." : "Otomatik Dağıt"}
              </button>
              <button
                type="button"
                disabled={busy || slots.length === 0}
                onClick={() => void handleSolve(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                Kısmi Yeniden Dağıt
              </button>
            </>
          )}

          {versions.length >= 2 && (
            <button
              type="button"
              onClick={() => setCompareOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <GitCompare className="w-4 h-4" />
              Sürüm Kıyasla
            </button>
          )}

          <a
            href={getReportUrl(
              `/api/reports/timetable/master-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&page_size=A3`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-4 h-4" />
            Çarşaf PDF
          </a>
          <a
            href={getReportUrl(
              `/api/reports/timetable/teacher-handouts-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&per_page=2`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-4 h-4" />
            El Programı PDF
          </a>
          <a
            href={getReportUrl(
              `/api/reports/timetable/door-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&mode=${viewMode === "room" ? "room" : "class"}`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-4 h-4" />
            Kapı PDF
          </a>
        </div>
      </div>

      {/* Sürüm Kıyaslama Paneli */}
      {compareOpen && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={compareAId}
              onChange={(e) => setCompareAId(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <option value="">1. Sürüm Seçin</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <span className="text-xs">ile</span>
            <select
              value={compareBId}
              onChange={(e) => setCompareBId(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <option value="">2. Sürüm Seçin</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleCompare()}
              className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs cursor-pointer"
            >
              Farkları Göster
            </button>
          </div>
          {compareResult && (
            <div className="text-xs space-y-1.5 pt-1">
              <div className="text-[var(--text-secondary)]">
                Değişmeyen slot: <strong>{compareResult.unchanged_count}</strong>{" "}
                • Fark sayısı: <strong>{compareResult.changes.length}</strong>
              </div>
              <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {compareResult.changes.map((c, idx) => (
                  <div key={idx} className="py-1 flex justify-between gap-4">
                    <span>
                      <strong>{c.class_name}</strong> — {c.subject_name}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {c.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-center gap-2 ${
            banner.type === "ok"
              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-emerald-500/20"
              : banner.type === "warn"
                ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-amber-500/20"
                : "bg-[var(--status-err-bg)] text-[var(--status-err)] border-rose-500/20"
          }`}
        >
          {banner.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {issues.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5">
          {issues.map((iss, i) => (
            <div
              key={i}
              className={`text-xs ${
                iss.level === "error"
                  ? "text-[var(--status-err)] font-medium"
                  : "text-[var(--status-warn)]"
              }`}
            >
              • {iss.message}
            </div>
          ))}
        </div>
      )}

      {/* Canlı Çakışma Uyarıcısı (Sürükleme Sırasında) */}
      {draggedSlot && hoverTarget && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs flex flex-col gap-1 poys-fade-in ${
            liveHasErr
              ? "bg-[var(--status-err-bg)] text-[var(--status-err)] border-rose-500/30"
              : liveIssues.length > 0
                ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-amber-500/30"
                : "bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-emerald-500/30"
          }`}
        >
          <div className="font-semibold">
            Canlı Çakışma Kontrolü — {WEEKDAYS_TR[hoverTarget.day].label}{" "}
            {hoverTarget.period}. Saat:
          </div>
          {liveIssues.length === 0 ? (
            <div>Uygun: Bu saatte çakışma veya kısıt ihlali yok.</div>
          ) : (
            liveIssues.map((li, idx) => <div key={idx}>• {li.message}</div>)
          )}
        </div>
      )}

      {/* Görünüm Seçici + Önceki/Sonraki Geçiş + Split View */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-lg border border-[var(--border-subtle)] overflow-hidden text-xs">
            {(
              [
                { key: "class", label: "Sınıf Görünümü" },
                { key: "teacher", label: "Öğretmen Görünümü" },
                { key: "room", label: "Atölye / Derslik" },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setViewMode(m.key)}
                className={`px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                  viewMode === m.key
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={entitySearch}
            onChange={(e) => {
              const q = e.target.value;
              setEntitySearch(q);
              const nq = q.trim().toLocaleLowerCase("tr");
              if (!nq) return;
              if (viewMode === "class") {
                const hit = classes.find((c) =>
                  c.name.toLocaleLowerCase("tr").includes(nq)
                );
                if (hit) setSelectedEntityId(hit.id);
              } else if (viewMode === "teacher") {
                const hit = teachers.find(
                  (t) =>
                    t.full_name.toLocaleLowerCase("tr").includes(nq) ||
                    t.branch.toLocaleLowerCase("tr").includes(nq)
                );
                if (hit) setSelectedEntityId(hit.id);
              } else {
                const hit = rooms.find((r) =>
                  r.name.toLocaleLowerCase("tr").includes(nq)
                );
                if (hit) setSelectedEntityId(hit.id);
              }
            }}
            placeholder={
              viewMode === "class"
                ? "Şube ara..."
                : viewMode === "teacher"
                  ? "Öğretmen veya branş ara..."
                  : "Derslik / atölye ara..."
            }
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs w-44"
          />

          <select
            value={selectedEntityId ?? ""}
            onChange={(e) => setSelectedEntityId(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm font-medium min-w-[210px]"
          >
            {viewMode === "class" &&
              classes
                .filter(
                  (c) =>
                    !entitySearch.trim() ||
                    c.name
                      .toLocaleLowerCase("tr")
                      .includes(entitySearch.trim().toLocaleLowerCase("tr"))
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.building || "Ana Bina"})
                  </option>
                ))}
            {viewMode === "teacher" &&
              teachers
                .filter((t) => {
                  const nq = entitySearch.trim().toLocaleLowerCase("tr");
                  return (
                    !nq ||
                    t.full_name.toLocaleLowerCase("tr").includes(nq) ||
                    t.branch.toLocaleLowerCase("tr").includes(nq)
                  );
                })
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.branch})
                  </option>
                ))}
            {viewMode === "room" &&
              rooms
                .filter(
                  (r) =>
                    !entitySearch.trim() ||
                    r.name
                      .toLocaleLowerCase("tr")
                      .includes(entitySearch.trim().toLocaleLowerCase("tr"))
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.room_type})
                  </option>
                ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {activeEntityIds.length > 1 && currentEntityIdx >= 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={prevEntityId === null}
                onClick={() =>
                  prevEntityId !== null && setSelectedEntityId(prevEntityId)
                }
                title="Önceki (Alt + Sol Ok)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Önceki
              </button>
              <span className="px-2 text-xs text-[var(--text-secondary)] tabular-nums font-medium">
                {currentEntityIdx + 1} / {activeEntityIds.length}
              </span>
              <button
                type="button"
                disabled={nextEntityId === null}
                onClick={() =>
                  nextEntityId !== null && setSelectedEntityId(nextEntityId)
                }
                title="Sonraki (Alt + Sağ Ok)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 cursor-pointer"
              >
                Sonraki
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {viewMode === "class" && (
            <button
              type="button"
              onClick={() => setSplitTeacherOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                splitTeacherOpen
                  ? "bg-[var(--accent)] text-white"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Yan Yana Öğretmen
            </button>
          )}
        </div>
      </div>

      {/* Ana Matris (+ Opsiyonel Yan Yana Öğretmen Paneli) */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          viewMode === "class" && splitTeacherOpen ? "lg:grid-cols-12" : ""
        }`}
      >
        {/* Haftalık Ders Programı Matrisi */}
        <div
          className={`${
            viewMode === "class" && splitTeacherOpen ? "lg:col-span-7" : ""
          } overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]`}
        >
          <table className="w-full text-xs border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                <th className="p-2.5 text-left w-16 font-semibold">Saat</th>
                {WEEKDAYS_TR.map((d) => (
                  <th key={d.index} className="p-2.5 text-left font-semibold">
                    {d.label}
                    {selectedClassObj?.ibe_days.includes(d.index) && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-[var(--status-warn)] text-[10px]">
                        İBE / Staj
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(
                (period) => (
                  <tr
                    key={period}
                    className="border-b border-[var(--border-subtle)] last:border-0"
                  >
                    <td className="p-2.5 font-semibold tabular-nums text-[var(--text-secondary)] bg-[var(--bg-app)]/50">
                      {period}. Ders
                    </td>
                    {WEEKDAYS_TR.map((day) => {
                      const cellSlots =
                        slotGrid.get(`${day.index}-${period}`) ?? [];
                      const isIbe =
                        selectedClassObj?.ibe_days.includes(day.index) ?? false;
                      const dayLimit =
                        selectedClassObj?.daily_hours_matrix[
                          String(day.index)
                        ] ?? maxPeriods;
                      const outOfClassLimit =
                        selectedClassObj !== null && period > dayLimit;
                      const isHovered =
                        hoverTarget?.day === day.index &&
                        hoverTarget?.period === period;
                      const dragHint = getCellDragHint(
                        day.index,
                        period,
                        isIbe,
                        outOfClassLimit
                      );

                      return (
                        <td
                          key={day.index}
                          title={dragHint?.reason}
                          onDragOver={(e) => {
                            e.preventDefault();
                            void handleDragEnterCell(day.index, period);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropCell(day.index, period);
                          }}
                          className={`p-1.5 align-top border-l border-[var(--border-subtle)] h-16 transition-colors ${
                            isIbe || outOfClassLimit
                              ? "bg-[var(--bg-surface-muted)]/60"
                              : ""
                          } ${
                            isHovered
                              ? liveHasErr
                                ? "ring-2 ring-inset ring-rose-500 bg-[var(--status-err-bg)]"
                                : "ring-2 ring-inset ring-emerald-500 bg-[var(--status-ok-bg)]"
                              : dragHint
                                ? dragHint.ok
                                  ? "ring-1 ring-inset ring-emerald-500/35 bg-[var(--status-ok-bg)]/25"
                                  : "ring-1 ring-inset ring-rose-500/35 bg-[var(--status-err-bg)]/25"
                                : ""
                          }`}
                        >
                          {cellSlots.map((slot) => (
                            <div
                              key={slot.id}
                              draggable={!readonly && !slot.is_locked}
                              onClick={() => {
                                if (
                                  viewMode === "class" &&
                                  splitTeacherOpen &&
                                  slot.teachers[0]
                                ) {
                                  setSplitTeacherId(slot.teachers[0].teacher_id);
                                }
                              }}
                              onDragStart={() => setDraggedSlot(slot)}
                              onDragEnd={() => {
                                setDraggedSlot(null);
                                setHoverTarget(null);
                                setLiveIssues([]);
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                void handleToggleLock(slot);
                              }}
                              className={`rounded-lg p-1.5 border border-[var(--border-subtle)] border-l-4 text-[11px] leading-tight space-y-0.5 ${
                                slot.is_locked
                                  ? "border-l-amber-500 bg-[var(--status-warn-bg)]"
                                  : getSubjectCardClass(slot.subject_name)
                              } ${
                                !readonly && !slot.is_locked
                                  ? "cursor-grab active:cursor-grabbing"
                                  : ""
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 font-semibold text-[var(--text-primary)]">
                                <span className="truncate">
                                  {slot.subject_name}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {slot.is_night_shift && (
                                    <span className="px-1 rounded bg-[var(--accent)] text-white text-[9px]">
                                      102
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleLock(slot);
                                    }}
                                    title={
                                      slot.is_locked
                                        ? "Kilidi Aç"
                                        : "Dersi Kilitle (Pinle)"
                                    }
                                    className="opacity-70 hover:opacity-100 cursor-pointer"
                                  >
                                    {slot.is_locked ? (
                                      <Lock className="w-3 h-3 text-[var(--status-warn)]" />
                                    ) : (
                                      <Unlock className="w-3 h-3" />
                                    )}
                                  </button>
                                </div>
                              </div>
                              <div className="text-[10px] text-[var(--text-secondary)] truncate">
                                {viewMode !== "class" && `${slot.class_name} • `}
                                {slot.teachers
                                  .map((t) =>
                                    t.room_name
                                      ? `${t.teacher_name} (${t.room_name})`
                                      : t.teacher_name
                                  )
                                  .join(" / ")}
                              </div>
                            </div>
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>

        {/* Sağ Panel: Yan Yana Öğretmen Programı */}
        {viewMode === "class" && splitTeacherOpen && (
          <aside className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden flex flex-col poys-fade-in">
            <div className="p-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold">
                Öğretmen Programı (Karşılaştırma)
              </div>
              <select
                value={splitTeacherId ?? ""}
                onChange={(e) => setSplitTeacherId(Number(e.target.value))}
                className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium max-w-[230px]"
              >
                {teachers
                  .filter((t) => t.is_active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.branch})
                    </option>
                  ))}
              </select>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                    <th className="p-1.5 text-left w-10 font-semibold">S</th>
                    {WEEKDAYS_TR.map((d) => (
                      <th
                        key={d.index}
                        className="p-1.5 text-center font-semibold"
                      >
                        {d.short}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: maxPeriods }, (_, i) => i + 1).map(
                    (period) => (
                      <tr
                        key={period}
                        className="border-b border-[var(--border-subtle)] last:border-0"
                      >
                        <td className="p-1.5 font-semibold tabular-nums text-[var(--text-secondary)] bg-[var(--bg-app)]/50">
                          {period}
                        </td>
                        {WEEKDAYS_TR.map((day) => {
                          const tSlots =
                            splitTeacherGrid.get(`${day.index}-${period}`) ??
                            [];
                          const isClosed = (
                            splitTeacherObj?.closed_slots?.[
                              String(day.index)
                            ] ?? []
                          ).includes(period);
                          return (
                            <td
                              key={day.index}
                              className={`p-1 border-l border-[var(--border-subtle)] h-11 align-top ${
                                isClosed ? "bg-[var(--status-err-bg)]/45" : ""
                              }`}
                            >
                              {tSlots.length > 0 ? (
                                tSlots.map((ts) => (
                                  <div
                                    key={ts.id}
                                    className="rounded px-1 py-0.5 bg-[var(--accent-soft)] text-[var(--accent)] font-medium truncate"
                                    title={`${ts.class_name} - ${ts.subject_name}`}
                                  >
                                    {ts.class_name}
                                  </div>
                                ))
                              ) : isClosed ? (
                                <div className="text-[10px] text-[var(--status-err)] text-center font-medium">
                                  Kapalı
                                </div>
                              ) : null}
                            </td>
                          );
                        })}
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
              Soldaki sınıf programında bir derse tıklayarak o dersin
              öğretmenini burada görüntüleyebilirsiniz.
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
