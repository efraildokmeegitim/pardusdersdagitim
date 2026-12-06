import { useEffect, useRef, useState } from "react";
import { BookOpen, Building2, GraduationCap, Search, Shield, Users, X } from "lucide-react";
import type { NavKey } from "./Layout";
import { NAV_ITEMS } from "./Layout";
import type { GlobalSearchResponse } from "../types/smart";
import { globalSearch } from "../services/api";

interface CommandPaletteProps {
  open: boolean;
  termId: number | null;
  onClose: () => void;
  onNavigate: (nav: NavKey) => void;
  onJumpToTimetable: (viewMode: "class" | "teacher" | "room", entityId: number) => void;
}

export function CommandPalette({
  open,
  termId,
  onClose,
  onNavigate,
  onJumpToTimetable,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setResults(null);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !termId || query.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(() => {
      setLoading(true);
      void globalSearch(termId, query.trim())
        .then(setResults)
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [open, termId, query]);

  if (!open) return null;

  const hasAnyHit =
    results &&
    (results.teachers.length > 0 ||
      results.classes.length > 0 ||
      results.rooms.length > 0 ||
      results.subjects.length > 0 ||
      results.duty_locations.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
            }}
            placeholder="Öğretmen, şube, derslik, ders veya modül ara... (Esc ile kapat)"
            className="flex-1 bg-transparent text-sm focus:outline-none text-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-3 space-y-4">
          {query.trim().length < 2 ? (
            <div>
              <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Hızlı Modül Geçişi
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        onNavigate(item.key);
                        onClose();
                      }}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:border-[var(--accent)] text-xs font-medium text-left transition-colors cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : loading ? (
            <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
              Aranıyor...
            </div>
          ) : !hasAnyHit ? (
            <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
              &quot;{query}&quot; için eşleşen kayıt bulunamadı.
            </div>
          ) : (
            <>
              {results!.teachers.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Öğretmenler (Ders Programını Aç)
                  </div>
                  {results!.teachers.map((t) => (
                    <div
                      key={`t-${t.id}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-app)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToTimetable("teacher", t.id);
                          onClose();
                        }}
                        className="flex-1 flex items-center justify-between text-sm text-left cursor-pointer min-w-0"
                      >
                        <span className="font-medium truncate">{t.full_name}</span>
                        <span className="text-xs text-[var(--text-secondary)] shrink-0 ml-2">
                          {t.branch}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate("definitions");
                          onClose();
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer shrink-0"
                      >
                        Tanımlamalar
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {results!.classes.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Sınıflar / Şubeler (Ders Programını Aç)
                  </div>
                  {results!.classes.map((c) => (
                    <div
                      key={`c-${c.id}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-app)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToTimetable("class", c.id);
                          onClose();
                        }}
                        className="flex-1 flex items-center justify-between text-sm text-left cursor-pointer min-w-0"
                      >
                        <span className="font-medium truncate">{c.name}</span>
                        <span className="text-xs text-[var(--text-secondary)] shrink-0 ml-2">
                          {c.building} • {c.grade_level}. Sınıf
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate("definitions");
                          onClose();
                        }}
                        className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer shrink-0"
                      >
                        Tanımlamalar
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {results!.rooms.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5" />
                    Derslik &amp; Atölyeler
                  </div>
                  {results!.rooms.map((r) => (
                    <button
                      key={`r-${r.id}`}
                      type="button"
                      onClick={() => {
                        onJumpToTimetable("room", r.id);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--bg-app)] text-sm text-left cursor-pointer"
                    >
                      <span className="font-medium">{r.name}</span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {r.building} • {r.room_type}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results!.duty_locations.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    Nöbet Yerleri
                  </div>
                  {results!.duty_locations.map((l) => (
                    <button
                      key={`d-${l.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate("duty");
                        onClose();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--bg-app)] text-sm text-left cursor-pointer"
                    >
                      <span className="font-medium">{l.name}</span>
                      <span className="text-xs text-[var(--text-secondary)]">{l.building}</span>
                    </button>
                  ))}
                </div>
              )}

              {results!.subjects.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Dersler
                  </div>
                  {results!.subjects.map((s) => (
                    <button
                      key={`s-${s.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate("definitions");
                        onClose();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--bg-app)] text-sm text-left cursor-pointer"
                    >
                      <span className="font-medium">{s.name}</span>
                      <span className="text-xs text-[var(--text-secondary)]">{s.short_code}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-app)]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] font-mono">
                Ctrl+K
              </kbd>{" "}
              Hızlı Ara
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] font-mono">
                Alt+←/→
              </kbd>{" "}
              Önceki / Sonraki
            </span>
          </div>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] font-mono">
              Esc
            </kbd>{" "}
            Kapat
          </span>
        </div>
      </div>
    </div>
  );
}
