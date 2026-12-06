import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  Copy,
  GraduationCap,
  Layers,
  ListFilter,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  Assignment,
  AssignmentTeacher,
  ClassRoom,
  ProgramVersion,
  Room,
  Subject,
  Teacher,
} from "../../types/definitions";
import {
  createAssignment,
  deleteAssignment,
  listAssignments,
  listClasses,
  listRooms,
  listSubjects,
  listTeachers,
} from "../../services/api";

interface AssignmentsTabProps {
  termId: number;
  selectedVersion: ProgramVersion | null;
  readonly: boolean;
}

type ViewMode = "by_class" | "by_teacher" | "all";

function getClassTargetHours(cls: ClassRoom): number {
  let total = 0;
  const ibeSet = new Set(cls.ibe_days ?? []);
  for (const [dayKey, hrs] of Object.entries(cls.daily_hours_matrix ?? {})) {
    if (!ibeSet.has(Number(dayKey))) {
      total += Number(hrs) || 0;
    }
  }
  return total;
}

function getQuickBlockPatterns(hours: number): string[] {
  if (hours <= 0) return [];
  if (hours === 1) return ["1"];
  if (hours === 2) return ["2", "1+1"];
  if (hours === 3) return ["3", "2+1"];
  if (hours === 4) return ["2+2", "4", "2+1+1"];
  if (hours === 5) return ["2+2+1", "3+2", "5"];
  if (hours === 6) return ["2+2+2", "3+3", "4+2"];
  if (hours === 8) return ["4+4", "2+2+2+2", "8"];
  if (hours === 10) return ["5+5", "4+4+2", "10"];
  if (hours === 12) return ["6+6", "4+4+4", "12"];
  const twos = Array(Math.floor(hours / 2)).fill("2");
  if (hours % 2 === 1) twos.push("1");
  return [twos.join("+"), String(hours)];
}

function isBranchCompatible(subjectName: string, teacherBranch: string): boolean {
  const s = subjectName.trim().toLocaleLowerCase("tr");
  const b = teacherBranch.trim().toLocaleLowerCase("tr");
  if (!s || !b) return false;
  if (s.includes(b) || b.includes(s)) return true;
  const words = b.split(/[\s,/()-]+/).filter((w) => w.length >= 4);
  return words.some((w) => s.includes(w));
}

export function AssignmentsTab({
  termId,
  selectedVersion,
  readonly,
}: AssignmentsTabProps) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Görünüm modu ve seçimler
  const [viewMode, setViewMode] = useState<ViewMode>("by_class");
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState<number | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [allSearch, setAllSearch] = useState("");
  const [allClassFilter, setAllClassFilter] = useState<number | "all">("all");
  const [allTeacherFilter, setAllTeacherFilter] = useState<number | "all">("all");

  // Hızlı atama formu
  const [targetClassIds, setTargetClassIds] = useState<number[]>([]);
  const [multiClassOpen, setMultiClassOpen] = useState(false);
  const [subjectId, setSubjectId] = useState<number | "">("");
  const [weeklyHours, setWeeklyHours] = useState(2);
  const [blockPattern, setBlockPattern] = useState("2");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [groups, setGroups] = useState<AssignmentTeacher[]>([
    { teacher_id: 0, room_id: null, group_label: "Grup 1" },
  ]);

  const loadData = useCallback(async () => {
    const [c, s, t, r] = await Promise.all([
      listClasses(termId),
      listSubjects(termId),
      listTeachers(termId),
      listRooms(termId),
    ]);
    setClasses(c);
    setSubjects(s);
    const activeTeachers = t.filter((tc) => tc.is_active);
    setTeachers(activeTeachers);
    setRooms(r);

    if (c.length > 0) {
      setSelectedClassId((prev) =>
        prev && c.some((item) => item.id === prev) ? prev : c[0].id
      );
    } else {
      setSelectedClassId(null);
    }

    if (activeTeachers.length > 0) {
      setSelectedTeacherId((prev) =>
        prev && activeTeachers.some((item) => item.id === prev)
          ? prev
          : activeTeachers[0].id
      );
    } else {
      setSelectedTeacherId(null);
    }

    if (selectedVersion) {
      const a = await listAssignments(termId, selectedVersion.id);
      setAssignments(a);
    } else {
      setAssignments([]);
    }
  }, [termId, selectedVersion]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Seçili sınıf değiştiğinde hedef sınıf listesini senkronize et
  useEffect(() => {
    if (selectedClassId && !multiClassOpen) {
      setTargetClassIds([selectedClassId]);
    }
  }, [selectedClassId, multiClassOpen]);

  // Öğretmen başına haftalık yük hesabı
  const teacherLoadMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const a of assignments) {
      for (const at of a.teachers) {
        map.set(at.teacher_id, (map.get(at.teacher_id) ?? 0) + a.weekly_hours);
      }
    }
    return map;
  }, [assignments]);

  // Sınıf başına atanan toplam saat hesabı
  const classAssignedMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const a of assignments) {
      map.set(a.class_id, (map.get(a.class_id) ?? 0) + a.weekly_hours);
    }
    return map;
  }, [assignments]);

  const totalWeeklyHours = useMemo(
    () => assignments.reduce((sum, a) => sum + a.weekly_hours, 0),
    [assignments]
  );

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === Number(subjectId)) ?? null,
    [subjects, subjectId]
  );

  // Öğretmenleri branş uyumu ve arama metnine göre grupla
  const { compatibleTeachers, otherTeachers } = useMemo(() => {
    const q = teacherSearch.trim().toLocaleLowerCase("tr");
    const filtered = teachers.filter((t) => {
      if (!q) return true;
      return (
        t.full_name.toLocaleLowerCase("tr").includes(q) ||
        t.branch.toLocaleLowerCase("tr").includes(q)
      );
    });
    const compat: Teacher[] = [];
    const others: Teacher[] = [];
    for (const t of filtered) {
      if (
        selectedSubject &&
        isBranchCompatible(selectedSubject.name, t.branch)
      ) {
        compat.push(t);
      } else {
        others.push(t);
      }
    }
    return { compatibleTeachers: compat, otherTeachers: others };
  }, [teachers, teacherSearch, selectedSubject]);

  const handleSubjectChange = (sid: number | "") => {
    setSubjectId(sid);
    if (!sid) return;
    const subj = subjects.find((s) => s.id === sid);
    if (subj) {
      setWeeklyHours(subj.weekly_hours);
      setBlockPattern(subj.default_block_pattern);
    }
  };

  const handleAddGroup = () => {
    setGroups((prev) => [
      ...prev,
      {
        teacher_id: 0,
        room_id: null,
        group_label: `Grup ${prev.length + 1}`,
      },
    ]);
  };

  const toggleTargetClass = (cid: number) => {
    setTargetClassIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedVersion || !subjectId) return;
    const classIdsToAssign =
      targetClassIds.length > 0
        ? targetClassIds
        : selectedClassId
          ? [selectedClassId]
          : [];
    const validGroups = groups.filter((g) => g.teacher_id > 0);
    if (classIdsToAssign.length === 0 || validGroups.length === 0) return;

    setSaving(true);
    try {
      await Promise.all(
        classIdsToAssign.map((cid) =>
          createAssignment({
            term_id: termId,
            program_version_id: selectedVersion.id,
            class_id: cid,
            subject_id: Number(subjectId),
            weekly_hours: weeklyHours,
            block_pattern: blockPattern.trim() || String(weeklyHours),
            group_count: validGroups.length,
            teachers: validGroups,
          })
        )
      );
      setMessage(
        classIdsToAssign.length > 1
          ? `${classIdsToAssign.length} şube için atama başarıyla kaydedildi.`
          : "Ders ataması başarıyla kaydedildi."
      );
      setMultiClassOpen(false);
      if (selectedClassId) {
        setTargetClassIds([selectedClassId]);
      }
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyAssignmentToForm = (a: Assignment) => {
    setSubjectId(a.subject_id);
    setWeeklyHours(a.weekly_hours);
    setBlockPattern(a.block_pattern);
    setGroups(
      a.teachers.length > 0
        ? a.teachers.map((t) => ({ ...t }))
        : [{ teacher_id: 0, room_id: null, group_label: "Grup 1" }]
    );
    if (viewMode === "by_teacher") {
      setViewMode("by_class");
    }
    setMessage(
      "Atama şablona kopyalandı. Şubeyi seçip 'Atamayı Kaydet' butonuna basabilirsiniz."
    );
  };

  const filteredSidebarClasses = useMemo(() => {
    const q = sidebarSearch.trim().toLocaleLowerCase("tr");
    if (!q) return classes;
    return classes.filter((c) => c.name.toLocaleLowerCase("tr").includes(q));
  }, [classes, sidebarSearch]);

  const filteredSidebarTeachers = useMemo(() => {
    const q = sidebarSearch.trim().toLocaleLowerCase("tr");
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.full_name.toLocaleLowerCase("tr").includes(q) ||
        t.branch.toLocaleLowerCase("tr").includes(q)
    );
  }, [teachers, sidebarSearch]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId]
  );
  const selectedClassAssignments = useMemo(
    () => assignments.filter((a) => a.class_id === selectedClassId),
    [assignments, selectedClassId]
  );

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) ?? null,
    [teachers, selectedTeacherId]
  );
  const selectedTeacherAssignments = useMemo(() => {
    if (!selectedTeacherId) return [];
    return assignments.filter((a) =>
      a.teachers.some((at) => at.teacher_id === selectedTeacherId)
    );
  }, [assignments, selectedTeacherId]);

  const filteredAllAssignments = useMemo(() => {
    const q = allSearch.trim().toLocaleLowerCase("tr");
    return assignments.filter((a) => {
      if (allClassFilter !== "all" && a.class_id !== allClassFilter)
        return false;
      if (
        allTeacherFilter !== "all" &&
        !a.teachers.some((at) => at.teacher_id === allTeacherFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const clsName =
        classes.find((c) => c.id === a.class_id)?.name.toLocaleLowerCase("tr") ??
        "";
      const subjName =
        subjects
          .find((s) => s.id === a.subject_id)
          ?.name.toLocaleLowerCase("tr") ?? "";
      const teacherNames = a.teachers
        .map(
          (at) =>
            teachers
              .find((t) => t.id === at.teacher_id)
              ?.full_name.toLocaleLowerCase("tr") ?? ""
        )
        .join(" ");
      return (
        clsName.includes(q) ||
        subjName.includes(q) ||
        teacherNames.includes(q)
      );
    });
  }, [
    assignments,
    allSearch,
    allClassFilter,
    allTeacherFilter,
    classes,
    subjects,
    teachers,
  ]);

  if (!selectedVersion) {
    return (
      <div className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm text-[var(--text-secondary)]">
        Atama yapabilmek için önce bir Program Sürümü seçiniz.
      </div>
    );
  }

  const quickPatterns = getQuickBlockPatterns(weeklyHours);

  const renderAssignmentForm = (compactForClass: boolean) => {
    if (readonly) return null;
    return (
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>
              {compactForClass && selectedClass && !multiClassOpen
                ? `${selectedClass.name} için Hızlı Ders Atama`
                : "Hızlı Ders & Öğretmen Atama"}
            </span>
          </div>
          {classes.length > 1 && (
            <button
              type="button"
              onClick={() => setMultiClassOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                multiClassOpen
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Layers className="w-3 h-3" />
              {multiClassOpen
                ? `Çoklu Şube (${targetClassIds.length} seçili)`
                : "Birden Fazla Şubeye Ata"}
            </button>
          )}
        </div>

        {/* Çoklu Şube Seçici Haplar */}
        {multiClassOpen ? (
          <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Atama yapılacak şubeleri seçin:</span>
              <button
                type="button"
                onClick={() =>
                  setTargetClassIds(
                    targetClassIds.length === classes.length
                      ? []
                      : classes.map((c) => c.id)
                  )
                }
                className="text-[var(--accent)] hover:underline cursor-pointer"
              >
                {targetClassIds.length === classes.length
                  ? "Tümünü Kaldır"
                  : "Tümünü Seç"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {classes.map((c) => {
                const selected = targetClassIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleTargetClass(c.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" />}
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          !compactForClass && (
            <div>
              <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                Şube
              </label>
              <select
                required
                value={targetClassIds[0] ?? ""}
                onChange={(e) =>
                  setTargetClassIds(
                    e.target.value ? [Number(e.target.value)] : []
                  )
                }
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="">Sınıf Seçin...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )
        )}

        {/* Ders, Saat ve Blok */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-6">
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Ders
            </label>
            <select
              required
              value={subjectId}
              onChange={(e) =>
                handleSubjectChange(
                  e.target.value ? Number(e.target.value) : ""
                )
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="">Ders Seçin...</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.short_code}) • {s.weekly_hours}s
                  {s.is_workshop_group ? " [Atölye Grup]" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Haftalık Saat
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
              Blok Kalıbı
            </label>
            <input
              type="text"
              value={blockPattern}
              onChange={(e) => setBlockPattern(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              placeholder="Örn: 2+2"
            />
          </div>
        </div>

        {/* Hızlı Blok Kalıpları + Atölye Grup Bilgisi */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-secondary)]">
              Hızlı blok:
            </span>
            {quickPatterns.map((pat) => (
              <button
                key={pat}
                type="button"
                onClick={() => setBlockPattern(pat)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium tabular-nums cursor-pointer transition-colors ${
                  blockPattern === pat
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {pat}
              </button>
            ))}
          </div>
          {selectedSubject?.is_workshop_group && (
            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium">
              Atölye Grup Dersi
            </span>
          )}
        </div>

        {/* Öğretmen ve Atölye Grupları */}
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Öğretmen & Derslik / Atölye
            </span>
            <div className="relative w-48">
              <Search className="w-3 h-3 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Öğretmen / branş süz..."
                className="w-full pl-7 pr-6 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px]"
              />
              {teacherSearch && (
                <button
                  type="button"
                  onClick={() => setTeacherSearch("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {groups.map((grp, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
            >
              <input
                type="text"
                value={grp.group_label}
                onChange={(e) => {
                  const next = [...groups];
                  next[idx] = { ...next[idx], group_label: e.target.value };
                  setGroups(next);
                }}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                placeholder="Grup"
              />
              <select
                required
                value={grp.teacher_id || ""}
                onChange={(e) => {
                  const next = [...groups];
                  next[idx] = {
                    ...next[idx],
                    teacher_id: Number(e.target.value),
                  };
                  setGroups(next);
                }}
                className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="">Öğretmen Seçin...</option>
                {compatibleTeachers.length > 0 && (
                  <optgroup label="Dersle Uyumlu Branşlar">
                    {compatibleTeachers.map((t) => {
                      const load = teacherLoadMap.get(t.id) ?? 0;
                      const cap = t.salary_hours + t.max_ekders;
                      return (
                        <option key={t.id} value={t.id}>
                          {t.full_name} • {t.branch} ({load}/{cap}s)
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                <optgroup
                  label={
                    compatibleTeachers.length > 0
                      ? "Diğer Öğretmenler"
                      : "Tüm Aktif Öğretmenler"
                  }
                >
                  {otherTeachers.map((t) => {
                    const load = teacherLoadMap.get(t.id) ?? 0;
                    const cap = t.salary_hours + t.max_ekders;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.full_name} • {t.branch} ({load}/{cap}s)
                      </option>
                    );
                  })}
                </optgroup>
              </select>
              <select
                value={grp.room_id ?? ""}
                onChange={(e) => {
                  const next = [...groups];
                  next[idx] = {
                    ...next[idx],
                    room_id: e.target.value ? Number(e.target.value) : null,
                  };
                  setGroups(next);
                }}
                className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="">Derslik / Atölye (Opsiyonel)</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.room_type})
                  </option>
                ))}
              </select>
              <div className="sm:col-span-1 flex justify-end">
                {groups.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setGroups(groups.filter((_, i) => i !== idx))
                    }
                    aria-label="Grubu kaldır"
                    className="p-1.5 rounded-md text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={handleAddGroup}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Grup / Öğretmen Ekle
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium shadow-[var(--shadow-xs)] cursor-pointer disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {multiClassOpen && targetClassIds.length > 1
              ? `${targetClassIds.length} Şubeye Kaydet`
              : "Atamayı Kaydet"}
          </button>
        </div>
      </form>
    );
  };

  const renderAssignmentRows = (
    list: Assignment[],
    options: { showClass?: boolean } = {}
  ) => {
    if (list.length === 0) {
      return (
        <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
          Bu görünümde henüz ders ataması bulunmuyor.
        </div>
      );
    }
    return (
      <div className="overflow-x-auto max-h-[56vh] overflow-y-auto">
        <table className="w-full text-sm text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
            <tr className="text-xs text-[var(--text-secondary)]">
              {options.showClass && (
                <th className="py-2.5 pl-4 pr-3 font-semibold">Sınıf</th>
              )}
              <th
                className={`py-2.5 pr-3 font-semibold ${
                  options.showClass ? "px-3" : "pl-4"
                }`}
              >
                Ders
              </th>
              <th className="py-2.5 px-3 font-semibold">Saat / Blok</th>
              <th className="py-2.5 px-3 font-semibold">
                Öğretmen & Atölyeler
              </th>
              <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                İşlem
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {list.map((a) => {
              const cls = classes.find((c) => c.id === a.class_id);
              const subj = subjects.find((s) => s.id === a.subject_id);
              return (
                <tr
                  key={a.id}
                  className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                >
                  {options.showClass && (
                    <td className="py-2.5 pl-4 pr-3 font-medium whitespace-nowrap">
                      {cls?.name ?? a.class_id}
                    </td>
                  )}
                  <td
                    className={`py-2.5 pr-3 font-medium ${
                      options.showClass ? "px-3" : "pl-4"
                    }`}
                  >
                    <span>{subj?.name ?? a.subject_id}</span>
                    {subj?.is_workshop_group && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px]">
                        Grup
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-xs tabular-nums whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-muted)] font-medium">
                      {a.weekly_hours}s ({a.block_pattern})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-xs space-y-0.5">
                    {a.teachers.map((at, idx) => {
                      const t = teachers.find((x) => x.id === at.teacher_id);
                      const r = rooms.find((x) => x.id === at.room_id);
                      return (
                        <div key={idx}>
                          {a.teachers.length > 1 && (
                            <span className="font-medium text-[var(--text-secondary)]">
                              {at.group_label}:{" "}
                            </span>
                          )}
                          <span className="font-medium">
                            {t?.full_name ?? `#${at.teacher_id}`}
                          </span>
                          {r ? (
                            <span className="text-[var(--text-secondary)]">
                              {" "}
                              ({r.name})
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </td>
                  <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap space-x-1">
                    {!readonly && (
                      <button
                        type="button"
                        onClick={() => handleCopyAssignmentToForm(a)}
                        title="Bu atamayı şablona kopyala"
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {!readonly && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteAssignment(a.id);
                          await loadData();
                        }}
                        aria-label="Atamayı sil"
                        className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {message && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-500/20 bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm flex items-center justify-between gap-2 poys-fade-in">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Mesajı kapat"
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        {/* Üst Başlık ve Görünüm Modu Seçici */}
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-display font-semibold">
                  Ders ve MTAL Grup Atamaları
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
                  {selectedVersion.name}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                  {assignments.length} atama • {totalWeeklyHours} saat
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Sınıf veya öğretmen seçerek hızlıca ders atayın, şablonları
                kopyalayın veya çoklu şubeye tek seferde dağıtın.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-lg bg-[var(--bg-surface-muted)] p-1 gap-1">
            {(
              [
                { key: "by_class", label: "Sınıf Bazlı", icon: GraduationCap },
                { key: "by_teacher", label: "Öğretmen Bazlı", icon: Users },
                { key: "all", label: "Tüm Liste", icon: ListFilter },
              ] as { key: ViewMode; label: string; icon: typeof Users }[]
            ).map((m) => {
              const Icon = m.icon;
              const active = viewMode === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    setViewMode(m.key);
                    setSidebarSearch("");
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Görünüm 1: Sınıf Bazlı */}
        {viewMode === "by_class" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
            {/* Sol Şube Listesi */}
            <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-app)]/50 flex flex-col">
              <div className="p-3 border-b border-[var(--border-subtle)]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={sidebarSearch}
                    onChange={(e) => setSidebarSearch(e.target.value)}
                    placeholder="Şube ara..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto max-h-[60vh] p-2 space-y-1">
                {filteredSidebarClasses.length === 0 ? (
                  <p className="p-4 text-xs text-[var(--text-secondary)] text-center">
                    Şube bulunamadı.
                  </p>
                ) : (
                  filteredSidebarClasses.map((c) => {
                    const assigned = classAssignedMap.get(c.id) ?? 0;
                    const target = getClassTargetHours(c);
                    const pct =
                      target > 0
                        ? Math.min(100, Math.round((assigned / target) * 100))
                        : 0;
                    const isSelected = selectedClassId === c.id;
                    const statusColor =
                      target > 0 && assigned === target
                        ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                        : target > 0 && assigned > target
                          ? "bg-[var(--status-err-bg)] text-[var(--status-err)]"
                          : "bg-[var(--status-warn-bg)] text-[var(--status-warn)]";
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClassId(c.id);
                          setMultiClassOpen(false);
                        }}
                        className={`w-full text-left p-2.5 rounded-lg transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-[var(--bg-surface)] border-[var(--accent)] shadow-[var(--shadow-xs)]"
                            : "border-transparent hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-xs truncate">
                            {c.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums ${statusColor}`}
                          >
                            {assigned}/{target}s
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              assigned > target
                                ? "bg-[var(--status-err)]"
                                : assigned === target && target > 0
                                  ? "bg-[var(--status-ok)]"
                                  : "bg-[var(--accent)]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Sağ İçerik: Seçili Şube Atama Formu ve Listesi */}
            <div className="lg:col-span-8 xl:col-span-9 p-5 space-y-4">
              {selectedClass ? (
                <>
                  {renderAssignmentForm(true)}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        {selectedClass.name} — Atanan Dersler (
                        {selectedClassAssignments.length})
                      </span>
                      <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                        Toplam:{" "}
                        <strong>
                          {classAssignedMap.get(selectedClass.id) ?? 0}
                        </strong>{" "}
                        / {getClassTargetHours(selectedClass)} saat
                      </span>
                    </div>
                    {renderAssignmentRows(selectedClassAssignments)}
                  </div>
                </>
              ) : (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  Atama yapmak için önce Sınıflar & Dersler sekmesinden şube
                  ekleyiniz.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Görünüm 2: Öğretmen Bazlı */}
        {viewMode === "by_teacher" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[460px]">
            <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-app)]/50 flex flex-col">
              <div className="p-3 border-b border-[var(--border-subtle)]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={sidebarSearch}
                    onChange={(e) => setSidebarSearch(e.target.value)}
                    placeholder="Öğretmen veya branş ara..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto max-h-[60vh] p-2 space-y-1">
                {filteredSidebarTeachers.length === 0 ? (
                  <p className="p-4 text-xs text-[var(--text-secondary)] text-center">
                    Öğretmen bulunamadı.
                  </p>
                ) : (
                  filteredSidebarTeachers.map((t) => {
                    const load = teacherLoadMap.get(t.id) ?? 0;
                    const cap = t.salary_hours + t.max_ekders;
                    const isSelected = selectedTeacherId === t.id;
                    const loadColor =
                      load > cap
                        ? "bg-[var(--status-err-bg)] text-[var(--status-err)]"
                        : load > 0
                          ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                          : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]";
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTeacherId(t.id)}
                        className={`w-full text-left p-2.5 rounded-lg transition-all cursor-pointer border ${
                          isSelected
                            ? "bg-[var(--bg-surface)] border-[var(--accent)] shadow-[var(--shadow-xs)]"
                            : "border-transparent hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-xs truncate">
                            {t.full_name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums ${loadColor}`}
                          >
                            {load}/{cap}s
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {t.branch}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-8 xl:col-span-9 p-5 space-y-4">
              {selectedTeacher ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-display font-semibold">
                        {selectedTeacher.full_name}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {selectedTeacher.branch} • Maaş:{" "}
                        {selectedTeacher.salary_hours}s / Max Ek Ders:{" "}
                        {selectedTeacher.max_ekders}s
                      </div>
                    </div>
                    <div className="px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold tabular-nums">
                      Atanan Toplam: {teacherLoadMap.get(selectedTeacher.id) ?? 0}{" "}
                      saat
                    </div>
                  </div>
                  {renderAssignmentRows(selectedTeacherAssignments, {
                    showClass: true,
                  })}
                </div>
              ) : (
                <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
                  Aktif öğretmen bulunamadı.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Görünüm 3: Tüm Liste */}
        {viewMode === "all" && (
          <div className="p-5 space-y-4">
            {renderAssignmentForm(false)}

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={allSearch}
                  onChange={(e) => setAllSearch(e.target.value)}
                  placeholder="Şube, ders veya öğretmen ara..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                />
              </div>
              <select
                value={allClassFilter}
                onChange={(e) =>
                  setAllClassFilter(
                    e.target.value === "all" ? "all" : Number(e.target.value)
                  )
                }
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <option value="all">Tüm Şubeler</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={allTeacherFilter}
                onChange={(e) =>
                  setAllTeacherFilter(
                    e.target.value === "all" ? "all" : Number(e.target.value)
                  )
                }
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <option value="all">Tüm Öğretmenler</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
              {renderAssignmentRows(filteredAllAssignments, {
                showClass: true,
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
