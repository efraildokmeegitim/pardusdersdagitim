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
  Calculator,
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { AcademicTerm, Teacher } from "../types/definitions";
import type {
  EkDersMonthly,
  ExamCommission,
  ExamCommissionType,
} from "../types/ekders";
import {
  calculateMonthlyEkDers,
  createBulkExamCommissions,
  deleteExamCommission,
  getMonthlyEkDers,
  getReportUrl,
  listExamCommissions,
  listTeachers,
  overrideEkDersCell,
} from "../services/api";
import { formatDateTr } from "../utils/date";

interface EkDersProps {
  selectedTerm: AcademicTerm | null;
}

const MONTHS_TR = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
];

const EDITABLE_COLS: { key: keyof EkDersMonthly; label: string }[] = [
  { key: "gunduz_101", label: "101" },
  { key: "gece_102", label: "102" },
  { key: "hazirlik_planlama", label: "Haz." },
  { key: "seflik", label: "Şeflik" },
  { key: "koordinatorluk", label: "Koord." },
  { key: "nobet", label: "Nöbet" },
  { key: "ikame", label: "İkame" },
  { key: "rehberlik_kulup", label: "Reh./Kul." },
  { key: "dyk", label: "DYK" },
  { key: "egzersiz", label: "Egz." },
  { key: "sinav_gorevi", label: "Sınav" },
  { key: "btr_rehber_sabit", label: "BTR/Reh." },
];

export function EkDers({ selectedTerm }: EkDersProps) {
  const [year, setYear] = useState(2026);
  const [month, setMonth] = useState(11);
  const [filterMode, setFilterMode] = useState<"all" | "kadrolu" | "ucretli">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [rows, setRows] = useState<EkDersMonthly[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [commissions, setCommissions] = useState<ExamCommission[]>([]);
  const [busy, setBusy] = useState(false);

  // Inline hücre düzenleme
  const [editingCell, setEditingCell] = useState<{
    rowId: number;
    colIdx: number;
  } | null>(null);
  const [editingVal, setEditingVal] = useState("");
  const skipBlurSaveRef = useRef(false);

  // Sınav komisyonu ekleme (açılır/kapanır)
  const [showCommissionForm, setShowCommissionForm] = useState(false);
  const [commTeacherIds, setCommTeacherIds] = useState<number[]>([]);
  const [commDate, setCommDate] = useState("2026-11-20");
  const [commType, setCommType] =
    useState<ExamCommissionType>("Sorumluluk Sınavı");
  const [commRole, setCommRole] = useState("Komisyon Üyesi");
  const [commName, setCommName] = useState("");
  const [commHours, setCommHours] = useState(5);

  const loadData = useCallback(async () => {
    if (!selectedTerm) return;
    const [mRows, tList, cList] = await Promise.all([
      getMonthlyEkDers(selectedTerm.id, year, month),
      listTeachers(selectedTerm.id),
      listExamCommissions(selectedTerm.id),
    ]);
    setRows(mRows);
    setTeachers(tList);
    setCommissions(cList);
  }, [selectedTerm, year, month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCalculate = async () => {
    if (!selectedTerm) return;
    setBusy(true);
    try {
      const res = await calculateMonthlyEkDers(selectedTerm.id, year, month);
      setRows(res);
    } finally {
      setBusy(false);
    }
  };

  const handleAddCommission = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || commTeacherIds.length === 0 || !commName.trim())
      return;
    await createBulkExamCommissions({
      term_id: selectedTerm.id,
      teacher_ids: commTeacherIds,
      exam_date: commDate,
      exam_type: commType,
      exam_name: commName.trim(),
      role: commRole,
      hours: commHours,
    });
    setCommName("");
    setCommTeacherIds([]);
    setShowCommissionForm(false);
    await loadData();
  };

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return rows.filter((r) => {
      if (filterMode === "ucretli" && r.cadre_type !== "Ücretli") return false;
      if (filterMode === "kadrolu" && r.cadre_type === "Ücretli") return false;
      if (!q) return true;
      return (
        r.teacher_name.toLocaleLowerCase("tr").includes(q) ||
        r.teacher_branch.toLocaleLowerCase("tr").includes(q)
      );
    });
  }, [rows, filterMode, searchQuery]);

  const startEditingCell = (row: EkDersMonthly, colIdx: number) => {
    if (!selectedTerm || selectedTerm.is_readonly) return;
    const colKey = EDITABLE_COLS[colIdx].key;
    skipBlurSaveRef.current = false;
    setEditingCell({ rowId: row.id, colIdx });
    setEditingVal(String(Number(row[colKey])));
  };

  const commitInlineEdit = async (
    row: EkDersMonthly,
    colIdx: number,
    nextTarget: { rowId: number; colIdx: number } | null
  ) => {
    const colKey = EDITABLE_COLS[colIdx].key;
    const parsed = Number(editingVal);
    const current = Number(row[colKey]);

    if (nextTarget) {
      const targetRow = visibleRows.find((r) => r.id === nextTarget.rowId);
      if (targetRow) {
        const targetKey = EDITABLE_COLS[nextTarget.colIdx].key;
        setEditingCell(nextTarget);
        setEditingVal(String(Number(targetRow[targetKey])));
      } else {
        setEditingCell(null);
      }
    } else {
      setEditingCell(null);
    }

    if (!Number.isNaN(parsed) && parsed >= 0 && parsed !== current) {
      const updated = await overrideEkDersCell(row.id, String(colKey), parsed);
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
  };

  const handleCellKeyDown = (
    e: ReactKeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIdx: number,
    row: EkDersMonthly
  ) => {
    if (e.key === "Escape") {
      e.preventDefault();
      skipBlurSaveRef.current = true;
      setEditingCell(null);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurSaveRef.current = true;
      const nextRow = visibleRows[rowIndex + 1];
      const nextTarget = nextRow ? { rowId: nextRow.id, colIdx } : null;
      void commitInlineEdit(row, colIdx, nextTarget);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      skipBlurSaveRef.current = true;
      let nextRowIdx = rowIndex;
      let nextColIdx = colIdx + (e.shiftKey ? -1 : 1);
      if (nextColIdx >= EDITABLE_COLS.length) {
        nextColIdx = 0;
        nextRowIdx += 1;
      } else if (nextColIdx < 0) {
        nextColIdx = EDITABLE_COLS.length - 1;
        nextRowIdx -= 1;
      }
      const nextRow = visibleRows[nextRowIdx];
      const nextTarget = nextRow
        ? { rowId: nextRow.id, colIdx: nextColIdx }
        : null;
      void commitInlineEdit(row, colIdx, nextTarget);
    }
  };

  const totals = useMemo(() => {
    const colSums: Record<string, number> = {};
    for (const c of EDITABLE_COLS) {
      colSums[String(c.key)] = 0;
    }
    let grandTotal = 0;
    for (const r of visibleRows) {
      for (const c of EDITABLE_COLS) {
        colSums[String(c.key)] += Number(r[c.key]) || 0;
      }
      grandTotal += Number(r.total_hours) || 0;
    }
    return { colSums, grandTotal };
  }, [visibleRows]);

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        Ek ders puantajı için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Aylık Ek Ders Puantajı (MEB & MTAL)
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} — Hücreye tıklayarak satır içinde düzenleyin (
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-surface-muted)]">
              Enter
            </kbd>{" "}
            alt satıra,{" "}
            <kbd className="px-1 py-0.5 rounded bg-[var(--bg-surface-muted)]">
              Tab
            </kbd>{" "}
            yan hücreye geçer).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
          >
            {MONTHS_TR.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={2020}
            max={2100}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-24 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium tabular-nums"
          />
          <select
            value={filterMode}
            onChange={(e) =>
              setFilterMode(e.target.value as "all" | "kadrolu" | "ucretli")
            }
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
          >
            <option value="all">Tümü</option>
            <option value="kadrolu">Kadrolu / Sözleşmeli</option>
            <option value="ucretli">Ücretli (SGK Dökümlü)</option>
          </select>
          {!readonly && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCalculate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-60 shadow-[var(--shadow-xs)]"
            >
              <Calculator className="w-4 h-4" />
              {busy ? "Hesaplanıyor..." : "Puantajı Hesapla"}
            </button>
          )}
          <a
            href={getReportUrl(
              `/api/reports/ekders/pdf?term_id=${selectedTerm.id}&year=${year}&month=${month}&paid_only=${filterMode === "ucretli"}`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </a>
          <a
            href={getReportUrl(
              `/api/reports/ekders/excel?term_id=${selectedTerm.id}&year=${year}&month=${month}&paid_only=${filterMode === "ucretli"}`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </a>
          <a
            href={getReportUrl(
              `/api/reports/ekders/kbs-excel?term_id=${selectedTerm.id}&year=${year}&month=${month}`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            KBS Excel
          </a>
        </div>
      </div>

      {/* Canlı Özet Kartları */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)]">
          <div className="text-[11px] text-[var(--text-secondary)]">
            Gündüz (101)
          </div>
          <div className="mt-1 text-xl font-display font-bold tabular-nums">
            {totals.colSums.gunduz_101}s
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)]">
          <div className="text-[11px] text-[var(--text-secondary)]">
            Gece (102)
          </div>
          <div className="mt-1 text-xl font-display font-bold tabular-nums">
            {totals.colSums.gece_102}s
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)]">
          <div className="text-[11px] text-[var(--text-secondary)]">
            Nöbet + İkame
          </div>
          <div className="mt-1 text-xl font-display font-bold tabular-nums">
            {totals.colSums.nobet + totals.colSums.ikame}s
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)]">
          <div className="text-[11px] text-[var(--text-secondary)]">
            DYK + Egzersiz
          </div>
          <div className="mt-1 text-xl font-display font-bold tabular-nums">
            {totals.colSums.dyk + totals.colSums.egzersiz}s
          </div>
        </div>
        <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/50 p-3.5 shadow-[var(--shadow-xs)] col-span-2 sm:col-span-1">
          <div className="text-[11px] text-[var(--accent)] font-medium">
            Genel Toplam ({visibleRows.length} kişi)
          </div>
          <div className="mt-1 text-xl font-display font-bold tabular-nums text-[var(--accent)]">
            {totals.grandTotal}s
          </div>
        </div>
      </section>

      {/* Sorumluluk, Beceri ve Diğer Sınav Görevleri (Açılır/Kapanır) */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-display font-semibold">
              Sorumluluk Sınavları, MTAL Beceri ve Diğer Sınav Görevleri
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
              {commissions.length}
            </span>
          </div>
          {!readonly && (
            <button
              type="button"
              onClick={() => setShowCommissionForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Sınav Görevi Ekle</span>
              {showCommissionForm ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {!readonly && showCommissionForm && (
          <form
            onSubmit={handleAddCommission}
            className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)] poys-fade-in"
          >
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-end">
              <select
                value={commType}
                onChange={(e) =>
                  setCommType(e.target.value as ExamCommissionType)
                }
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <option value="Sorumluluk Sınavı">Sorumluluk Sınavı</option>
                <option value="MTAL Beceri Sınavı">MTAL Beceri Sınavı</option>
                <option value="Kalfalık / Ustalık Sınavı">
                  Kalfalık / Ustalık Sınavı
                </option>
                <option value="Tek Ders / Yükseltme Sınavı">
                  Tek Ders / Yükseltme Sınavı
                </option>
                <option value="MEB Merkezi Sınav (LGS/İOKBS)">
                  MEB Merkezi Sınav (LGS/İOKBS)
                </option>
                <option value="Diğer Sınav Görevi">Diğer Sınav Görevi</option>
              </select>
              <input
                type="text"
                required
                placeholder="Sınav Adı (Örn: 10. Sınıf Matematik Sorumluluk)"
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              />
              <select
                value={commRole}
                onChange={(e) => setCommRole(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <option value="Komisyon Üyesi">Komisyon Üyesi</option>
                <option value="Komisyon Başkanı">Komisyon Başkanı</option>
                <option value="Gözetmen">Gözetmen</option>
                <option value="Salon Başkanı">Salon Başkanı</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  required
                  value={commDate}
                  onChange={(e) => setCommDate(e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={commHours}
                  onChange={(e) => setCommHours(Number(e.target.value))}
                  className="w-14 px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                  title="Ek Ders Saati"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[var(--text-secondary)] mr-1">
                Görevli Öğretmenler (Çoklu Seçim):
              </span>
              {teachers
                .filter((t) => t.is_active)
                .map((t) => {
                  const selected = commTeacherIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setCommTeacherIds((prev) =>
                          prev.includes(t.id)
                            ? prev.filter((x) => x !== t.id)
                            : [...prev, t.id]
                        )
                      }
                      className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                        selected
                          ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                          : "bg-[var(--bg-app)] border-[var(--border-subtle)]"
                      }`}
                    >
                      {t.full_name}
                    </button>
                  );
                })}
              <button
                type="submit"
                disabled={commTeacherIds.length === 0}
                className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Seçili Öğretmenlere Ekle ({commTeacherIds.length})
              </button>
            </div>
          </form>
        )}

        {commissions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {commissions.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <span>
                  <strong>{c.teacher_name}</strong> • {c.exam_type} ({c.role})
                  — {c.exam_name} ({formatDateTr(c.exam_date)}) — {c.hours}s
                </span>
                {!readonly && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteExamCommission(c.id);
                      await loadData();
                    }}
                    className="text-[var(--status-err)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Excel Benzeri Puantaj Tablosu */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Öğretmen veya branş ara..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            />
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            Sarı vurgulu hücreler elle düzeltilmiş değerleri gösterir.
          </div>
        </div>

        <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
          <table className="w-full text-xs border-collapse min-w-[1000px]">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-[var(--text-secondary)]">
                <th className="p-2.5 text-left font-semibold">Öğretmen</th>
                {EDITABLE_COLS.map((col) => (
                  <th key={col.key} className="p-2 text-right font-semibold">
                    {col.label}
                  </th>
                ))}
                <th className="p-2 text-right font-semibold">YL/DR</th>
                <th className="p-2 text-right font-semibold">SGK</th>
                <th className="p-2.5 text-right font-semibold">Toplam</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={EDITABLE_COLS.length + 4}
                    className="p-8 text-center text-sm text-[var(--text-secondary)]"
                  >
                    Bu ay için henüz puantaj hesaplanmadı. Sağ üstten{" "}
                    <strong>"Puantajı Hesapla"</strong> düğmesine tıklayın.
                  </td>
                </tr>
              ) : (
                visibleRows.map((r, rowIdx) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[var(--bg-app)]/60 transition-colors"
                  >
                    <td className="p-2.5">
                      <div className="font-semibold">{r.teacher_name}</div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {r.cadre_type} • {r.teacher_branch}
                      </div>
                    </td>
                    {EDITABLE_COLS.map((col, colIdx) => {
                      const isOverridden =
                        r.manual_overrides[String(col.key)] !== undefined;
                      const isEditing =
                        editingCell?.rowId === r.id &&
                        editingCell?.colIdx === colIdx;
                      return (
                        <td
                          key={col.key}
                          onClick={() => {
                            if (!isEditing) startEditingCell(r, colIdx);
                          }}
                          title={
                            readonly
                              ? undefined
                              : "Tıklayıp doğrudan düzenleyin"
                          }
                          className={`p-1.5 text-right tabular-nums ${
                            !readonly
                              ? "cursor-pointer hover:bg-[var(--accent-soft)]"
                              : ""
                          } ${
                            isOverridden
                              ? "font-bold text-[var(--status-warn)] bg-[var(--status-warn-bg)]/50"
                              : ""
                          }`}
                        >
                          {isEditing ? (
                            <input
                              type="number"
                              min={0}
                              step="1"
                              autoFocus
                              value={editingVal}
                              onChange={(e) => setEditingVal(e.target.value)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, rowIdx, colIdx, r)
                              }
                              onBlur={() => {
                                if (skipBlurSaveRef.current) {
                                  skipBlurSaveRef.current = false;
                                  return;
                                }
                                void commitInlineEdit(r, colIdx, null);
                              }}
                              className="w-14 px-1.5 py-0.5 text-right rounded border border-[var(--accent)] bg-[var(--bg-surface)] text-xs tabular-nums focus:outline-none"
                            />
                          ) : (
                            <span className="px-1">{Number(r[col.key])}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="p-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {r.yl_dr_bonus_pct > 0
                        ? `${r.yl_dr_esas_saat}s (%${r.yl_dr_bonus_pct})`
                        : "—"}
                    </td>
                    <td className="p-2 text-right tabular-nums">
                      {r.sgk_days > 0 ? `${r.sgk_days}g` : "—"}
                    </td>
                    <td className="p-2.5 text-right font-bold text-sm tabular-nums text-[var(--accent)]">
                      {r.total_hours}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {visibleRows.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 bg-[var(--bg-surface-muted)] border-t-2 border-[var(--border-strong)] font-semibold">
                <tr>
                  <td className="p-2.5 text-left">
                    Toplam ({visibleRows.length} öğretmen)
                  </td>
                  {EDITABLE_COLS.map((col) => (
                    <td key={col.key} className="p-2 text-right tabular-nums">
                      {totals.colSums[String(col.key)]}
                    </td>
                  ))}
                  <td className="p-2 text-right text-[var(--text-secondary)]">
                    —
                  </td>
                  <td className="p-2 text-right text-[var(--text-secondary)]">
                    —
                  </td>
                  <td className="p-2.5 text-right text-sm font-bold tabular-nums text-[var(--accent)]">
                    {totals.grandTotal}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
