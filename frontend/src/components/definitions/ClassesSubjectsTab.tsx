import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  GraduationCap,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  Building,
  ClassRoom,
  Department,
  Subject,
} from "../../types/definitions";
import {
  createClass,
  createSubject,
  deleteClass,
  deleteSubject,
  getImportTemplateUrl,
  importExcel,
  listBuildings,
  listClasses,
  listDepartments,
  listSubjects,
} from "../../services/api";
import { WEEKDAYS_TR } from "../../utils/date";

interface ClassesSubjectsTabProps {
  termId: number;
  readonly: boolean;
}

type ClassFilter = "all" | "full_day" | "ibe";
type SubjectFilter = "all" | "workshop_group" | "normal" | "lab_workshop";

function sumClassHours(cls: ClassRoom): number {
  const ibeSet = new Set(cls.ibe_days ?? []);
  let total = 0;
  for (const [k, v] of Object.entries(cls.daily_hours_matrix ?? {})) {
    if (!ibeSet.has(Number(k))) {
      total += Number(v) || 0;
    }
  }
  return total;
}

export function ClassesSubjectsTab({
  termId,
  readonly,
}: ClassesSubjectsTabProps) {
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  // Açılır/kapanır formlar
  const [showClassForm, setShowClassForm] = useState(false);
  const [showSubjectForm, setShowSubjectForm] = useState(false);

  // Arama & filtreler
  const [classSearch, setClassSearch] = useState("");
  const [classFilter, setClassFilter] = useState<ClassFilter>("all");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>("all");

  // Yeni sınıf formu state
  const [clsName, setClsName] = useState("");
  const [clsBuilding, setClsBuilding] = useState("Ana Bina");
  const [gradeLevel, setGradeLevel] = useState(10);
  const [shift, setShift] = useState<ClassRoom["shift"]>("Tam Gün");
  const [deptId, setDeptId] = useState<number | "">("");
  const [matrix, setMatrix] = useState<Record<string, number>>({
    "0": 8,
    "1": 8,
    "2": 12,
    "3": 8,
    "4": 8,
  });
  const [ibeDays, setIbeDays] = useState<number[]>([]);

  // Yeni ders formu state
  const [subjName, setSubjName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [weeklyHours, setWeeklyHours] = useState(4);
  const [blockPattern, setBlockPattern] = useState("2+2");
  const [isWorkshop, setIsWorkshop] = useState(false);
  const [reqRoomType, setReqRoomType] =
    useState<Subject["required_room_type"]>("Normal");

  const loadData = useCallback(async () => {
    const [c, s, d, b] = await Promise.all([
      listClasses(termId),
      listSubjects(termId),
      listDepartments(termId),
      listBuildings(termId),
    ]);
    setClasses(c);
    setSubjects(s);
    setDepartments(d);
    setBuildings(b);
    if (c.length === 0) setShowClassForm(true);
    if (s.length === 0) setShowSubjectForm(true);
  }, [termId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const applyClassPreset = (preset: "standard" | "mtal" | "ibe12") => {
    if (preset === "standard") {
      setMatrix({ "0": 8, "1": 8, "2": 8, "3": 8, "4": 8 });
      setIbeDays([]);
    } else if (preset === "mtal") {
      setMatrix({ "0": 8, "1": 8, "2": 12, "3": 8, "4": 8 });
      setIbeDays([]);
    } else {
      setMatrix({ "0": 8, "1": 8, "2": 0, "3": 0, "4": 0 });
      setIbeDays([2, 3, 4]);
    }
  };

  const handleAddClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!clsName.trim()) return;
    await createClass({
      term_id: termId,
      name: clsName.trim(),
      building: clsBuilding || "Ana Bina",
      grade_level: gradeLevel,
      shift,
      department_id: deptId ? Number(deptId) : null,
      homeroom_teacher_id: null,
      daily_hours_matrix: matrix,
      ibe_days: ibeDays,
    });
    setClsName("");
    setIbeDays([]);
    setMessage("Yeni sınıf başarıyla eklendi.");
    await loadData();
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjName.trim() || !shortCode.trim()) return;
    await createSubject({
      term_id: termId,
      name: subjName.trim(),
      short_code: shortCode.trim().toUpperCase(),
      weekly_hours: weeklyHours,
      default_block_pattern: blockPattern.trim() || "2",
      is_workshop_group: isWorkshop,
      required_room_type: reqRoomType,
    });
    setSubjName("");
    setShortCode("");
    setMessage("Yeni ders başarıyla eklendi.");
    await loadData();
  };

  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await importExcel("classes", termId, file);
    setMessage(
      `Sınıf Excel içe aktarımı: ${res.created} eklendi, ${res.skipped} atlandı.`
    );
    e.target.value = "";
    await loadData();
  };

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLocaleLowerCase("tr");
    return classes.filter((c) => {
      if (classFilter === "full_day" && c.shift !== "Tam Gün") return false;
      if (classFilter === "ibe" && (c.ibe_days?.length ?? 0) === 0)
        return false;
      if (!q) return true;
      return (
        c.name.toLocaleLowerCase("tr").includes(q) ||
        (c.building || "").toLocaleLowerCase("tr").includes(q)
      );
    });
  }, [classes, classSearch, classFilter]);

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLocaleLowerCase("tr");
    return subjects.filter((s) => {
      if (subjectFilter === "workshop_group" && !s.is_workshop_group)
        return false;
      if (subjectFilter === "normal" && s.required_room_type !== "Normal")
        return false;
      if (
        subjectFilter === "lab_workshop" &&
        s.required_room_type !== "Atölye" &&
        s.required_room_type !== "Laboratuvar"
      )
        return false;
      if (!q) return true;
      return (
        s.name.toLocaleLowerCase("tr").includes(q) ||
        s.short_code.toLocaleLowerCase("tr").includes(q)
      );
    });
  }, [subjects, subjectSearch, subjectFilter]);

  return (
    <div className="space-y-6">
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

      {/* Sınıflar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-display font-semibold">
                    Sınıflar ve Günlük Ders / Staj Matrisi
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                    {classes.length} Şube
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Şubelerin bina konumunu, günlük ders saatlerini ve 12. sınıf
                  İBE/staj günlerini belirleyin.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!readonly && (
                <button
                  type="button"
                  onClick={() => setShowClassForm((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    showClassForm
                      ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Sınıf</span>
                  {showClassForm ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <a
                href={getImportTemplateUrl("classes")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Excel Şablonu
              </a>
              {!readonly && (
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Excel İçe Aktar</span>
                  <input
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    onChange={handleExcelUpload}
                  />
                </label>
              )}
            </div>
          </div>

          {!readonly && showClassForm && (
            <form
              onSubmit={handleAddClass}
              className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] space-y-3 poys-fade-in"
            >
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Şube (Örn: 10-Bilişim-A)"
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                />
                <select
                  value={clsBuilding}
                  onChange={(e) => setClsBuilding(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                  title="Bina / Blok"
                >
                  {(buildings.length > 0
                    ? buildings.map((b) => b.name)
                    : ["Ana Bina", "A Blok Atölye", "B Blok Atölye"]
                  ).map((bName) => (
                    <option key={bName} value={bName}>
                      {bName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={gradeLevel}
                  onChange={(e) => setGradeLevel(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  title="Sınıf Düzeyi"
                />
                <select
                  value={shift}
                  onChange={(e) =>
                    setShift(e.target.value as ClassRoom["shift"])
                  }
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                >
                  <option value="Tam Gün">Tam Gün</option>
                  <option value="Sabahçı">Sabahçı</option>
                  <option value="Öğlenci">Öğlenci</option>
                </select>
                <select
                  value={deptId}
                  onChange={(e) =>
                    setDeptId(e.target.value ? Number(e.target.value) : "")
                  }
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                >
                  <option value="">Alan Yok (Kültür)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Hızlı saat şablonu:
                </span>
                <button
                  type="button"
                  onClick={() => applyClassPreset("standard")}
                  className="px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  Standart 8s (40s)
                </button>
                <button
                  type="button"
                  onClick={() => applyClassPreset("mtal")}
                  className="px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  MTAL (8-8-12-8-8)
                </button>
                <button
                  type="button"
                  onClick={() => applyClassPreset("ibe12")}
                  className="px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  12. Sınıf İBE (Pzt-Sal 8s)
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Günlük Ders Saatleri:
                </span>
                {WEEKDAYS_TR.map((d) => (
                  <label key={d.index} className="flex items-center gap-1">
                    <span>{d.short}:</span>
                    <input
                      type="number"
                      min={0}
                      max={14}
                      value={matrix[String(d.index)] ?? 8}
                      onChange={(e) =>
                        setMatrix({
                          ...matrix,
                          [String(d.index)]: Number(e.target.value),
                        })
                      }
                      className="w-12 px-1.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] tabular-nums"
                    />
                  </label>
                ))}
                <span className="font-medium text-[var(--text-secondary)] ml-2">
                  İBE / Staj Günleri:
                </span>
                {WEEKDAYS_TR.map((d) => (
                  <label
                    key={d.index}
                    className="flex items-center gap-1 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={ibeDays.includes(d.index)}
                      onChange={() =>
                        setIbeDays((prev) =>
                          prev.includes(d.index)
                            ? prev.filter((x) => x !== d.index)
                            : [...prev, d.index]
                        )
                      }
                    />
                    {d.short}
                  </label>
                ))}
                <button
                  type="submit"
                  className="ml-auto inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Sınıf Ekle
                </button>
              </div>
            </form>
          )}

          {/* Sınıf Arama ve Filtreler */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={classSearch}
                onChange={(e) => setClassSearch(e.target.value)}
                placeholder="Şube veya bina ara..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "Tümü" },
                  { key: "full_day", label: "Tam Gün" },
                  { key: "ibe", label: "İBE / Stajlı" },
                ] as { key: ClassFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setClassFilter(f.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    classFilter === f.key
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[45vh] overflow-y-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Şube</th>
                <th className="py-2.5 px-3 font-semibold">Bina / Blok</th>
                <th className="py-2.5 px-3 font-semibold">Devre</th>
                <th className="py-2.5 px-3 font-semibold">Haftalık / Günlük</th>
                <th className="py-2.5 px-3 font-semibold">İBE / Staj</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                  Sil
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredClasses.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-xs text-[var(--text-secondary)]"
                  >
                    Gösterilecek şube bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredClasses.map((c) => {
                  const totalH = sumClassHours(c);
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-medium">{c.name}</td>
                      <td className="py-2.5 px-3 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                          {c.building || "Ana Bina"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs">{c.shift}</td>
                      <td className="py-2.5 px-3 text-xs tabular-nums">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] font-semibold mr-2">
                          {totalH}s
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {WEEKDAYS_TR.map(
                            (d) =>
                              `${d.short}:${
                                c.daily_hours_matrix[String(d.index)] ?? 0
                              }`
                          ).join(" • ")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        {c.ibe_days.length > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-bg)] text-[var(--status-warn)] font-medium">
                            {c.ibe_days
                              .map(
                                (i) =>
                                  WEEKDAYS_TR.find((d) => d.index === i)?.short
                              )
                              .join(", ")}
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">
                            Yok
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        {!readonly && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteClass(c.id);
                              await loadData();
                            }}
                            aria-label={`${c.name} şubesini sil`}
                            className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dersler */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-display font-semibold">
                    Dersler
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                    {subjects.length} Ders
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Haftalık saat, varsayılan blok dağılımı ve oda/atölye
                  gereksinimlerini tanımlayın.
                </p>
              </div>
            </div>

            {!readonly && (
              <button
                type="button"
                onClick={() => setShowSubjectForm((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  showSubjectForm
                    ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Ders</span>
                {showSubjectForm ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {!readonly && showSubjectForm && (
            <form
              onSubmit={handleAddSubject}
              className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end poys-fade-in"
            >
              <input
                type="text"
                required
                placeholder="Ders Adı"
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              />
              <input
                type="text"
                required
                placeholder="Kısa Kod (MAT)"
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(Number(e.target.value))}
                  className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  title="Haftalık Saat"
                />
                <input
                  type="text"
                  value={blockPattern}
                  onChange={(e) => setBlockPattern(e.target.value)}
                  className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                  title="Blok Dağılımı (2+2)"
                />
              </div>
              <select
                value={reqRoomType}
                onChange={(e) =>
                  setReqRoomType(
                    e.target.value as Subject["required_room_type"]
                  )
                }
                className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="Normal">Normal</option>
                <option value="Atölye">Atölye</option>
                <option value="Laboratuvar">Laboratuvar</option>
                <option value="Spor Salonu">Spor Salonu</option>
              </select>
              <div className="flex items-center gap-2">
                <label className="text-xs flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWorkshop}
                    onChange={(e) => setIsWorkshop(e.target.checked)}
                  />
                  Grup
                </label>
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Ekle
                </button>
              </div>
            </form>
          )}

          {/* Ders Arama ve Filtreler */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                placeholder="Ders adı veya kod ara..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "Tümü" },
                  { key: "workshop_group", label: "Atölye Grup" },
                  { key: "normal", label: "Normal" },
                  { key: "lab_workshop", label: "Atölye / Lab" },
                ] as { key: SubjectFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setSubjectFilter(f.key)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    subjectFilter === f.key
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[45vh] overflow-y-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-5 pr-3 font-semibold">Ders</th>
                <th className="py-2.5 px-3 font-semibold">Kod</th>
                <th className="py-2.5 px-3 font-semibold">Saat / Blok</th>
                <th className="py-2.5 px-3 font-semibold">Oda Türü</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                  Sil
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredSubjects.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-[var(--text-secondary)]"
                  >
                    Gösterilecek ders bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredSubjects.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                  >
                    <td className="py-2.5 pl-5 pr-3 font-medium">
                      {s.name}{" "}
                      {s.is_workshop_group && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px]">
                          Atölye Grup
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface-muted)] font-mono font-semibold">
                        {s.short_code}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-xs tabular-nums">
                      {s.weekly_hours}s ({s.default_block_pattern})
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                        {s.required_room_type}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      {!readonly && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteSubject(s.id);
                            await loadData();
                          }}
                          aria-label={`${s.name} dersini sil`}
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
