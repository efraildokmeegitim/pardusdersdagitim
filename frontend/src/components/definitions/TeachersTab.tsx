import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Plus, Trash2, Upload, UserX } from "lucide-react";
import type {
  CadreType,
  ProgramVersion,
  Teacher,
} from "../../types/definitions";
import {
  createTeacher,
  deactivateTeacher,
  deleteTeacher,
  getImportTemplateUrl,
  importExcel,
  listTeachers,
  updateTeacher,
} from "../../services/api";
import { WEEKDAYS_TR, formatDateTr } from "../../utils/date";

interface TeachersTabProps {
  termId: number;
  versions: ProgramVersion[];
  selectedVersionId: number | null;
  readonly: boolean;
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

export function TeachersTab({
  termId,
  versions,
  selectedVersionId,
  readonly,
}: TeachersTabProps) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [showInactive, setShowInactive] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  // Yeni öğretmen formu
  const [fullName, setFullName] = useState("");
  const [branch, setBranch] = useState("");
  const [cadreType, setCadreType] = useState<CadreType>("Genel Bilgi");
  const [eduLevel, setEduLevel] = useState<Teacher["education_level"]>("Lisans");
  const [chiefType, setChiefType] = useState<Teacher["chief_type"]>("Yok");
  const [salaryHours, setSalaryHours] = useState(15);
  const [maxEkders, setMaxEkders] = useState(15);
  const [dutyExempt, setDutyExempt] = useState(false);

  // Kapalı gün-saat matrisi düzenleme
  const [editingMatrixTeacher, setEditingMatrixTeacher] =
    useState<Teacher | null>(null);

  // Görevden ayırma & ders devri modalı
  const [departingTeacher, setDepartingTeacher] = useState<Teacher | null>(null);
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [statusNote, setStatusNote] = useState("Görevden ayrılış / Tayin");
  const [replacementId, setReplacementId] = useState<number | "">("");
  const [targetVersionId, setTargetVersionId] = useState<number | "">(
    selectedVersionId ?? ""
  );

  const loadTeachers = async () => {
    const data = await listTeachers(termId);
    setTeachers(data);
  };

  useEffect(() => {
    void loadTeachers();
  }, [termId]);

  useEffect(() => {
    if (selectedVersionId) setTargetVersionId(selectedVersionId);
  }, [selectedVersionId]);

  const handleAddTeacher = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !branch.trim()) return;
    await createTeacher({
      term_id: termId,
      full_name: fullName.trim(),
      tc_no: null,
      branch: branch.trim(),
      cadre_type: cadreType,
      education_level: eduLevel,
      salary_hours: salaryHours,
      max_ekders: maxEkders,
      chief_type: chiefType,
      coordinator_hours: 0,
      coordinator_days: [],
      duty_exempt: dutyExempt,
      has_class_guidance: false,
      has_club: false,
      dyk_hours: 0,
      exercise_hours: 0,
      closed_slots: {},
      start_date: null,
      end_date: null,
      is_active: true,
      status_note: null,
    });
    setFullName("");
    setBranch("");
    await loadTeachers();
  };

  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await importExcel("teachers", termId, file);
    setMessage(
      `Excel içe aktarım tamamlandı: ${res.created} eklendi, ${res.skipped} atlandı.`
    );
    e.target.value = "";
    await loadTeachers();
  };

  const toggleClosedSlot = async (day: number, period: number) => {
    if (!editingMatrixTeacher || readonly) return;
    const key = String(day);
    const current = editingMatrixTeacher.closed_slots[key] ?? [];
    const next = current.includes(period)
      ? current.filter((p) => p !== period)
      : [...current, period];
    const updatedSlots = {
      ...editingMatrixTeacher.closed_slots,
      [key]: next,
    };
    const updated = await updateTeacher(editingMatrixTeacher.id, {
      full_name: editingMatrixTeacher.full_name,
      tc_no: editingMatrixTeacher.tc_no,
      branch: editingMatrixTeacher.branch,
      cadre_type: editingMatrixTeacher.cadre_type,
      education_level: editingMatrixTeacher.education_level,
      salary_hours: editingMatrixTeacher.salary_hours,
      max_ekders: editingMatrixTeacher.max_ekders,
      chief_type: editingMatrixTeacher.chief_type,
      coordinator_hours: editingMatrixTeacher.coordinator_hours,
      coordinator_days: editingMatrixTeacher.coordinator_days,
      duty_exempt: editingMatrixTeacher.duty_exempt,
      has_class_guidance: editingMatrixTeacher.has_class_guidance,
      has_club: editingMatrixTeacher.has_club,
      dyk_hours: editingMatrixTeacher.dyk_hours,
      exercise_hours: editingMatrixTeacher.exercise_hours,
      closed_slots: updatedSlots,
      start_date: editingMatrixTeacher.start_date,
      end_date: editingMatrixTeacher.end_date,
      is_active: editingMatrixTeacher.is_active,
      status_note: editingMatrixTeacher.status_note,
    });
    setEditingMatrixTeacher(updated);
    await loadTeachers();
  };

  const handleDeactivate = async (e: FormEvent) => {
    e.preventDefault();
    if (!departingTeacher) return;
    const res = await deactivateTeacher(departingTeacher.id, {
      end_date: endDate,
      status_note: statusNote,
      replacement_teacher_id: replacementId ? Number(replacementId) : null,
      program_version_id: targetVersionId ? Number(targetVersionId) : null,
    });
    setMessage(
      `${res.teacher.full_name} ayrıldı olarak işaretlendi (${res.transferred_assignments} ders ataması devredildi).`
    );
    setDepartingTeacher(null);
    setReplacementId("");
    await loadTeachers();
  };

  const visibleTeachers = showInactive
    ? teachers
    : teachers.filter((t) => t.is_active);
  const activeTeachers = teachers.filter((t) => t.is_active);

  return (
    <div className="space-y-6">
      {message && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {message}
        </div>
      )}

      {/* Üst araç çubuğu + Öğretmen ekleme */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-display font-semibold">
            Öğretmen Listesi ({visibleTeachers.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] mr-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              Ayrılanları Göster
            </label>
            <a
              href={getImportTemplateUrl("teachers")}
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
          <form
            onSubmit={handleAddTeacher}
            className="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end"
          >
            <div className="lg:col-span-2">
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Ad Soyad
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Branş
              </label>
              <input
                type="text"
                required
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Kadro
              </label>
              <select
                value={cadreType}
                onChange={(e) => setCadreType(e.target.value as CadreType)}
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                {CADRE_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Eğitim
              </label>
              <select
                value={eduLevel}
                onChange={(e) =>
                  setEduLevel(e.target.value as Teacher["education_level"])
                }
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="Lisans">Lisans</option>
                <option value="Yüksek Lisans">Yüksek Lisans (%7)</option>
                <option value="Doktora">Doktora (%20)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Şeflik
              </label>
              <select
                value={chiefType}
                onChange={(e) =>
                  setChiefType(e.target.value as Teacher["chief_type"])
                }
                className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="Yok">Yok</option>
                <option value="Alan Şefi">Alan Şefi (10s)</option>
                <option value="Atölye Şefi">Atölye Şefi (6s)</option>
              </select>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                value={salaryHours}
                onChange={(e) => setSalaryHours(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                title="Maaş Karşılığı"
              />
              <input
                type="number"
                value={maxEkders}
                onChange={(e) => setMaxEkders(Number(e.target.value))}
                className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                title="Max Ek Ders"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={dutyExempt}
                  onChange={(e) => setDutyExempt(e.target.checked)}
                />
                Muaf
              </label>
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Ekle</span>
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                <th className="py-2 pr-3">Ad Soyad</th>
                <th className="py-2 pr-3">Branş</th>
                <th className="py-2 pr-3">Kadro / Eğitim</th>
                <th className="py-2 pr-3">Şeflik / Durum</th>
                <th className="py-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {visibleTeachers.map((t) => (
                <tr
                  key={t.id}
                  className={`border-b border-[var(--border-subtle)] last:border-0 ${
                    !t.is_active ? "opacity-60" : ""
                  }`}
                >
                  <td className="py-2.5 pr-3 font-medium">
                    <div>{t.full_name}</div>
                    {!t.is_active && (
                      <div className="text-[11px] text-[var(--status-err)]">
                        Ayrılış: {formatDateTr(t.end_date)} ({t.status_note})
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">{t.branch}</td>
                  <td className="py-2.5 pr-3 text-xs">
                    {t.cadre_type} • {t.education_level}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">
                    {t.chief_type !== "Yok" ? t.chief_type : "Normal"} •{" "}
                    <span className="tabular-nums">
                      {t.salary_hours}/{t.max_ekders}s
                    </span>
                  </td>
                  <td className="py-2.5 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => setEditingMatrixTeacher(t)}
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] text-xs hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      Kapalı Saatler
                    </button>
                    {!readonly && t.is_active && (
                      <button
                        type="button"
                        onClick={() => setDepartingTeacher(t)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] text-xs text-[var(--status-warn)] hover:bg-[var(--status-warn-bg)] cursor-pointer"
                        title="Dönem ortası ayrılış ve ders devri"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Ayır/Devret
                      </button>
                    )}
                    {!readonly && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteTeacher(t.id);
                          await loadTeachers();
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
        </div>
      </section>

      {/* Kapalı Gün-Saat Matrisi */}
      {editingMatrixTeacher && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold">
              Kapalı Gün-Saat Matrisi: {editingMatrixTeacher.full_name}
            </h3>
            <button
              type="button"
              onClick={() => setEditingMatrixTeacher(null)}
              className="text-xs px-2.5 py-1 rounded border border-[var(--border-subtle)] cursor-pointer"
            >
              Kapat
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="text-xs border-collapse">
              <thead>
                <tr>
                  <th className="p-1.5 text-left">Gün / Saat</th>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((p) => (
                    <th key={p} className="p-1.5 text-center tabular-nums w-9">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {WEEKDAYS_TR.map((day) => (
                  <tr key={day.index}>
                    <td className="p-1.5 font-medium">{day.label}</td>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((p) => {
                      const isClosed = (
                        editingMatrixTeacher.closed_slots[String(day.index)] ?? []
                      ).includes(p);
                      return (
                        <td key={p} className="p-1">
                          <button
                            type="button"
                            onClick={() => void toggleClosedSlot(day.index, p)}
                            className={`w-7 h-7 rounded text-[11px] font-medium cursor-pointer ${
                              isClosed
                                ? "bg-[var(--status-err)] text-white"
                                : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {isClosed ? "X" : "✓"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Dönem Ortası Görevden Ayır & Ders Devri Modalı */}
      {departingTeacher && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleDeactivate}
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-display font-semibold">
              Öğretmen Ayrılışı ve Ders Devri
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              <strong>{departingTeacher.full_name}</strong> pasife alınacak ve
              seçilen program sürümündeki dersleri yeni öğretmene devredilecektir.
            </p>
            <div>
              <label className="block text-xs mb-1">Ayrılış Tarihi</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs mb-1">Ayrılış Nedeni</label>
              <input
                type="text"
                required
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs mb-1">
                Derslerin Devredileceği Öğretmen
              </label>
              <select
                value={replacementId}
                onChange={(e) =>
                  setReplacementId(e.target.value ? Number(e.target.value) : "")
                }
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Devretme (Yalnızca Pasife Al)</option>
                {activeTeachers
                  .filter((t) => t.id !== departingTeacher.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.branch})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs mb-1">Hedef Program Sürümü</label>
              <select
                value={targetVersionId}
                onChange={(e) =>
                  setTargetVersionId(
                    e.target.value ? Number(e.target.value) : ""
                  )
                }
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDepartingTeacher(null)}
                className="px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] text-xs cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
              >
                Onayla ve Kaydet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
