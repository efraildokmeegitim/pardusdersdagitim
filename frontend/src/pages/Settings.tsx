import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Download,
  HardDrive,
  History,
  Megaphone,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { AcademicTerm, ProgramVersion } from "../types/definitions";
import type {
  AnnouncementRecord,
  AuditLogRecord,
  UserRecord,
} from "../types/ibe_kiosk";
import {
  createAnnouncement,
  createBackup,
  createUser,
  deleteAnnouncement,
  getReportUrl,
  listAnnouncements,
  listAuditLogs,
  listBackups,
  listUsers,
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
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [newUsername, setNewUsername] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<UserRecord["role"]>("Müdür Yardımcısı");
  const [newPassword, setNewPassword] = useState("");

  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");

  const loadBackups = useCallback(async () => {
    const [bData, uData, logData] = await Promise.all([
      listBackups(targetDir.trim() || undefined),
      listUsers(),
      listAuditLogs(50),
    ]);
    setBackups(bData);
    setUsers(uData);
    setAuditLogs(logData);
    if (selectedTerm) {
      setAnnouncements(await listAnnouncements(selectedTerm.id));
    }
  }, [targetDir, selectedTerm]);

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

      {/* Dijital Pano Duyuruları */}
      {selectedTerm && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-base font-display font-semibold">
              Öğretmenler Odası Dijital Pano Duyuruları
            </h2>
          </div>
          {!selectedTerm.is_readonly && (
            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (!annTitle.trim()) return;
                await createAnnouncement({
                  term_id: selectedTerm.id,
                  title: annTitle.trim(),
                  body: annBody.trim(),
                  is_active: true,
                });
                setAnnTitle("");
                setAnnBody("");
                await loadBackups();
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="text"
                required
                placeholder="Duyuru Başlığı"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              />
              <input
                type="text"
                placeholder="Duyuru Metni"
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Duyuru Ekle
              </button>
            </form>
          )}
          <div className="space-y-1.5">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-lg bg-[var(--bg-app)] px-3 py-2 text-xs"
              >
                <div>
                  <strong>{a.title}</strong> {a.body ? `— ${a.body}` : ""}
                </div>
                {!selectedTerm.is_readonly && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteAnnouncement(a.id);
                      await loadBackups();
                    }}
                    className="text-[var(--status-err)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Yerel Kullanıcılar & Roller */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-base font-display font-semibold">
            Yerel Kullanıcılar ve Yetki Rolleri
          </h2>
        </div>
        <form
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            if (!newUsername.trim() || !newFullName.trim() || !newPassword) return;
            await createUser({
              username: newUsername.trim(),
              full_name: newFullName.trim(),
              role: newRole,
              password: newPassword,
            });
            setNewUsername("");
            setNewFullName("");
            setNewPassword("");
            await loadBackups();
          }}
          className="grid grid-cols-1 sm:grid-cols-5 gap-2"
        >
          <input
            type="text"
            required
            placeholder="Kullanıcı Adı"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
          />
          <input
            type="text"
            required
            placeholder="Ad Soyad"
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as UserRecord["role"])}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
          >
            <option value="Müdür">Müdür</option>
            <option value="Müdür Yardımcısı">Müdür Yardımcısı</option>
            <option value="Alan Şefi">Alan Şefi</option>
          </select>
          <input
            type="password"
            required
            placeholder="Parola"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Kullanıcı Ekle
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {users.map((u) => (
            <span
              key={u.id}
              className="px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <strong>{u.username}</strong> ({u.full_name}) — {u.role}
            </span>
          ))}
        </div>
      </section>

      {/* İşlem Günlüğü (Audit Logs) */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-base font-display font-semibold">
            İşlem Günlüğü (Denetim İzi)
          </h2>
        </div>
        <div className="max-h-56 overflow-y-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                <th className="py-1.5 pr-3">Tarih</th>
                <th className="py-1.5 pr-3">Kullanıcı</th>
                <th className="py-1.5 pr-3">İşlem</th>
                <th className="py-1.5 pr-3">Detay</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr
                  key={log.id}
                  className="border-b border-[var(--border-subtle)] last:border-0"
                >
                  <td className="py-1.5 pr-3 tabular-nums text-[var(--text-secondary)]">
                    {log.created_at.replace("T", " ").slice(0, 19)}
                  </td>
                  <td className="py-1.5 pr-3">
                    {log.username} ({log.user_role})
                  </td>
                  <td className="py-1.5 pr-3 font-medium">{log.action}</td>
                  <td className="py-1.5 pr-3 text-[var(--text-secondary)]">
                    {log.old_value ? `${log.old_value} -> ` : ""}
                    {log.new_value ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
