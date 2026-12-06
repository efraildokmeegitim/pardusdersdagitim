import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import {
  CalendarOff,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Plus,
  Save,
  School,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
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

function minutesToTimeStr(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function timeStrToMinutes(hhmm: string): number {
  const [hh, mm] = hhmm.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return 8 * 60 + 30;
  return hh * 60 + mm;
}

function generateBellSchedule(
  count: number,
  firstStart: string,
  lessonMin: number,
  breakMin: number,
  lunchAfterPeriod: number,
  lunchMin: number
): BellSlot[] {
  const slots: BellSlot[] = [];
  let cursor = timeStrToMinutes(firstStart);
  for (let p = 1; p <= count; p += 1) {
    const startStr = minutesToTimeStr(cursor);
    const endCursor = cursor + lessonMin;
    const endStr = minutesToTimeStr(endCursor);
    slots.push({ period: p, start: startStr, end: endStr });
    cursor = endCursor + (p === lunchAfterPeriod ? lunchMin : breakMin);
  }
  return slots;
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
  return {
    label: "Yalnızca Görev Ödenir",
    cls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
  };
}

const BELL_DAYS: { key: string; label: string; short: string }[] = [
  { key: "0", label: "Pazartesi", short: "Pzt" },
  { key: "1", label: "Salı", short: "Sal" },
  { key: "2", label: "Çarşamba", short: "Çar" },
  { key: "3", label: "Perşembe", short: "Per" },
  { key: "4", label: "Cuma", short: "Cum" },
  { key: "5", label: "Cumartesi", short: "Cmt" },
  { key: "6", label: "Pazar", short: "Paz" },
];

function resolveDaySchedules(s: SchoolSettings): Record<string, BellSlot[]> {
  const byDay = s.bell_schedule_by_day ?? {};
  const result: Record<string, BellSlot[]> = {};
  for (const d of BELL_DAYS) {
    const existing = byDay[d.key];
    if (existing && existing.length > 0) {
      result[d.key] = existing.map((slot) => ({ ...slot }));
    } else if (d.key === "4" && s.bell_schedule_fri.length > 0) {
      result[d.key] = s.bell_schedule_fri.map((slot) => ({ ...slot }));
    } else {
      result[d.key] = s.bell_schedule_mon_thu.map((slot) => ({ ...slot }));
    }
  }
  return result;
}

export function SchoolTab({ termId, readonly }: SchoolTabProps) {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Otomatik zil hesaplayıcı parametreleri
  const [selectedBellDay, setSelectedBellDay] = useState<string>("0");
  const [showBellGen, setShowBellGen] = useState(false);
  const [firstStart, setFirstStart] = useState("08:30");
  const [lessonMin, setLessonMin] = useState(40);
  const [breakMin, setBreakMin] = useState(10);
  const [lunchAfter, setLunchAfter] = useState(5);
  const [lunchMin, setLunchMin] = useState(45);

  // Tatil formu
  const [showEventForm, setShowEventForm] = useState(false);
  const [evTitle, setEvTitle] = useState("");
  const [evType, setEvType] =
    useState<CalendarEvent["event_type"]>("Resmi Tatil");
  const [evStart, setEvStart] = useState("");
  const [evEnd, setEvEnd] = useState("");
  const [evEffect, setEvEffect] =
    useState<CalendarEvent["ekders_effect"]>("kesilir");

  const loadData = useCallback(async () => {
    setLoadError(null);
    try {
      const [s, ev] = await Promise.all([
        getSchoolSettings(termId),
        listCalendarEvents(termId),
      ]);
      setSettings(s);
      setEvents(ev);
      setIsDirty(false);
      if (ev.length === 0) setShowEventForm(true);
    } catch (e) {
      setLoadError(
        e instanceof Error
          ? e.message
          : "Okul ayarları sunucudan yüklenemedi."
      );
    }
  }, [termId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const patchSettings = (patch: Partial<SchoolSettings>) => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev));
    setIsDirty(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    try {
      const daySchedules = resolveDaySchedules(settings);
      const updated = await updateSchoolSettings(termId, {
        school_name: settings.school_name,
        school_type: settings.school_type,
        shift_mode: settings.shift_mode,
        institution_code: settings.institution_code,
        principal_name: settings.principal_name,
        vice_principal_names: settings.vice_principal_names,
        max_daily_periods: settings.max_daily_periods,
        night_shift_start_period: settings.night_shift_start_period,
        bell_schedule_mon_thu: daySchedules["0"] ?? settings.bell_schedule_mon_thu,
        bell_schedule_fri: daySchedules["4"] ?? settings.bell_schedule_fri,
        bell_schedule_by_day: daySchedules,
        backup_dir: settings.backup_dir,
        legislation_params: settings.legislation_params,
      });
      setSettings(updated);
      setIsDirty(false);
      setMessage("Okul ve günlük zil saatleri ayarları kaydedildi.");
    } finally {
      setSaving(false);
    }
  };

  const updateBell = (
    dayKey: string,
    idx: number,
    field: keyof BellSlot,
    value: string
  ) => {
    if (!settings) return;
    const daySchedules = resolveDaySchedules(settings);
    const list = [...(daySchedules[dayKey] ?? [])];
    list[idx] = { ...list[idx], [field]: value };
    daySchedules[dayKey] = list;
    patchSettings({
      bell_schedule_by_day: daySchedules,
      ...(dayKey === "0" ? { bell_schedule_mon_thu: list } : {}),
      ...(dayKey === "4" ? { bell_schedule_fri: list } : {}),
    });
  };

  const handleGenerateBells = (scope: "selected" | "weekdays") => {
    if (!settings) return;
    const daySchedules = resolveDaySchedules(settings);
    const count = Math.max(
      settings.max_daily_periods,
      daySchedules[selectedBellDay]?.length ?? 0,
      settings.bell_schedule_mon_thu.length
    );
    const generated = generateBellSchedule(
      count,
      firstStart,
      lessonMin,
      breakMin,
      lunchAfter,
      lunchMin
    );
    if (scope === "selected") {
      daySchedules[selectedBellDay] = generated.map((s) => ({ ...s }));
    } else {
      for (const k of ["0", "1", "2", "3", "4"]) {
        daySchedules[k] = generated.map((s) => ({ ...s }));
      }
    }
    patchSettings({
      bell_schedule_by_day: daySchedules,
      bell_schedule_mon_thu: daySchedules["0"],
      bell_schedule_fri: daySchedules["4"],
    });
  };

  const handleCopySelectedDayTo = (targetKeys: string[]) => {
    if (!settings) return;
    const daySchedules = resolveDaySchedules(settings);
    const src = daySchedules[selectedBellDay] ?? [];
    for (const k of targetKeys) {
      daySchedules[k] = src.map((s) => ({ ...s }));
    }
    patchSettings({
      bell_schedule_by_day: daySchedules,
      bell_schedule_mon_thu: daySchedules["0"],
      bell_schedule_fri: daySchedules["4"],
    });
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
    setShowEventForm(false);
    setMessage("Takvim kaydı eklendi.");
    await loadData();
  };

  if (!settings) {
    if (loadError) {
      return (
        <div className="p-6 rounded-xl border border-rose-500/30 bg-[var(--status-err-bg)] text-[var(--status-err)] space-y-3">
          <p className="text-sm font-medium">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
          >
            Tekrar Dene
          </button>
        </div>
      );
    }
    return (
      <div className="p-6 text-sm text-[var(--text-secondary)]">
        Okul ayarları yükleniyor...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-500/20 bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm flex items-center justify-between gap-2 poys-fade-in">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Mesajı kapat"
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Okul Bilgileri ve Zil Saatleri */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-5 shadow-[var(--shadow-xs)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <School className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-display font-semibold">
                Okul Bilgileri, Öğretim Şekli ve Zil Saatleri
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Kurum kimliği, günlük ders sayısı, 102 gece başlangıç saati ve
                zil programı
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isDirty && !readonly && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--status-warn-bg)] text-[var(--status-warn)] text-xs font-medium">
                Kaydedilmemiş değişiklik var
              </span>
            )}
            {!readonly && (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] cursor-pointer shadow-[var(--shadow-xs)] disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "Kaydediliyor..." : "Ayarları Kaydet"}</span>
              </button>
            )}
          </div>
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
              onChange={(e) => patchSettings({ school_name: e.target.value })}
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
                patchSettings({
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
                patchSettings({
                  shift_mode: e.target.value as SchoolSettings["shift_mode"],
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="Normal">Normal Öğretim</option>
              <option value="İkili Öğretim">
                İkili Öğretim (Sabahçı/Öğlenci)
              </option>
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
                patchSettings({ institution_code: e.target.value })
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
                patchSettings({ principal_name: e.target.value })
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
                patchSettings({ max_daily_periods: Number(e.target.value) })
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
                patchSettings({
                  night_shift_start_period: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Müdür Yardımcıları (Virgülle ayırın)
            </label>
            <input
              type="text"
              disabled={readonly}
              placeholder="Örn: Ali Veli, Ayşe Demir"
              value={(settings.vice_principal_names ?? []).join(", ")}
              onChange={(e) =>
                patchSettings({
                  vice_principal_names: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
          </div>
        </div>

        {/* Otomatik Zil Saatleri Oluşturucu */}
        {!readonly && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowBellGen((prev) => !prev)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Otomatik Zil Saatleri Hesaplayıcı</span>
                {showBellGen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopySelectedDayTo(["0", "1", "2", "3", "4"])}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Seçili Günü Tüm Hafta İçine Kopyala
                </button>
                <button
                  type="button"
                  onClick={() => handleCopySelectedDayTo(["0", "1", "2", "3"])}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Pzt–Per&apos;e Kopyala
                </button>
              </div>
            </div>

            {showBellGen && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end pt-1 poys-fade-in">
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    İlk Ders
                  </label>
                  <input
                    type="time"
                    value={firstStart}
                    onChange={(e) => setFirstStart(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Ders (dk)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={60}
                    value={lessonMin}
                    onChange={(e) => setLessonMin(Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Teneffüs (dk)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={30}
                    value={breakMin}
                    onChange={(e) => setBreakMin(Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Öğle (kaçıncı ders)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={lunchAfter}
                    onChange={(e) => setLunchAfter(Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Öğle Arası (dk)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={lunchMin}
                    onChange={(e) => setLunchMin(Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-5 flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => handleGenerateBells("selected")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Seçili Güne Uygula ({BELL_DAYS.find((d) => d.key === selectedBellDay)?.label})
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateBells("weekdays")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Tüm Hafta İçine Uygula (Pzt–Cum)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Zil Saatleri: Her gün için ayrı sekme */}
        {(() => {
          const daySchedules = resolveDaySchedules(settings);
          const monJson = JSON.stringify(daySchedules["0"] ?? []);
          const currentSlots = (daySchedules[selectedBellDay] ?? []).slice(
            0,
            settings.max_daily_periods
          );
          const selectedDayMeta = BELL_DAYS.find((d) => d.key === selectedBellDay);
          return (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {BELL_DAYS.map((d) => {
                  const isActive = d.key === selectedBellDay;
                  const differsFromMon =
                    d.key !== "0" && JSON.stringify(daySchedules[d.key] ?? []) !== monJson;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setSelectedBellDay(d.key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[var(--accent)] text-white"
                          : "border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span>{d.label}</span>
                      {differsFromMon && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isActive ? "bg-white" : "bg-amber-500"
                          }`}
                          title="Pazartesi'den farklı saatler"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  {selectedDayMeta?.label} Günü Zil Saatleri
                </h3>
                <div className="max-h-72 overflow-y-auto border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)]">
                  {currentSlots.map((slot, i) => (
                    <div
                      key={slot.period}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-[var(--bg-surface-muted)]/40"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-14 font-medium tabular-nums">
                          {slot.period}. Ders
                        </span>
                        {slot.period >= settings.night_shift_start_period && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-semibold">
                            102 Gece
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          disabled={readonly}
                          value={slot.start}
                          onChange={(e) =>
                            updateBell(selectedBellDay, i, "start", e.target.value)
                          }
                          className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                        />
                        <span>–</span>
                        <input
                          type="time"
                          disabled={readonly}
                          value={slot.end}
                          onChange={(e) =>
                            updateBell(selectedBellDay, i, "end", e.target.value)
                          }
                          className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
      </form>

      {/* Resmi Tatil ve İş Takvimi */}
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
                  Tatil günlerinin ek ders hesaplamasına etkisini tanımlayın.
                </p>
              </div>
            </div>

            {!readonly && (
              <button
                type="button"
                onClick={() => setShowEventForm((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  showEventForm
                    ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Tatil / İzin Günü</span>
                {showEventForm ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {!readonly && showEventForm && (
            <form
              onSubmit={handleAddEvent}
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
                  onChange={(e) =>
                    setEvType(e.target.value as CalendarEvent["event_type"])
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  <option value="odenecek">Tam Ödenir</option>
                  <option value="sadece_gorev">Yalnızca Görev Ödenir</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm cursor-pointer"
                  aria-label="Takvim ekle"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="overflow-x-auto max-h-[38vh] overflow-y-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-5 pr-4 font-semibold">Başlık</th>
                <th className="py-2.5 px-4 font-semibold">Tür</th>
                <th className="py-2.5 px-4 font-semibold">Tarih</th>
                <th className="py-2.5 px-4 font-semibold">Ek Ders Etkisi</th>
                <th className="py-2.5 pl-4 pr-5 text-right font-semibold">
                  İşlem
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {events.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-[var(--text-secondary)]"
                  >
                    Henüz resmi tatil veya izin günü tanımlanmamış.
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const badge = getEkdersBadge(ev.ekders_effect);
                  const days = calcDaysInclusive(ev.start_date, ev.end_date);
                  return (
                    <tr
                      key={ev.id}
                      className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                    >
                      <td className="py-2.5 pl-5 pr-4 font-medium">
                        {ev.title}
                      </td>
                      <td className="py-2.5 px-4 text-xs">{ev.event_type}</td>
                      <td className="py-2.5 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                        {formatDateTr(ev.start_date)} –{" "}
                        {formatDateTr(ev.end_date)}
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
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCalendarEvent(ev.id);
                              await loadData();
                            }}
                            aria-label={`${ev.title} kaydını sil`}
                            className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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
    </div>
  );
}
