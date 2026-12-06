import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Plus,
  Search,
  Trash2,
  Upload,
  UserX,
  Users,
  X,
} from "lucide-react";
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
  getSchoolSettings,
  importExcel,
  listTeachers,
} from "../../services/api";
import { formatDateTr } from "../../utils/date";
import { TeacherDrawer } from "./TeacherDrawer";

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

type StatusFilter = "all" | "active" | "inactive" | "with_closed";

function countClosedSlots(teacher: Teacher): number {
  let total = 0;
  for (const arr of Object.values(teacher.closed_slots ?? {})) {
    total += arr.length;
  }
  return total;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase("tr");
  return (
    parts[0][0] + parts[parts.length - 1][0]
  ).toLocaleUpperCase("tr");
}

export function TeachersTab({
  termId,
  versions,
  selectedVersionId,
  readonly,
}: TeachersTabProps) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [maxPeriods, setMaxPeriods] = useState<number>(12);
  const [message, setMessage] = useState<string | null>(null);

  // Arama & filtreler
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // Açılır/kapanır yeni öğretmen formu
  const [showAddForm, setShowAddForm] = useState(false);
  const [fullName, setFullName] = useState("");
  const [branch, setBranch] = useState("");
  const [cadreType, setCadreType] = useState<CadreType>("Genel Bilgi");
  const [eduLevel, setEduLevel] = useState<Teacher["education_level"]>("Lisans");
  const [chiefType, setChiefType] = useState<Teacher["chief_type"]>("Yok");
  const [salaryHours, setSalaryHours] = useState(15);
  const [maxEkders, setMaxEkders] = useState(15);
  const [dutyExempt, setDutyExempt] = useState(false);

  // Sağdan açılan çekmece (Kapalı Saatler & Bilgiler)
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

  const loadTeachers = useCallback(async () => {
    const [data, settings] = await Promise.all([
      listTeachers(termId),
      getSchoolSettings(termId).catch(() => null),
    ]);
    setTeachers(data);
    if (settings?.max_daily_periods) {
      setMaxPeriods(settings.max_daily_periods);
    }
  }, [termId]);

  useEffect(() => {
    void loadTeachers();
  }, [loadTeachers]);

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
    setShowAddForm(false);
    setMessage("Yeni öğretmen başarıyla eklendi.");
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

  const handleTeacherUpdated = useCallback((updated: Teacher) => {
    setTeachers((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setEditingMatrixTeacher((prev) =>
      prev && prev.id === updated.id ? updated : prev
    );
  }, []);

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

  const branches = useMemo(() => {
    const unique = new Set<string>();
    for (const t of teachers) {
      if (t.branch.trim()) unique.add(t.branch.trim());
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, "tr"));
  }, [teachers]);

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let withClosed = 0;
    for (const t of teachers) {
      if (t.is_active) active += 1;
      else inactive += 1;
      if (countClosedSlots(t) > 0) withClosed += 1;
    }
    return {
      all: teachers.length,
      active,
      inactive,
      withClosed,
    };
  }, [teachers]);

  const visibleTeachers = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return teachers.filter((t) => {
      if (statusFilter === "active" && !t.is_active) return false;
      if (statusFilter === "inactive" && t.is_active) return false;
      if (statusFilter === "with_closed" && countClosedSlots(t) === 0)
        return false;
      if (branchFilter !== "all" && t.branch.trim() !== branchFilter)
        return false;
      if (q) {
        const matchName = t.full_name.toLocaleLowerCase("tr").includes(q);
        const matchBranch = t.branch.toLocaleLowerCase("tr").includes(q);
        if (!matchName && !matchBranch) return false;
      }
      return true;
    });
  }, [teachers, searchQuery, branchFilter, statusFilter]);

  const activeTeachers = useMemo(
    () => teachers.filter((t) => t.is_active),
    [teachers]
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    branchFilter !== "all" ||
    statusFilter !== "all";

  const resetFilters = () => {
    setSearchQuery("");
    setBranchFilter("all");
    setStatusFilter("all");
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
        {/* Üst Araç Çubuğu */}
        <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-display font-semibold">
                    Öğretmen Listesi
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--status-ok-bg)] text-[var(--status-ok)] tabular-nums">
                    {counts.active} Aktif
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                    {counts.all} Toplam
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Satırdaki &ldquo;Kapalı Saatler&rdquo; butonuna tıklayarak
                  sağ çekmeden hızlıca gün/saat ayarlayabilirsiniz.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!readonly && (
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    showAddForm
                      ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Öğretmen</span>
                  {showAddForm ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <a
                href={getImportTemplateUrl("teachers")}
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

          {/* Açılır/Kapanır Yeni Öğretmen Formu */}
          {!readonly && showAddForm && (
            <form
              onSubmit={handleAddTeacher}
              className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end poys-fade-in"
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
                  placeholder="Örn: Ahmet Yılmaz"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  placeholder="Örn: Bilişim"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Kadro
                </label>
                <select
                  value={cadreType}
                  onChange={(e) => setCadreType(e.target.value as CadreType)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  title="Maaş Karşılığı"
                />
                <input
                  type="number"
                  value={maxEkders}
                  onChange={(e) => setMaxEkders(Number(e.target.value))}
                  className="w-1/2 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  title="Max Ek Ders"
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dutyExempt}
                    onChange={(e) => setDutyExempt(e.target.checked)}
                  />
                  Muaf
                </label>
                <button
                  type="submit"
                  className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ekle</span>
                </button>
              </div>
            </form>
          )}

          {/* Arama ve Filtreleme Çubuğu */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-xs min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ad soyad veya branş ara..."
                  className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs focus:outline-none focus:border-[var(--accent)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Aramayı temizle"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="Branşa göre filtrele"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs max-w-[200px] truncate"
              >
                <option value="all">Tüm Branşlar ({branches.length})</option>
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "Tümü", count: counts.all },
                  { key: "active", label: "Aktif", count: counts.active },
                  { key: "inactive", label: "Ayrılanlar", count: counts.inactive },
                  {
                    key: "with_closed",
                    label: "Kapalı Saati Olanlar",
                    count: counts.withClosed,
                  },
                ] as { key: StatusFilter; label: string; count: number }[]
              ).map((pill) => {
                const isActive = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`tabular-nums text-[10px] px-1.5 py-0.2 rounded-full ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Öğretmen Tablosu */}
        {visibleTeachers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">
              {teachers.length === 0
                ? "Henüz öğretmen eklenmemiş."
                : "Seçili filtrelere uygun öğretmen bulunamadı."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                Filtreleri Temizle
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                <tr className="text-xs text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Ad Soyad</th>
                  <th className="py-2.5 px-3 font-semibold">Branş</th>
                  <th className="py-2.5 px-3 font-semibold">Kadro / Eğitim</th>
                  <th className="py-2.5 px-3 font-semibold">Şeflik / Durum</th>
                  <th className="py-2.5 px-3 font-semibold">Kapalı Saat</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                    İşlem
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {visibleTeachers.map((t) => {
                  const closedTotal = countClosedSlots(t);
                  const isSelected = editingMatrixTeacher?.id === t.id;
                  return (
                    <tr
                      key={t.id}
                      className={`transition-colors ${
                        isSelected
                          ? "bg-[var(--accent-soft)]/60"
                          : "hover:bg-[var(--bg-surface-muted)]/60"
                      } ${!t.is_active ? "opacity-65" : ""}`}
                    >
                      <td className="py-2.5 pl-5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-display font-bold text-xs flex items-center justify-center shrink-0">
                            {getInitials(t.full_name)}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {t.full_name}
                            </div>
                            {!t.is_active && (
                              <div className="text-[11px] text-[var(--status-err)]">
                                Ayrılış: {formatDateTr(t.end_date)} (
                                {t.status_note})
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium">
                        {t.branch}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)]">
                        {t.cadre_type} • {t.education_level}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)]">
                        {t.chief_type !== "Yok" ? t.chief_type : "Normal"} •{" "}
                        <span className="tabular-nums font-medium text-[var(--text-primary)]">
                          {t.salary_hours}/{t.max_ekders}s
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setEditingMatrixTeacher(t)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors tabular-nums ${
                            closedTotal > 0
                              ? "bg-[var(--status-err-bg)] text-[var(--status-err)] hover:opacity-85"
                              : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {closedTotal > 0
                            ? `${closedTotal} saat kapalı`
                            : "Tümü açık"}
                        </button>
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMatrixTeacher(t)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer transition-colors"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          Kapalı Saatler
                        </button>
                        {!readonly && t.is_active && (
                          <button
                            type="button"
                            onClick={() => setDepartingTeacher(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--status-warn)] hover:bg-[var(--status-warn-bg)] cursor-pointer transition-colors"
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
                              if (editingMatrixTeacher?.id === t.id) {
                                setEditingMatrixTeacher(null);
                              }
                              await loadTeachers();
                            }}
                            aria-label={`${t.full_name} öğretmenini sil`}
                            className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors align-middle"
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
        )}
      </section>

      {/* Sağdan Açılan Kapalı Saatler & Hızlı Düzenleme Çekmecesi */}
      {editingMatrixTeacher && (
        <TeacherDrawer
          teacher={editingMatrixTeacher}
          teachersList={visibleTeachers}
          maxPeriods={maxPeriods}
          readonly={readonly}
          onClose={() => setEditingMatrixTeacher(null)}
          onSelectTeacher={(next) => setEditingMatrixTeacher(next)}
          onTeacherUpdated={handleTeacherUpdated}
        />
      )}

      {/* Dönem Ortası Görevden Ayır & Ders Devri Modalı */}
      {departingTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4 poys-fade-in">
          <form
            onSubmit={handleDeactivate}
            className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4 shadow-[var(--shadow-md)] poys-scale-in"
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
                className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer transition-colors"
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
