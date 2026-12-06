import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Plus, Trash2, Upload } from "lucide-react";
import type { Building, ClassRoom, Department, Subject } from "../../types/definitions";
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

export function ClassesSubjectsTab({
  termId,
  readonly,
}: ClassesSubjectsTabProps) {
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [message, setMessage] = useState<string | null>(null);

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

  const [subjName, setSubjName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [weeklyHours, setWeeklyHours] = useState(4);
  const [blockPattern, setBlockPattern] = useState("2+2");
  const [isWorkshop, setIsWorkshop] = useState(false);
  const [reqRoomType, setReqRoomType] =
    useState<Subject["required_room_type"]>("Normal");

  const loadData = async () => {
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
  };

  useEffect(() => {
    void loadData();
  }, [termId]);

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

  return (
    <div className="space-y-6">
      {message && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {message}
        </div>
      )}

      {/* Sınıflar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-display font-semibold">
            Sınıflar ve Günlük Ders / Staj Matrisi
          </h2>
          <div className="flex items-center gap-2">
            <a
              href={getImportTemplateUrl("classes")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5" />
              Excel Şablonu
            </a>
            {!readonly && (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer">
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

        {!readonly && (
          <form onSubmit={handleAddClass} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              <input
                type="text"
                required
                placeholder="Şube (Örn: 10-Bilişim-A)"
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
              <select
                value={clsBuilding}
                onChange={(e) => setClsBuilding(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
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
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as ClassRoom["shift"])}
                className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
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
                className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Alan Yok (Kültür)</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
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
                    className="w-12 px-1.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                  />
                </label>
              ))}
              <span className="font-medium text-[var(--text-secondary)] ml-2">
                İBE / Staj Günleri:
              </span>
              {WEEKDAYS_TR.map((d) => (
                <label key={d.index} className="flex items-center gap-1 cursor-pointer">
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
                className="ml-auto inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Sınıf Ekle
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Şube</th>
              <th className="py-2 pr-3">Bina / Blok</th>
              <th className="py-2 pr-3">Devre</th>
              <th className="py-2 pr-3">Günlük Saatler</th>
              <th className="py-2 pr-3">İBE / Staj</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {classes.map((c) => (
              <tr
                key={c.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">{c.name}</td>
                <td className="py-2 pr-3 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                    {c.building || "Ana Bina"}
                  </span>
                </td>
                <td className="py-2 pr-3 text-xs">{c.shift}</td>
                <td className="py-2 pr-3 text-xs tabular-nums">
                  {WEEKDAYS_TR.map(
                    (d) => `${d.short}:${c.daily_hours_matrix[String(d.index)] ?? 0}`
                  ).join(" • ")}
                </td>
                <td className="py-2 pr-3 text-xs">
                  {c.ibe_days.length > 0
                    ? c.ibe_days
                        .map((i) => WEEKDAYS_TR.find((d) => d.index === i)?.short)
                        .join(", ")
                    : "Yok"}
                </td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteClass(c.id);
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

      {/* Dersler */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">Dersler</h2>
        {!readonly && (
          <form
            onSubmit={handleAddSubject}
            className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end"
          >
            <input
              type="text"
              required
              placeholder="Ders Adı"
              value={subjName}
              onChange={(e) => setSubjName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <input
              type="text"
              required
              placeholder="Kısa Kod (MAT)"
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={30}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                title="Haftalık Saat"
              />
              <input
                type="text"
                value={blockPattern}
                onChange={(e) => setBlockPattern(e.target.value)}
                className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                title="Blok Dağılımı (2+2)"
              />
            </div>
            <select
              value={reqRoomType}
              onChange={(e) =>
                setReqRoomType(e.target.value as Subject["required_room_type"])
              }
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="Normal">Normal</option>
              <option value="Atölye">Atölye</option>
              <option value="Laboratuvar">Laboratuvar</option>
              <option value="Spor Salonu">Spor Salonu</option>
            </select>
            <div className="flex items-center gap-2">
              <label className="text-xs flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={isWorkshop}
                  onChange={(e) => setIsWorkshop(e.target.checked)}
                />
                Grup
              </label>
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Ekle
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Ders</th>
              <th className="py-2 pr-3">Kod</th>
              <th className="py-2 pr-3">Saat / Blok</th>
              <th className="py-2 pr-3">Oda Türü</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => (
              <tr
                key={s.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">
                  {s.name}{" "}
                  {s.is_workshop_group && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px]">
                      Atölye Grup
                    </span>
                  )}
                </td>
                <td className="py-2 pr-3 text-xs">{s.short_code}</td>
                <td className="py-2 pr-3 text-xs tabular-nums">
                  {s.weekly_hours}s ({s.default_block_pattern})
                </td>
                <td className="py-2 pr-3 text-xs">{s.required_room_type}</td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSubject(s.id);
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
