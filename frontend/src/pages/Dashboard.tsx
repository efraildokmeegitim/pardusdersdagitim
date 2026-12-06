import {
  CheckCircle2,
  Database,
  HardDrive,
  Network,
  RefreshCw,
  ServerCrash,
  Layers,
} from "lucide-react";
import type { HealthResponse } from "../types/health";

interface DashboardProps {
  health: HealthResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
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
}: DashboardProps) {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Sistem Genel Durumu
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Pardus Okul Yönetim Sistemi (POYS) yerel sunucu ve veritabanı bağlantısı
          </p>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          <span>Bağlantıyı Yenile</span>
        </button>
      </div>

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

      {/* Mimari Hazırlık Kartları */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2.5 text-[var(--accent)] font-display font-semibold text-sm">
            <HardDrive className="w-4 h-4" />
            <span>%100 Çevrimdışı Altyapı</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
            Tüm yazı tipleri, simgeler ve veritabanı dosyaları okul sunucusunda
            yerel olarak barındırılır. İnternet bağlantısı olmadan çalışır.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2.5 text-[var(--accent)] font-display font-semibold text-sm">
            <Network className="w-4 h-4" />
            <span>Çoklu İdareci Erişimi (WAL)</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
            SQLite WAL modu sayesinde birden fazla müdür yardımcısı aynı okul
            ağından eşzamanlı olarak veri görüntüleyip düzenleyebilir.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center gap-2.5 text-[var(--accent)] font-display font-semibold text-sm">
            <Layers className="w-4 h-4" />
            <span>Sonraki Adım: Faz 1</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
            Bir sonraki fazda Dönem Arşivi, Okul/Zil Saatleri, Alan/Atölye,
            Öğretmen ve Sınıf tanımlamaları ile örnek MTAL verisi eklenecektir.
          </p>
        </div>
      </section>
    </div>
  );
}
