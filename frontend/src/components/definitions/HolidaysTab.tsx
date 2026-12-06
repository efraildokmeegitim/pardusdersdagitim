import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarOff, ChevronDown, ChevronUp, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import type { CalendarEvent } from "../../types/definitions";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  listCalendarEvents,
  seedTrHolidays,
  updateCalendarEvent,
} from "../../services/api";
import { formatDateTr } from "../../utils/date";

interface HolidaysTabProps {
  termId: number;
  readonly: boolean;
}

function calcDaysInclusive(startIso: string, endIso: string): number {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.round((e - s) / 86400000) + 1;
}

function getEkdersBadge(effect: CalendarEvent["ekders_effect"]): {
  label: string;
  cls: string;
} {
  if (effect === "kesilir") {
    return {
      label: "Ek Ders Kesilir",
      cls: "bg-[var(--status-err-bg)] text-[var(--status-err)]",
    };
  }
  if (effect === "odenecek") {
    return {
      label: "Tam Ödenir",
      cls: "bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
    };
  }
  if (effect === "seminer_15") {
    return {
      label: "Seminer (Günde 3s / Haftada 15s)",
      cls: "bg-[var(--accent-soft)] text-[var(--accent)]",
    };
  }
  return {
    label: "Yalnızca Görev Ödenir",
    cls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
  };
}

export function HolidaysTab({ termId, readonly }: HolidaysTabProps) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] = useState<CalendarEvent["event_type"]>("Resmi Tatil");
  const [evStart, setEvStart] = useState("");
  const [evEnd, setEvEnd] = useState("");
  const [evEffect, setEvEffect] = useState<CalendarEvent["ekders_effect"]>("kesilir");

  const loadEvents = useCallback(async () => {
    const data = await listCalendarEvents(termId);
    setEvents(data);
    if (data.length === 0) setShowForm(true);
  }, [termId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const resetForm = () => {
    setEditingId(null);
    setEvTitle("");
    setEvType("Resmi Tatil");
    setEvStart("");
    setEvEnd("");
    setEvEffect("kesilir");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evStart || !evEnd) return;
    setBusy(true);
    setMessage(null);
    try {
      if (editingId !== null) {
        await updateCalendarEvent(editingId, {
          title: evTitle.trim(),
          event_type: evType,
          start_date: evStart,
          end_date: evEnd,
          ekders_effect: evEffect,
        });
        setMessage(`"${evTitle.trim()}" kaydı güncellendi.`);
        setShowForm(false);
      } else {
        await createCalendarEvent({
          term_id: termId,
          title: evTitle.trim(),
          event_type: evType,
          start_date: evStart,
          end_date: evEnd,
          ekders_effect: evEffect,
        });
        setMessage(`"${evTitle.trim()}" takvime eklendi.`);
      }
      resetForm();
      await loadEvents();
    } finally {
      setBusy(false);
    }
  };

  const handleStartEdit = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setEvTitle(ev.title);
    setEvType(ev.event_type);
    setEvStart(ev.start_date);
    setEvEnd(ev.end_date);
    setEvEffect(ev.ekders_effect);
    setShowForm(true);
  };

  const handleSeedHolidays = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await seedTrHolidays(termId);
      setEvents(updated);
      setMessage(`Türkiye resmi tatilleri güncellendi (${updated.length} kayıt).`);
    } finally {
      setBusy(false);
    }
  };

  const filteredEvents = useMemo(() => {
    if (typeFilter === "all") return events;
    return events.filter((ev) => ev.event_type === typeFilter);
  }, [events, typeFilter]);

  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
      <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <CalendarOff className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-semibold">
                  Resmi Tatil, Ara Tatil ve Kar Tatili Takvimi
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                  {events.length} Kayıt
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Resmi tatiller dönem aralığına göre otomatik yüklenir; tüm kayıtları düzenleyebilir veya silebilirsiniz.
              </p>
            </div>
          </div>

          {!readonly && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSeedHolidays()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Resmi Tatilleri Otomatik Yükle</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (showForm && editingId !== null) {
                    resetForm();
                  } else {
                    setShowForm((prev) => !prev);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  showForm
                    ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Tatil / İzin Günü</span>
                {showForm ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
        </div>

        {message && (
          <div className="px-4 py-2 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-xs font-medium">
            {message}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "all", label: "Tümü" },
            { key: "Resmi Tatil", label: "Resmi Tatil" },
            { key: "Ara Tatil", label: "Ara Tatil" },
            { key: "Seminer Dönemi", label: "Seminer Dönemi" },
            { key: "Kar Tatili", label: "Kar Tatili" },
            { key: "İdari İzin", label: "İdari İzin" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setTypeFilter(f.key)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                typeFilter === f.key
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {!readonly && showForm && (
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 md:grid-cols-5 gap-3 items-end poys-fade-in"
          >
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Açıklama
              </label>
              <input
                type="text"
                required
                placeholder="Örn: 23 Nisan"
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Tür
              </label>
              <select
                value={evType}
                onChange={(e) => {
                  const nextType = e.target.value as CalendarEvent["event_type"];
                  setEvType(nextType);
                  if (editingId === null && nextType === "Seminer Dönemi") {
                    setEvEffect("seminer_15");
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              >
                <option value="Resmi Tatil">Resmi Tatil</option>
                <option value="Ara Tatil">Ara Tatil</option>
                <option value="Seminer Dönemi">Seminer Dönemi</option>
                <option value="Kar Tatili">Kar Tatili</option>
                <option value="İdari İzin">İdari İzin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Başlangıç
              </label>
              <input
                type="date"
                required
                value={evStart}
                onChange={(e) => setEvStart(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Bitiş
              </label>
              <input
                type="date"
                required
                value={evEnd}
                onChange={(e) => setEvEnd(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={evEffect}
                onChange={(e) =>
                  setEvEffect(e.target.value as CalendarEvent["ekders_effect"])
                }
                className="flex-1 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
              >
                <option value="kesilir">Ek Ders Kesilir</option>
                <option value="seminer_15">Seminer (3s/gün · 15s/hafta)</option>
                <option value="odenecek">Tam Ödenir</option>
                <option value="sadece_gorev">Yalnızca Görev Ödenir</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {editingId !== null ? "Güncelle" : "Ekle"}
              </button>
              {editingId !== null && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setShowForm(false);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer"
                >
                  İptal
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      <div className="overflow-x-auto max-h-[52vh] overflow-y-auto">
        <table className="w-full text-sm text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
            <tr className="text-xs text-[var(--text-secondary)]">
              <th className="py-2.5 pl-5 pr-4 font-semibold">Başlık</th>
              <th className="py-2.5 px-4 font-semibold">Tür</th>
              <th className="py-2.5 px-4 font-semibold">Tarih</th>
              <th className="py-2.5 px-4 font-semibold">Ek Ders Etkisi</th>
              <th className="py-2.5 pl-4 pr-5 text-right font-semibold">İşlem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {filteredEvents.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="py-8 text-center text-xs text-[var(--text-secondary)]"
                >
                  Bu filtreye uygun tatil veya izin günü kaydı bulunamadı.
                </td>
              </tr>
            ) : (
              filteredEvents.map((ev) => {
                const badge = getEkdersBadge(ev.ekders_effect);
                const days = calcDaysInclusive(ev.start_date, ev.end_date);
                return (
                  <tr
                    key={ev.id}
                    className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                  >
                    <td className="py-2.5 pl-5 pr-4 font-medium">{ev.title}</td>
                    <td className="py-2.5 px-4 text-xs">{ev.event_type}</td>
                    <td className="py-2.5 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                      {formatDateTr(ev.start_date)} – {formatDateTr(ev.end_date)}
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] text-[10px] font-semibold">
                        {days} gün
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-full font-medium ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-2.5 pl-4 pr-5 text-right">
                      {!readonly && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(ev)}
                            aria-label={`${ev.title} kaydını düzenle`}
                            className="p-1 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                            title="Düzenle"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCalendarEvent(ev.id);
                              await loadEvents();
                            }}
                            aria-label={`${ev.title} kaydını sil`}
                            className="p-1 text-[var(--status-err)] cursor-pointer"
                            title="Sil"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
