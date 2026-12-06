import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Database,
  GitBranch,
  GraduationCap,
  Info,
  Monitor,
  RefreshCw,
  ServerCrash,
  Shield,
  Sparkles,
  UserCheck,
  UserMinus,
  Users,
} from "lucide-react";
import type { NavKey } from "../components/Layout";
import type { HealthResponse } from "../types/health";
import type {
  AcademicTerm,
  ProgramVersion,
  TermSummaryStats,
} from "../types/definitions";
import type { LiveStatusResponse, SmartInsightsResponse } from "../types/smart";
import { getLiveStatus, getSmartInsights } from "../services/api";
import { WEEKDAYS_TR } from "../utils/date";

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
  onNavigate: (nav: NavKey) => void;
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
  onNavigate,
}: DashboardProps) {
  const [insightsData, setInsightsData] = useState<SmartInsightsResponse | null>(null);
  const [liveData, setLiveData] = useState<LiveStatusResponse | null>(null);
  const [liveDay, setLiveDay] = useState<number>(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d - 1 : 0;
  });
  const [livePeriod, setLivePeriod] = useState<number>(1);
  const [branchFilter, setBranchFilter] = useState<string>("");

  useEffect(() => {
    if (!selectedTerm) {
      setInsightsData(null);
      return;
    }
    void getSmartInsights(selectedTerm.id, activeVersion?.id).then(setInsightsData);
  }, [selectedTerm, activeVersion]);

  useEffect(() => {
    if (!selectedTerm) {
      setLiveData(null);
      return;
    }
    void getLiveStatus(selectedTerm.id, activeVersion?.id, liveDay, livePeriod).then(
      setLiveData
    );
  }, [selectedTerm, activeVersion, liveDay, livePeriod]);

  const filteredFreeTeachers = useMemo(() => {
    if (!liveData) return [];
    const q = branchFilter.trim().toLocaleLowerCase("tr");
    if (!q) return liveData.free_teachers;
    return liveData.free_teachers.filter(
      (t) =>
        t.branch.toLocaleLowerCase("tr").includes(q) ||
        t.full_name.toLocaleLowerCase("tr").includes(q)
    );
  }, [liveData, branchFilter]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Sistem Genel Durumu
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            PARS — Pardus Akıllı Okul Yönetim Sistemi yerel sunucu ve aktif dönem özeti • Geliştirici: Efrail DÖKME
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

      {/* Hızlı İşlemler + Dönem Hazırlık Adımları + Akıllı Okul Denetimi */}
      {selectedTerm && (
        <>
          {summary && (
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-display font-semibold text-[var(--text-primary)]">
                  Dönem Hazırlık Adımları
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Eksik adımlara tıklayarak doğrudan ilgili ekrana geçebilirsiniz.
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {(
                  [
                    {
                      label: "Dönem & Sürüm",
                      done: summary.program_versions > 0,
                      action: onGoDefinitions,
                    },
                    {
                      label: "Öğretmenler",
                      done: summary.teachers_active > 0,
                      action: onGoDefinitions,
                    },
                    {
                      label: "Sınıflar & Dersler",
                      done: summary.classes > 0 && summary.subjects > 0,
                      action: onGoDefinitions,
                    },
                    {
                      label: "Ders Atamaları",
                      done: summary.assignments > 0,
                      action: onGoDefinitions,
                    },
                    {
                      label: "Ders Dağıtım",
                      done: summary.assignments > 0 && Boolean(activeVersion),
                      action: () => onNavigate("timetable"),
                      isTarget: true,
                    },
                  ] as {
                    label: string;
                    done: boolean;
                    action: () => void;
                    isTarget?: boolean;
                  }[]
                ).map((step, idx) => (
                  <button
                    key={step.label}
                    type="button"
                    onClick={step.action}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      step.done
                        ? "border-emerald-500/25 bg-[var(--status-ok-bg)]/60 text-[var(--status-ok)] hover:bg-[var(--status-ok-bg)]"
                        : "border-amber-500/30 bg-[var(--status-warn-bg)]/60 text-[var(--status-warn)] hover:bg-[var(--status-warn-bg)]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span className="tabular-nums opacity-75">
                        {idx + 1}.
                      </span>
                      <span className="truncate">{step.label}</span>
                    </span>
                    {step.done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="flex flex-wrap gap-2">
            {(
              [
                { key: "timetable", label: "Ders Programı", icon: CalendarDays },
                { key: "duty", label: "Nöbet Çizelgesi", icon: Shield },
                { key: "leaves", label: "İzin / Görevlendirme", icon: UserMinus },
                { key: "ekders", label: "Ek Ders Hesapla", icon: Calculator },
                { key: "exams", label: "Sınav & Sorumluluk", icon: ClipboardCheck },
                { key: "kiosk", label: "Dijital Pano", icon: Monitor },
              ] as const
            ).map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.key}
                  type="button"
                  onClick={() => onNavigate(act.key)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-xs font-medium transition-colors cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{act.label}</span>
                </button>
              );
            })}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Akıllı Okul Denetimi & Öneriler */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-display font-semibold">
                    Akıllı Okul Denetimi ve Öneriler
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Bina geçişleri, MEB ders yükü sınırları ve nöbet kapsama analizi
                  </p>
                </div>
                {insightsData && (
                  <span className="px-2.5 py-1 rounded-md bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[11px] font-medium tabular-nums">
                    {insightsData.stats.active_buildings} Bina ·{" "}
                    {insightsData.stats.total_placed_slots} Ders Saati
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {!insightsData ? (
                  <div className="text-xs text-[var(--text-secondary)] py-4">
                    Analiz yükleniyor...
                  </div>
                ) : (
                  insightsData.insights.map((ins, idx) => {
                    const tone =
                      ins.severity === "error"
                        ? "border-rose-500/30 bg-[var(--status-err-bg)] text-[var(--status-err)]"
                        : ins.severity === "warning"
                          ? "border-amber-500/30 bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                          : ins.severity === "ok"
                            ? "border-emerald-500/30 bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)]";
                    const Icon =
                      ins.severity === "ok"
                        ? CheckCircle2
                        : ins.severity === "info"
                          ? Info
                          : AlertTriangle;
                    return (
                      <div
                        key={idx}
                        className={`rounded-lg border p-3 flex items-start justify-between gap-3 ${tone}`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold">{ins.title}</div>
                            <div className="text-[11px] opacity-90 mt-0.5">
                              {ins.detail}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate(ins.action_nav as NavKey)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg-surface)]/90 border border-current/20 text-[11px] font-medium shrink-0 cursor-pointer hover:opacity-85"
                        >
                          <span>{ins.action_label}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Anlık Boş Öğretmen & Nöbetçi Bulucu */}
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-display font-semibold flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[var(--accent)]" />
                    Anlık Boş Öğretmen &amp; Nöbetçi Bulucu
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    İzinli öğretmen yerine görevlendirme için en az yüklü boş öğretmenler
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={liveDay}
                    onChange={(e) => setLiveDay(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium"
                  >
                    {WEEKDAYS_TR.map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={livePeriod}
                    onChange={(e) => setLivePeriod(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium tabular-nums"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((p) => (
                      <option key={p} value={p}>
                        {p}. Ders
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  placeholder="Branş veya ad ile filtrele (Örn: Matematik, ELK)..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                />
                {liveData && (
                  <span className="text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                    {filteredFreeTeachers.length} boş • {liveData.busy_count} sınıf derste
                  </span>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]">
                {filteredFreeTeachers.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[var(--text-secondary)]">
                    Seçili saatte uygun boş öğretmen bulunamadı.
                  </div>
                ) : (
                  filteredFreeTeachers.slice(0, 20).map((t) => (
                    <div
                      key={t.id}
                      className="px-3 py-1.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-medium">{t.full_name}</span>
                        <span className="text-[var(--text-secondary)] ml-2">
                          {t.branch}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px] tabular-nums">
                        Günlük: {t.daily_load}s
                      </span>
                    </div>
                  ))
                )}
              </div>

              {liveData && liveData.duty_teachers.length > 0 && (
                <div className="pt-1">
                  <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                    {WEEKDAYS_TR[liveDay].label} Nöbetçileri ({liveData.duty_teachers.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {liveData.duty_teachers.map((dt, idx) => (
                      <span
                        key={`${dt.teacher_id}-${idx}`}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-app)] border border-[var(--border-subtle)] text-[11px]"
                      >
                        <strong>{dt.teacher_name}</strong> · {dt.location_name} ({dt.building})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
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
