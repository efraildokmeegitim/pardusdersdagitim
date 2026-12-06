import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Landmark,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import type {
  BilsaImportResult,
  ImportEntity,
  ImportSourcePreset,
  SmartImportResult,
} from "../../types/definitions";
import type { ExamRecord } from "../../types/exams";
import {
  getImportTemplateUrl,
  importBilsaPdfs,
  listExams,
  smartImportData,
} from "../../services/api";

type SourceMode = "mebbis_eokul" | "bilsa_pdf" | "excel_templates";

interface ImportCenterTabProps {
  termId: number | null;
  readonly: boolean;
  onRefreshAll: (selectTermId?: number, selectVersionId?: number) => Promise<void>;
}

const ENTITY_CARDS: {
  key: ImportEntity;
  title: string;
  subtitle: string;
  preset: ImportSourcePreset;
  hint: string;
}[] = [
  {
    key: "teachers",
    title: "MEBBİS Personel / Öğretmen",
    subtitle: "Ad Soyad, Branş, Kadro, Öğrenim",
    preset: "mebbis",
    hint: "MEBBİS Personel Listesi (.xls/.html/.xlsx) veya kopyalanan tablo",
  },
  {
    key: "classes",
    title: "e-Okul Şube / Sınıf Listesi",
    subtitle: "Şube, Sınıf Seviyesi, Bina, Rehber Öğretmen",
    preset: "eokul",
    hint: "e-Okul Şube Listesi veya günlük ders saati matrisi",
  },
  {
    key: "subjects",
    title: "e-Okul Ders Çizelgesi",
    subtitle: "Ders Adı, Kısa Kod, Haftalık Saat, Blok",
    preset: "eokul",
    hint: "Haftalık ders çizelgesindeki dersler ve saat yükleri",
  },
  {
    key: "exam_students",
    title: "e-Okul Öğrenci (Kelebek Sınav)",
    subtitle: "Okul No, Ad Soyad, Sınıf/Şube",
    preset: "eokul",
    hint: "Ortak sınav kelebek oturma düzeni için sınıf öğrenci listesi",
  },
];

const TEMPLATE_ITEMS: {
  entity: ImportEntity;
  title: string;
  desc: string;
  columns: string;
}[] = [
  {
    entity: "teachers",
    title: "Öğretmen Listesi Şablonu",
    desc: "Branş, kadro türü, maaş karşılığı ve nöbet muafiyeti dahil",
    columns: "Ad Soyad · Branş · Kadro · Eğitim · Maaş · Max Ek Ders · Şeflik",
  },
  {
    entity: "classes",
    title: "Sınıf & Şube Şablonu",
    desc: "Günlük ders saatleri (Pzt-Cum) ve 12. sınıf İBE/staj günleri",
    columns: "Şube Adı · Seviye · Devre · Pzt..Cum Saat · Staj Günleri",
  },
  {
    entity: "subjects",
    title: "Ders Listesi Şablonu",
    desc: "Ders adı, kısa kod, haftalık saat ve atölye/grup bilgisi",
    columns: "Ders Adı · Kısa Kod · Haftalık Saat · Blok · Atölye · Derslik",
  },
  {
    entity: "exam_students",
    title: "Sınav Öğrenci Şablonu",
    desc: "Kelebek sınav yerleşimi için öğrenci numarası ve şubesi",
    columns: "Okul No · Adı Soyadı · Sınıf/Şube · Sınıf Seviyesi",
  },
];

export function ImportCenterTab({
  termId,
  readonly,
  onRefreshAll,
}: ImportCenterTabProps) {
  const [sourceMode, setSourceMode] = useState<SourceMode>("mebbis_eokul");

  // e-Okul / MEBBİS / Excel akıllı aktarım durumu
  const [entity, setEntity] = useState<ImportEntity>("teachers");
  const [sourcePreset, setSourcePreset] = useState<ImportSourcePreset>("mebbis");
  const [duplicateMode, setDuplicateMode] = useState<"skip" | "update">("skip");
  const [includeTcNo, setIncludeTcNo] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number | "">("");
  const [smartBusy, setSmartBusy] = useState(false);
  const [smartError, setSmartError] = useState<string | null>(null);
  const [smartResult, setSmartResult] = useState<SmartImportResult | null>(null);

  // Bilsa PDF durumu
  const [bilsaTermName, setBilsaTermName] = useState(
    "2026-2027 1. Dönem (Bilsa İçe Aktarım)"
  );
  const [bilsaSchoolName, setBilsaSchoolName] = useState(
    "Örnek Mesleki ve Teknik Anadolu Lisesi"
  );
  const [pdfSinifListesi, setPdfSinifListesi] = useState<File | null>(null);
  const [pdfOgretmenProg, setPdfOgretmenProg] = useState<File | null>(null);
  const [pdfSinifProg, setPdfSinifProg] = useState<File | null>(null);
  const [pdfNobetListesi, setPdfNobetListesi] = useState<File | null>(null);
  const [bilsaBusy, setBilsaBusy] = useState(false);
  const [bilsaError, setBilsaError] = useState<string | null>(null);
  const [bilsaResult, setBilsaResult] = useState<BilsaImportResult | null>(null);

  useEffect(() => {
    if (!termId || entity !== "exam_students") {
      setExams([]);
      return;
    }
    let cancelled = false;
    void listExams(termId)
      .then((list) => {
        if (cancelled) return;
        setExams(list);
        if (list.length > 0) {
          setSelectedExamId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setExams([]);
      });
    return () => {
      cancelled = true;
    };
  }, [termId, entity]);

  const handleSelectEntity = (card: (typeof ENTITY_CARDS)[number]) => {
    setEntity(card.key);
    setSourcePreset(card.preset);
    setSmartResult(null);
    setSmartError(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setSmartResult(null);
    setSmartError(null);
  };

  const runSmart = async (dryRun: boolean) => {
    if (!termId) {
      setSmartError("Önce bir akademik dönem seçmeli veya oluşturmalısınız.");
      return;
    }
    if (!selectedFile && !pastedText.trim()) {
      setSmartError("Lütfen bir dosya seçin veya tablo verisini yapıştırın.");
      return;
    }
    if (entity === "exam_students" && !selectedExamId) {
      setSmartError("Öğrenci aktarımı için önce Sınavlar modülünden bir sınav seçin.");
      return;
    }

    setSmartBusy(true);
    setSmartError(null);
    try {
      const res = await smartImportData({
        entity,
        termId,
        examId: entity === "exam_students" ? Number(selectedExamId) : null,
        sourcePreset,
        duplicateMode,
        dryRun,
        includeTcNo,
        file: selectedFile,
        pastedText,
      });
      setSmartResult(res);
      if (!dryRun) {
        await onRefreshAll(termId);
      }
    } catch (err) {
      setSmartError(
        err instanceof Error ? err.message : "İçe aktarım sırasında hata oluştu."
      );
    } finally {
      setSmartBusy(false);
    }
  };

  const handleBilsaSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !pdfSinifListesi &&
      !pdfOgretmenProg &&
      !pdfSinifProg &&
      !pdfNobetListesi
    ) {
      setBilsaError("En az bir Bilsa/Progmatic PDF belgesi yüklemelisiniz.");
      return;
    }
    setBilsaBusy(true);
    setBilsaError(null);
    setBilsaResult(null);
    try {
      const res = await importBilsaPdfs({
        termName: bilsaTermName,
        schoolName: bilsaSchoolName,
        ogretmenSinifListesi: pdfSinifListesi,
        ogretmenElProgrami: pdfOgretmenProg,
        sinifElProgrami: pdfSinifProg,
        ogretmenNobetListesi: pdfNobetListesi,
      });
      setBilsaResult(res);
      await onRefreshAll(res.term_id, res.version_id);
    } catch (err) {
      setBilsaError(
        err instanceof Error ? err.message : "Bilsa PDF içe aktarma hatası."
      );
    } finally {
      setBilsaBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Üst Kaynak Seçici */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setSourceMode("mebbis_eokul")}
          className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
            sourceMode === "mebbis_eokul"
              ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--shadow-sm)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                e-Okul & MEBBİS Listeleri
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                .xls (HTML), .xlsx, .csv veya kopyala-yapıştır
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceMode("bilsa_pdf")}
          className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
            sourceMode === "bilsa_pdf"
              ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--shadow-sm)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Bilsa / Progmatic PDF
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Öğretmen, Sınıf ve Nöbet PDF çıktılarından tam aktarım
              </div>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceMode("excel_templates")}
          className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
            sourceMode === "excel_templates"
              ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--shadow-sm)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-600/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Excel (.xlsx) Şablonları
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Hazır PARS şablonlarını indirip doldurun
              </div>
            </div>
          </div>
        </button>
      </div>

      {/* 1. KAYNAK: e-Okul / MEBBİS Listeleri */}
      {sourceMode === "mebbis_eokul" && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] space-y-5">
          {!termId && (
            <div className="rounded-lg border border-amber-500/30 bg-[var(--status-warn-bg)] px-4 py-3 text-xs text-[var(--status-warn)] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Liste aktarımı için önce 1. sekmeden bir dönem seçin veya oluşturun. Bilsa PDF sekmesinden doğrudan yeni dönem de açabilirsiniz.
              </span>
            </div>
          )}

          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-2.5">
              1. Aktarılacak Veri Türünü Seçin
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {ENTITY_CARDS.map((card) => {
                const active = entity === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => handleSelectEntity(card)}
                    className={`text-left rounded-lg border p-3 transition-all cursor-pointer ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 hover:bg-[var(--bg-surface-muted)]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {card.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {card.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {entity === "exam_students" && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
              <GraduationCap className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                  Hedef Ortak Sınav (Kelebek)
                </label>
                {exams.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Bu dönemde henüz ortak sınav yok. Önce Sınavlar sayfasından bir sınav oluşturun.
                  </p>
                ) : (
                  <select
                    value={selectedExamId}
                    onChange={(e) => setSelectedExamId(Number(e.target.value))}
                    className="w-full sm:w-80 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.exam_date})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Dosya veya Kopyala-Yapıştır */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <Upload className="w-4 h-4 text-[var(--accent)]" />
                  Dosyadan Yükle (.xlsx, .xls, .csv, .html)
                </span>
                <a
                  href={getImportTemplateUrl(entity)}
                  className="text-[11px] font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  Örnek Şablon
                </a>
              </div>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.html,.htm"
                onChange={handleFileChange}
                className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[var(--accent)] file:text-white hover:file:opacity-90 cursor-pointer"
              />
              {selectedFile && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                  Seçilen dosya: {selectedFile.name} (
                  {(selectedFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
              <p className="text-[11px] text-[var(--text-secondary)]">
                MEBBİS ve e-Okul raporlarını “Excel” (.xls / HTML tablo) veya CSV olarak indirip doğrudan yükleyebilirsiniz.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-4 space-y-2">
              <label className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <ClipboardPaste className="w-4 h-4 text-[var(--accent)]" />
                veya e-Okul / Excel Tablosunu Yapıştır (Ctrl+V)
              </label>
              <textarea
                rows={4}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  setSmartResult(null);
                }}
                placeholder={"Adı Soyadı\tBranş\tKadro\nAyşe Demir\tBilişim Teknolojileri\tAtölye/Lab"}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
              />
            </div>
          </div>

          {/* Seçenekler & Aksiyonlar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2">
                <span className="text-[var(--text-secondary)]">Mevcut Kayıtlar:</span>
                <select
                  value={duplicateMode}
                  onChange={(e) =>
                    setDuplicateMode(e.target.value as "skip" | "update")
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
                >
                  <option value="skip">Aynı İsimdekileri Atla</option>
                  <option value="update">Mevcut Kayıtları Güncelle</option>
                </select>
              </label>

              {entity === "teachers" && (
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeTcNo}
                    onChange={(e) => setIncludeTcNo(e.target.checked)}
                    className="rounded border-[var(--border-subtle)]"
                  />
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-[var(--text-secondary)]">
                    T.C. Kimlik No sütununu da aktar (KVKK için varsayılan kapalı)
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={smartBusy || !termId}
                onClick={() => void runSmart(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold hover:bg-[var(--bg-surface-muted)] disabled:opacity-50 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Önizle (Test Et)
              </button>
              <button
                type="button"
                disabled={smartBusy || !termId || readonly}
                onClick={() => void runSmart(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {smartBusy ? "Aktarılıyor..." : "İçe Aktarmayı Başlat"}
              </button>
            </div>
          </div>

          {smartError && (
            <div className="rounded-lg border border-red-500/30 bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]">
              {smartError}
            </div>
          )}

          {smartResult && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>
                    {smartResult.dry_run
                      ? "Önizleme Sonucu (Henüz Veritabanına Yazılmadı)"
                      : "İçe Aktarım Tamamlandı"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] font-mono">
                    Format: {smartResult.source_format}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok)] font-semibold">
                    +{smartResult.created} Eklenecek
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-semibold">
                    ~{smartResult.updated} Güncellenecek
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                    {smartResult.skipped} Atlandı
                  </span>
                </div>
              </div>

              {smartResult.detected_headers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {smartResult.detected_headers.map((h) => (
                    <span
                      key={h}
                      className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              )}

              {smartResult.warnings.length > 0 && (
                <div className="rounded-lg bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn)]">
                  {smartResult.warnings.join(" ")}
                </div>
              )}

              {smartResult.preview_rows.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-surface-muted)] text-[11px] text-[var(--text-secondary)]">
                      <tr>
                        {Object.keys(smartResult.preview_rows[0]).map((col) => (
                          <th key={col} className="px-3 py-2 font-semibold uppercase">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {smartResult.preview_rows.map((r, i) => (
                        <tr key={i}>
                          {Object.values(r).map((val, j) => (
                            <td key={j} className="px-3 py-1.5 tabular-nums">
                              {String(val)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. KAYNAK: Bilsa / Progmatic PDF */}
      {sourceMode === "bilsa_pdf" && (
        <form
          onSubmit={handleBilsaSubmit}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Bilsa / Progmatic PDF Paketinden Dönem Aktarımı
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Bilsa veya Progmatic’ten aldığınız PDF çıktılarını seçin. Eksik PDF varsa ilgili bölüm güvenle atlanır.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Oluşturulacak Dönem Adı
              </label>
              <input
                type="text"
                required
                value={bilsaTermName}
                onChange={(e) => setBilsaTermName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Okul Adı
              </label>
              <input
                type="text"
                required
                value={bilsaSchoolName}
                onChange={(e) => setBilsaSchoolName(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                label: "1. Öğretmen Sınıf Listesi (OgretmenSinifListesi.pdf)",
                desc: "Öğretmen adları, branş kodları ve sınıf rehberlikleri",
                file: pdfSinifListesi,
                setter: setPdfSinifListesi,
              },
              {
                label: "2. Öğretmen El Programı (OgretmenElProgrami.pdf)",
                desc: "Eksik öğretmen tamamlama ve saat doğrulama",
                file: pdfOgretmenProg,
                setter: setPdfOgretmenProg,
              },
              {
                label: "3. Sınıf El Programı (SinifElProgrami.pdf)",
                desc: "Şubeler, dersler, atamalar ve haftalık ders programı",
                file: pdfSinifProg,
                setter: setPdfSinifProg,
              },
              {
                label: "4. Öğretmen Nöbet Listesi (OgretmenNobetListesi.pdf)",
                desc: "Bina bazlı nöbet yerleri ve günlük nöbet dağılımı",
                file: pdfNobetListesi,
                setter: setPdfNobetListesi,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-3.5 space-y-1.5"
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {item.label}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {item.desc}
                </div>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => item.setter(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-[var(--text-secondary)] pt-1 file:mr-2.5 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[var(--bg-surface)] file:text-[var(--text-primary)] file:border file:border-[var(--border-subtle)] cursor-pointer"
                />
                {item.file && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                    Hazır: {item.file.name}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={bilsaBusy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {bilsaBusy
                ? "PDF Belgeleri İşleniyor..."
                : "Bilsa PDF'lerinden Dönemi Oluştur"}
            </button>
          </div>

          {bilsaError && (
            <div className="rounded-lg border border-red-500/30 bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]">
              {bilsaError}
            </div>
          )}

          {bilsaResult && (
            <div className="rounded-xl border border-emerald-500/30 bg-[var(--status-ok-bg)]/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--status-ok)]">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  Bilsa PDF aktarımı tamamlandı ve yeni dönem aktif edildi!
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
                {[
                  ["Öğretmen", bilsaResult.teachers],
                  ["Şube", bilsaResult.classes],
                  ["Ders", bilsaResult.subjects],
                  ["Atama", bilsaResult.assignments],
                  ["Ders Slotu", bilsaResult.timetable_slots],
                  ["Nöbet Yeri", bilsaResult.duty_locations],
                  ["Nöbet", bilsaResult.duty_assignments],
                ].map(([lbl, val]) => (
                  <div
                    key={String(lbl)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                  >
                    <div className="text-base font-bold tabular-nums">
                      {val}
                    </div>
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      {lbl}
                    </div>
                  </div>
                ))}
              </div>
              {bilsaResult.warnings.length > 0 && (
                <div className="text-[11px] text-[var(--status-warn)]">
                  Notlar: {bilsaResult.warnings.join(" ")}
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* 3. KAYNAK: Excel (.xlsx) Şablonları */}
      {sourceMode === "excel_templates" && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Hazır Excel (.xlsx) İçe Aktarım Şablonları
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              İstediğiniz şablonu indirin, Excel veya LibreOffice Calc ile doldurun ve ilk sekmeden yükleyerek önizleyin.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {TEMPLATE_ITEMS.map((item) => (
              <div
                key={item.entity}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Users className="w-4 h-4 text-[var(--accent)]" />
                    {item.title}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {item.desc}
                  </p>
                  <div className="text-[11px] font-mono text-[var(--text-secondary)] mt-2 bg-[var(--bg-surface)] rounded px-2.5 py-1.5 border border-[var(--border-subtle)]">
                    {item.columns}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={getImportTemplateUrl(item.entity)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold hover:opacity-95"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Şablonu İndir (.xlsx)
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setEntity(item.entity);
                      setSourcePreset("excel");
                      setSourceMode("mebbis_eokul");
                    }}
                    className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Dosya Yüklemeye Geç →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
