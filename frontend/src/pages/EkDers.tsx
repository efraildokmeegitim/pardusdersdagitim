import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Calculator, Download, Plus, Trash2 } from "lucide-react";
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
  const [rows, setRows] = useState<EkDersMonthly[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [commissions, setCommissions] = useState<ExamCommission[]>([]);
  const [busy, setBusy] = useState(false);

  // Sınav komisyonu ekleme (çoklu öğretmen)
  const [commTeacherIds, setCommTeacherIds] = useState<number[]>([]);
  const [commDate, setCommDate] = useState("2026-11-20");
  const [commType, setCommType] = useState<ExamCommissionType>("Sorumluluk Sınavı");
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
    if (!selectedTerm || commTeacherIds.length === 0 || !commName.trim()) return;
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
    await loadData();
  };

  const handleCellOverride = async (
    row: EkDersMonthly,
    field: keyof EkDersMonthly
  ) => {
    if (!selectedTerm || selectedTerm.is_readonly) return;
    const current = Number(row[field]);
    const input = window.prompt(
      `${row.teacher_name} — "${String(field)}" yeni saat değeri:`,
      String(current)
    );
    if (input === null) return;
    const parsed = Number(input);
    if (Number.isNaN(parsed) || parsed < 0) return;

    const updated = await overrideEkDersCell(row.id, String(field), parsed);
    setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        Ek ders puantajı için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;
  const visibleRows = rows.filter((r) => {
    if (filterMode === "ucretli") return r.cadre_type === "Ücretli";
    if (filterMode === "kadrolu") return r.cadre_type !== "Ücretli";
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Aylık Ek Ders Puantajı (MEB & MTAL)
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} — 101/102 ayrımı, YL (%7)/DR (%20), 10'a 1
            hazırlık, BTR/Rehber 18s ve dönem ortası sürüm geçişleri otomatik
            hesaplanır.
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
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

      {/* Sorumluluk, Beceri ve Diğer Sınav Görevleri */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <h2 className="text-sm font-display font-semibold">
          Sorumluluk Sınavları, MTAL Beceri ve Diğer Sınav Görevleri
        </h2>
        {!readonly && (
          <form onSubmit={handleAddCommission} className="space-y-2.5">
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
      <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table className="w-full text-xs border-collapse min-w-[1000px]">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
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
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={EDITABLE_COLS.length + 4}
                  className="p-6 text-center text-sm text-[var(--text-secondary)]"
                >
                  Bu ay için henüz puantaj hesaplanmadı. Sağ üstten{" "}
                  <strong>"Puantajı Hesapla"</strong> düğmesine tıklayın.
                </td>
              </tr>
            ) : (
              visibleRows.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-app)]/50"
                >
                  <td className="p-2.5">
                    <div className="font-semibold">{r.teacher_name}</div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      {r.cadre_type} • {r.teacher_branch}
                    </div>
                  </td>
                  {EDITABLE_COLS.map((col) => {
                    const isOverridden =
                      r.manual_overrides[String(col.key)] !== undefined;
                    return (
                      <td
                        key={col.key}
                        onClick={() => void handleCellOverride(r, col.key)}
                        title={
                          readonly
                            ? undefined
                            : "Elle düzeltmek için tıklayın"
                        }
                        className={`p-2 text-right tabular-nums ${
                          !readonly ? "cursor-pointer hover:bg-[var(--accent-soft)]" : ""
                        } ${
                          isOverridden
                            ? "font-bold text-[var(--status-warn)] bg-[var(--status-warn-bg)]/50"
                            : ""
                        }`}
                      >
                        {Number(r[col.key])}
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
        </table>
      </div>
    </div>
  );
}
