import { useCallback, useEffect, useState } from "react";
import { Download, HardDrive, RotateCcw, Save } from "lucide-react";
import type { AcademicTerm, ProgramVersion } from "../types/definitions";
import {
  createBackup,
  getReportUrl,
  listBackups,
  restoreBackup,
  type BackupItem,
} from "../services/api";

interface SettingsProps {
  selectedTerm: AcademicTerm | null;
  selectedVersion: ProgramVersion | null;
}

export function Settings({ selectedTerm, selectedVersion }: SettingsProps) {
  const [targetDir, setTargetDir] = useState("");
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadBackups = useCallback(async () => {
    const data = await listBackups(targetDir.trim() || undefined);
    setBackups(data);
  }, [targetDir]);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleBackup = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const b = await createBackup("manual", targetDir.trim() || undefined);
      setMsg(`Yedek oluşturuldu: ${b.filename}`);
      await loadBackups();
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (filename: string) => {
    if (
      !window.confirm(
        `"${filename}" yedeğinden geri yükleme yapılacak. Mevcut durumun güvenlik yedeği otomatik alınacaktır. Devam edilsin mi?`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await restoreBackup(filename, targetDir.trim() || undefined);
      setMsg(`"${filename}" yedeği başarıyla geri yüklendi.`);
      await loadBackups();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Ayarlar ve Yedekleme Merkezi
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          SQLite veritabanı otomatik olarak her dağıtım ve ek ders hesaplaması
          öncesinde tarih damgalı yedeklenir.
        </p>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {msg}
        </div>
      )}

      {/* Manuel Yedekleme & Geri Yükleme */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <HardDrive className="w-5 h-5 text-[var(--accent)]" />
          <h2 className="text-base font-display font-semibold">
            Veritabanı Yedekleme ve Geri Yükleme
          </h2>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            placeholder="Yedek Klasörü veya USB Yolu (Boş bırakılırsa: backend/backups)"
            value={targetDir}
            onChange={(e) => setTargetDir(e.target.value)}
            className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBackup()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Şimdi Yedek Al
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <th className="py-2 pr-3">Yedek Dosyası</th>
                <th className="py-2 pr-3">Boyut</th>
                <th className="py-2 pr-3">Oluşturulma</th>
                <th className="py-2 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {backups.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-4 text-center text-[var(--text-secondary)]"
                  >
                    Henüz yedek dosyası bulunmuyor.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr
                    key={b.filename}
                    className="border-b border-[var(--border-subtle)] last:border-0"
                  >
                    <td className="py-2 pr-3 font-medium">{b.filename}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      {(b.size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-[var(--text-secondary)]">
                      {b.created_at.replace("T", " ").slice(0, 19)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestore(b.filename)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Geri Yükle
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hızlı Resmi Raporlar */}
      {selectedTerm && selectedVersion && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-base font-display font-semibold">
            Hızlı Resmi Çıktılar ({selectedTerm.name})
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <a
              href={getReportUrl(
                `/api/reports/timetable/master-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&page_size=A3`
              )}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5" />
              Okul Çarşaf Programı (A3 PDF)
            </a>
            <a
              href={getReportUrl(
                `/api/reports/timetable/teacher-handouts-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&per_page=2`
              )}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5" />
              Öğretmen El Programları (2'li A4 PDF)
            </a>
            <a
              href={getReportUrl(
                `/api/reports/timetable/door-pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&mode=room`
              )}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5" />
              Atölye Kapı Programları (PDF)
            </a>
            <a
              href={getReportUrl(
                `/api/reports/personal-zip?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&year=2026&month=11`
              )}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Download className="w-3.5 h-3.5" />
              Kişiye Özel Toplu PDF Paketi (ZIP)
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
