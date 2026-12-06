import type { ReactNode } from "react";
import {
  Bell,
  BookMarked,
  BookOpenCheck,
  Briefcase,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  Home,
  Lock,
  Monitor,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  UserMinus,
} from "lucide-react";
import type { AcademicTerm, ProgramVersion } from "../types/definitions";

export type NavKey =
  | "dashboard"
  | "definitions"
  | "timetable"
  | "duty"
  | "leaves"
  | "ekders"
  | "courses"
  | "exams"
  | "ibe"
  | "bell"
  | "kiosk"
  | "settings";

export interface NavItem {
  key: NavKey;
  label: string;
  icon: typeof Home;
}

export const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Ana Sayfa", icon: Home },
  { key: "definitions", label: "Tanımlamalar", icon: BookOpenCheck },
  { key: "timetable", label: "Ders Dağıtım", icon: CalendarDays },
  { key: "duty", label: "Nöbet Dağıtım", icon: Shield },
  { key: "leaves", label: "İzin / Rapor", icon: UserMinus },
  { key: "ekders", label: "Ek Ders", icon: Calculator },
  { key: "courses", label: "Kurs & Egzersiz", icon: BookMarked },
  { key: "exams", label: "Sınavlar", icon: ClipboardCheck },
  { key: "ibe", label: "İşletme / İBE", icon: Briefcase },
  { key: "bell", label: "Okul Zili", icon: Bell },
  { key: "kiosk", label: "Dijital Pano", icon: Monitor },
  { key: "settings", label: "Ayarlar", icon: Settings },
];

export type ConnectionState = "checking" | "connected" | "error";

interface LayoutProps {
  activeNav: NavKey;
  onSelectNav: (key: NavKey) => void;
  terms: AcademicTerm[];
  selectedTermId: number | null;
  onSelectTerm: (termId: number) => void;
  versions: ProgramVersion[];
  selectedVersionId: number | null;
  onSelectVersion: (versionId: number) => void;
  connectionState: ConnectionState;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenCommandPalette: () => void;
  children: ReactNode;
}

function formatTodayTr(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function Layout({
  activeNav,
  onSelectNav,
  terms,
  selectedTermId,
  onSelectTerm,
  versions,
  selectedVersionId,
  onSelectVersion,
  connectionState,
  sidebarCollapsed,
  onToggleSidebar,
  darkMode,
  onToggleDarkMode,
  onOpenCommandPalette,
  children,
}: LayoutProps) {
  const todayStr = formatTodayTr();
  const selectedTerm = terms.find((t) => t.id === selectedTermId) ?? null;

  const statusBadge = {
    checking: {
      label: "Kontrol ediliyor",
      dotClass: "bg-amber-500 animate-pulse",
      pillClass:
        "bg-[var(--status-warn-bg)] text-[var(--status-warn)] border-amber-500/20",
    },
    connected: {
      label: "Bağlı",
      dotClass: "bg-emerald-500",
      pillClass:
        "bg-[var(--status-ok-bg)] text-[var(--status-ok)] border-emerald-500/20",
    },
    error: {
      label: "Bağlantı Hatası",
      dotClass: "bg-rose-500",
      pillClass:
        "bg-[var(--status-err-bg)] text-[var(--status-err)] border-rose-500/20",
    },
  }[connectionState];

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Sol Navigasyon Menüsü */}
      <aside
        className={`${
          sidebarCollapsed ? "w-[72px]" : "w-64"
        } sticky top-0 h-screen shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col transition-[width] duration-200 z-20`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-white flex items-center justify-center shrink-0 font-display font-bold text-sm tracking-tight shadow-[var(--shadow-sm)]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="leading-tight truncate">
                <div className="font-display font-bold text-sm tracking-tight">
                  PARS
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                  Pardus Akıllı Okul Sistemi
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? "Menüyü genişlet" : "Menüyü daralt"}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Ana menü">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectNav(item.key)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer ${
                  isActive
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                } ${sidebarCollapsed ? "justify-center px-2" : ""}`}
              >
                {isActive && !sidebarCollapsed && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[var(--accent)]"
                  />
                )}
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
          {!sidebarCollapsed ? (
            <div>
              <div className="flex items-center justify-between">
                <span>Çevrimdışı Sürüm</span>
                <span className="tabular-nums font-medium">v0.1.0</span>
              </div>
              <div className="mt-1 text-[10px] opacity-80 truncate">
                Geliştirici: Efrail DÖKME
              </div>
            </div>
          ) : (
            <div className="text-center tabular-nums font-medium">v0.1</div>
          )}
        </div>
      </aside>

      {/* Ana İçerik Alanı */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Üst Bar */}
        <header className="sticky top-0 z-30 min-h-16 py-2 px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 backdrop-blur-md shadow-[var(--shadow-xs)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <select
              aria-label="Eğitim-Öğretim Dönemi"
              value={selectedTermId ?? ""}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val) onSelectTerm(val);
              }}
              disabled={terms.length === 0}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] max-w-[240px] truncate"
            >
              {terms.length === 0 ? (
                <option value="">Dönem Tanımlı Değil</option>
              ) : (
                terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.is_active ? "(Aktif)" : t.is_readonly ? "(Arşiv)" : ""}
                  </option>
                ))
              )}
            </select>

            {versions.length > 0 && (
              <select
                aria-label="Program Sürümü"
                value={selectedVersionId ?? ""}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val) onSelectVersion(val);
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] max-w-[220px] truncate"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} (
                    {v.status === "active"
                      ? "Yürürlükte"
                      : v.status === "draft"
                        ? "Taslak"
                        : "Geçmiş"}
                    )
                  </option>
                ))}
              </select>
            )}

            {selectedTerm?.is_readonly && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--status-warn-bg)] text-[var(--status-warn)] text-xs font-medium">
                <Lock className="w-3.5 h-3.5" />
                Salt-Okunur Arşiv
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--accent)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Hızlı Arama (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Hızlı Ara...</span>
              <kbd className="hidden lg:inline px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] text-[10px] font-mono">
                Ctrl+K
              </kbd>
            </button>

            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-md bg-[var(--bg-surface-muted)] text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              {todayStr}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${statusBadge.pillClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${statusBadge.dotClass}`} />
              <span>{statusBadge.label}</span>
            </span>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? "Açık temaya geç" : "Koyu temaya geç"}
              className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
