import { useEffect, useState, type FormEvent } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import type {
  BellSlot,
  CalendarEvent,
  SchoolSettings,
} from "../../types/definitions";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getSchoolSettings,
  listCalendarEvents,
  updateSchoolSettings,
} from "../../services/api";
import { formatDateTr } from "../../utils/date";

interface SchoolTabProps {
  termId: number;
  readonly: boolean;
}

export function SchoolTab({ termId, readonly }: SchoolTabProps) {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] = useState<CalendarEvent["event_type"]>("Resmi Tatil");
  const [evStart, setEvStart] = useState("");
  const [evEnd, setEvEnd] = useState("");
  const [evEffect, setEvEffect] = useState<CalendarEvent["ekders_effect"]>("kesilir");

  const loadData = async () => {
    const [s, ev] = await Promise.all([
      getSchoolSettings(termId),
      listCalendarEvents(termId),
    ]);
    setSettings(s);
    setEvents(ev);
  };

  useEffect(() => {
    void loadData();
  }, [termId]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateSchoolSettings(termId, {
        school_name: settings.school_name,
        school_type: settings.school_type,
        shift_mode: settings.shift_mode,
        institution_code: settings.institution_code,
        principal_name: settings.principal_name,
        vice_principal_names: settings.vice_principal_names,
        max_daily_periods: settings.max_daily_periods,
        night_shift_start_period: settings.night_shift_start_period,
        bell_schedule_mon_thu: settings.bell_schedule_mon_thu,
        bell_schedule_fri: settings.bell_schedule_fri,
        backup_dir: settings.backup_dir,
        legislation_params: settings.legislation_params,
      });
      setSettings(updated);
      setMessage("Okul ve zil saatleri ayarları kaydedildi.");
    } finally {
      setSaving(false);
    }
  };

  const updateBell = (
    dayGroup: "bell_schedule_mon_thu" | "bell_schedule_fri",
    idx: number,
    field: keyof BellSlot,
    value: string
  ) => {
    if (!settings) return;
    const list = [...settings[dayGroup]];
    list[idx] = { ...list[idx], [field]: value };
    setSettings({ ...settings, [dayGroup]: list });
  };

  const handleAddEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evStart || !evEnd) return;
    await createCalendarEvent({
      term_id: termId,
      title: evTitle.trim(),
      event_type: evType,
      start_date: evStart,
      end_date: evEnd,
      ekders_effect: evEffect,
    });
    setEvTitle("");
    setEvStart("");
    setEvEnd("");
    await loadData();
  };

  if (!settings) {
    return (
      <div className="p-6 text-sm text-[var(--text-secondary)]">
        Okul ayarları yükleniyor...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="px-4 py-2.5 rounded-lg bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {message}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold">
            Okul Bilgileri, Öğretim Şekli ve Zil Saatleri
          </h2>
          {!readonly && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Kaydediliyor..." : "Ayarları Kaydet"}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Okul Adı
            </label>
            <input
              type="text"
              disabled={readonly}
              value={settings.school_name}
              onChange={(e) =>
                setSettings({ ...settings, school_name: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Okul Türü
            </label>
            <select
              disabled={readonly}
              value={settings.school_type}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  school_type: e.target.value as SchoolSettings["school_type"],
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="MTAL">MTAL (Meslek Lisesi)</option>
              <option value="Anadolu">Anadolu Lisesi</option>
              <option value="Ortaokul">Ortaokul</option>
              <option value="İlkokul">İlkokul</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Öğretim Şekli
            </label>
            <select
              disabled={readonly}
              value={settings.shift_mode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  shift_mode: e.target.value as SchoolSettings["shift_mode"],
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="Normal">Normal Öğretim</option>
              <option value="İkili Öğretim">İkili Öğretim (Sabahçı/Öğlenci)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Kurum Kodu
            </label>
            <input
              type="text"
              disabled={readonly}
              value={settings.institution_code}
              onChange={(e) =>
                setSettings({ ...settings, institution_code: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Okul Müdürü
            </label>
            <input
              type="text"
              disabled={readonly}
              value={settings.principal_name}
              onChange={(e) =>
                setSettings({ ...settings, principal_name: e.target.value })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Günlük Max Ders Slotu (6–14)
            </label>
            <input
              type="number"
              min={6}
              max={14}
              disabled={readonly}
              value={settings.max_daily_periods}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  max_daily_periods: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Gece / 102 Başlangıç Slotu
            </label>
            <input
              type="number"
              min={6}
              max={14}
              disabled={readonly}
              value={settings.night_shift_start_period}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  night_shift_start_period: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
            />
          </div>
        </div>

        {/* Zil Saatleri: Pzt-Per ve Cuma ayrı */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Pazartesi – Perşembe Zil Saatleri
            </h3>
            <div className="max-h-64 overflow-y-auto border border-[var(--border-subtle)] rounded-lg divide-y divide-[var(--border-subtle)]">
              {settings.bell_schedule_mon_thu
                .slice(0, settings.max_daily_periods)
                .map((slot, i) => (
                  <div
                    key={slot.period}
                    className="flex items-center gap-3 px-3 py-1.5 text-xs"
                  >
                    <span className="w-16 font-medium tabular-nums">
                      {slot.period}. Ders
                    </span>
                    <input
                      type="time"
                      disabled={readonly}
                      value={slot.start}
                      onChange={(e) =>
                        updateBell("bell_schedule_mon_thu", i, "start", e.target.value)
                      }
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      disabled={readonly}
                      value={slot.end}
                      onChange={(e) =>
                        updateBell("bell_schedule_mon_thu", i, "end", e.target.value)
                      }
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                    />
                  </div>
                ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Cuma Günü Zil Saatleri (Öğle Arası Farklı)
            </h3>
            <div className="max-h-64 overflow-y-auto border border-[var(--border-subtle)] rounded-lg divide-y divide-[var(--border-subtle)]">
              {settings.bell_schedule_fri
                .slice(0, settings.max_daily_periods)
                .map((slot, i) => (
                  <div
                    key={slot.period}
                    className="flex items-center gap-3 px-3 py-1.5 text-xs"
                  >
                    <span className="w-16 font-medium tabular-nums">
                      {slot.period}. Ders
                    </span>
                    <input
                      type="time"
                      disabled={readonly}
                      value={slot.start}
                      onChange={(e) =>
                        updateBell("bell_schedule_fri", i, "start", e.target.value)
                      }
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      disabled={readonly}
                      value={slot.end}
                      onChange={(e) =>
                        updateBell("bell_schedule_fri", i, "end", e.target.value)
                      }
                      className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                    />
                  </div>
                ))}
            </div>
          </div>
        </div>
      </form>

      {/* Resmi Tatil ve İş Takvimi */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">
          Resmi Tatil, Ara Tatil ve Kar Tatili Takvimi
        </h2>

        {!readonly && (
          <form
            onSubmit={handleAddEvent}
            className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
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
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Tür
              </label>
              <select
                value={evType}
                onChange={(e) =>
                  setEvType(e.target.value as CalendarEvent["event_type"])
                }
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="Resmi Tatil">Resmi Tatil</option>
                <option value="Ara Tatil">Ara Tatil</option>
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
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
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
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={evEffect}
                onChange={(e) =>
                  setEvEffect(e.target.value as CalendarEvent["ekders_effect"])
                }
                className="flex-1 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <option value="kesilir">Ek Ders Kesilir</option>
                <option value="odenecek">Tam Ödenir</option>
                <option value="sadece_gorev">Yalnızca Görev Ödenir</option>
              </select>
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
                aria-label="Takvim ekle"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-4">Başlık</th>
              <th className="py-2 pr-4">Tür</th>
              <th className="py-2 pr-4">Tarih</th>
              <th className="py-2 pr-4">Ek Ders Etkisi</th>
              <th className="py-2 text-right">İşlem</th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => (
              <tr
                key={ev.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-4 font-medium">{ev.title}</td>
                <td className="py-2 pr-4 text-xs">{ev.event_type}</td>
                <td className="py-2 pr-4 tabular-nums text-xs text-[var(--text-secondary)]">
                  {formatDateTr(ev.start_date)} – {formatDateTr(ev.end_date)}
                </td>
                <td className="py-2 pr-4 text-xs">{ev.ekders_effect}</td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCalendarEvent(ev.id);
                        await loadData();
                      }}
                      className="p-1 text-[var(--status-err)] hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
