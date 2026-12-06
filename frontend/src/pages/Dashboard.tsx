import {
  Building2,
  CheckCircle2,
  Database,
  GitBranch,
  GraduationCap,
  RefreshCw,
  ServerCrash,
  Sparkles,
  Users,
} from "lucide-react";
import type { HealthResponse } from "../types/health";
import type {
  AcademicTerm,
  ProgramVersion,
  TermSummaryStats,
} from "../types/definitions";

interface DashboardProps {
  health: HealthResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  selectedTerm: AcademicTerm | null;
  activeVersion: ProgramVersion | null;
  summary: TermSummaryStats | null;
  seeding: boolean;
  onSeedDemo: () => void;
  onGoDefinitions: () => void;
}

function formatServerDateTimeTr(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${dd}.${mm}.${yyyy} ${hh}:${min}:${ss}`;
}

export function Dashboard({
  health,
  loading,
  error,
  onRetry,
  selectedTerm,
  activeVersion,
  summary,
  seeding,
  onSeedDemo,
  onGoDefinitions,
}: DashboardProps) {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Sistem Genel Durumu
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Pardus Okul Yönetim Sistemi (POYS) yerel sunucu ve aktif dönem özeti
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {!selectedTerm && (
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {seeding ? "Yükleniyor..." : "Örnek MTAL Verisi Yükle"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Yenile</span>
          </button>
        </div>
      </div>

      {/* Aktif Dönem ve İstatistikler */}
      {selectedTerm && summary ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Aktif Öğretmen</span>
              <Users className="w-4 h-4 text-[var(--accent)]" />
            </div>
            <div className="mt-2 text-2xl font-display font-bold tabular-nums">
              {summary.teachers_active}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              Dönem içi ayrılan: {summary.teachers_inactive}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Şube / Sınıf</span>
              <GraduationCap className="w-4 h-4 text-[var(--accent)]" />
            </div>
            <div className="mt-2 text-2xl font-display font-bold tabular-nums">
              {summary.classes}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              Tanımlı ders: {summary.subjects}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Derslik & Atölye</span>
              <Building2 className="w-4 h-4 text-[var(--accent)]" />
            </div>
            <div className="mt-2 text-2xl font-display font-bold tabular-nums">
              {summary.rooms}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              MTAL Alanı: {summary.departments}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Program Sürümü</span>
              <GitBranch className="w-4 h-4 text-[var(--accent)]" />
            </div>
            <div className="mt-2 text-2xl font-display font-bold tabular-nums">
              {summary.program_versions}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)] truncate">
              {activeVersion ? activeVersion.name : "Seçili sürüm yok"}
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-semibold">
              Henüz Eğitim-Öğretim Dönemi Tanımlanmamış
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Hızlıca test etmek için gerçekçi MTAL örnek verisini yükleyebilir
              veya Tanımlamalar sayfasından yeni dönem oluşturabilirsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoDefinitions}
            className="px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-sm font-medium cursor-pointer shrink-0"
          >
            Tanımlamalara Git
          </button>
        </section>
      )}

      {/* Canlı Sistem Sağlık Kartı */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xs">
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold">
                API ve SQLite Bağlantı Durumu
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                <code>/api/health</code> canlı doğrulaması
              </p>
            </div>
          </div>

          {health && !error && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--status-ok-bg)] text-[var(--status-ok)]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Sistem Çalışıyor
            </span>
          )}
        </div>

        {loading && !health ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-20 rounded-lg bg-[var(--bg-surface-muted)]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-lg border border-rose-500/25 bg-[var(--status-err-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-[var(--status-err)]">
              <ServerCrash className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold">
                  Backend sunucusuna ulaşılamadı
                </div>
                <div className="text-xs opacity-90 mt-0.5">{error}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="px-3.5 py-1.5 rounded-md bg-[var(--status-err)] text-white text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer self-start sm:self-auto"
            >
              Yeniden Dene
            </button>
          </div>
        ) : health ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-secondary)]">
                Veritabanı Bağlantısı
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[var(--status-ok)]">
                {health.database.connected ? "Aktif (Bağlı)" : "Bağlı Değil"}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-secondary)]">
                SQLite Günlük Modu
              </div>
              <div className="mt-1.5 text-sm font-semibold uppercase tabular-nums">
                {health.database.journal_mode}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-secondary)]">
                Uygulama Sürümü
              </div>
              <div className="mt-1.5 text-sm font-semibold tabular-nums">
                v{health.version}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-secondary)]">
                Sunucu Saati
              </div>
              <div className="mt-1.5 text-sm font-semibold tabular-nums">
                {formatServerDateTimeTr(health.server_time)}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
