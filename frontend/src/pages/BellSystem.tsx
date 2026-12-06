import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Flag,
  History,
  Layers,
  Megaphone,
  Music,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import type { AcademicTerm } from "../types/definitions";
import type {
  BellAnnouncement,
  BellDailyEvent,
  BellDaySchedule,
  BellOverview,
  BellSlotItem,
} from "../types/bell";
import {
  applyBellProfileToDays,
  clearBellLogs,
  copyBellDaySchedule,
  createBellAnnouncement,
  createBellProfile,
  deleteBellAnnouncement,
  deleteBellSound,
  generateBellSlots,
  getBellOverview,
  seedBellDemo,
  shiftBellDaySchedule,
  syncBellDayToSchool,
  triggerBell,
  updateBellAnnouncement,
  updateBellDaySchedule,
  updateBellSettings,
  uploadBellSound,
} from "../services/api";
import {
  isAudioUnlocked,
  playBellSound,
  speakTurkish,
  startBreakMusic,
  stopAllBellAudio,
  stopBreakMusic,
  unlockAudioContext,
} from "../utils/bellAudio";

interface BellSystemProps {
  selectedTerm: AcademicTerm | null;
}

type BellTabKey = "schedule" | "profiles" | "sounds" | "announcements" | "logs";

const WEEKDAY_LABELS = [
  { day: 0, short: "Pzt", full: "Pazartesi" },
  { day: 1, short: "Sal", full: "Salı" },
  { day: 2, short: "Çar", full: "Çarşamba" },
  { day: 3, short: "Per", full: "Perşembe" },
  { day: 4, short: "Cum", full: "Cuma" },
  { day: 5, short: "Cmt", full: "Cumartesi" },
  { day: 6, short: "Paz", full: "Pazar" },
];

function minToHhmm(totalMin: number): string {
  const clamped = ((totalMin % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

function hhmmToMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function hhmmToSec(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 3600 + (m || 0) * 60;
}

function eventTypeBadge(type: string): { label: string; cls: string } {
  switch (type) {
    case "student":
      return {
        label: "Öğrenci Zili",
        cls: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/25",
      };
    case "teacher":
      return {
        label: "Öğretmen Zili",
        cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
      };
    case "exit":
      return {
        label: "Teneffüs",
        cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25",
      };
    case "lunch":
      return {
        label: "Öğle Arası",
        cls: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/25",
      };
    case "announcement":
      return {
        label: "Anons / Tören",
        cls: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
      };
    case "emergency":
      return {
        label: "Acil Durum",
        cls: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25",
      };
    default:
      return {
        label: "Manuel",
        cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/25",
      };
  }
}

export function BellSystem({ selectedTerm }: BellSystemProps) {
  const [overview, setOverview] = useState<BellOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<BellTabKey>("schedule");

  const [nowDate, setNowDate] = useState(() => new Date());
  const [audioReady, setAudioReady] = useState(() => isAudioUnlocked());
  const lastFiredRef = useRef<Set<string>>(new Set());

  // 7 Günlük Program düzenleme state
  const [selectedWeekday, setSelectedWeekday] = useState<number>(0);
  const [draftDay, setDraftDay] = useState<BellDaySchedule | null>(null);
  const [copyTargets, setCopyTargets] = useState<number[]>([1, 2, 3]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | "">("");
  const [newProfileName, setNewProfileName] = useState("");

  // Otomatik saat üretici state
  const [genStart, setGenStart] = useState("08:30");
  const [genCount, setGenCount] = useState(8);
  const [genLessonMin, setGenLessonMin] = useState(40);
  const [genBreakMin, setGenBreakMin] = useState(10);
  const [genLunchAfter, setGenLunchAfter] = useState<number>(5);
  const [genLunchMin, setGenLunchMin] = useState(45);

  // Anons oluşturma state
  const [annTitle, setAnnTitle] = useState("");
  const [annTime, setAnnTime] = useState("08:25");
  const [annWeekdays, setAnnWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [annSpecificDate, setAnnSpecificDate] = useState("");
  const [annSound, setAnnSound] = useState("builtin:anthem_fanfare");
  const [annTts, setAnnTts] = useState("");

  const termId = selectedTerm?.id ?? null;

  const loadOverview = useCallback(async () => {
    if (!termId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getBellOverview(termId);
      setOverview(data);
      setSelectedWeekday((prev) =>
        prev >= 0 && prev <= 6 ? prev : data.weekday
      );
      if (data.profiles.length > 0) {
        setSelectedTemplateId((prev) =>
          prev === "" ? data.profiles[0].id : prev
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zil verileri yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [termId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Seçili gün değişince taslağı güncelle
  useEffect(() => {
    if (!overview) {
      setDraftDay(null);
      return;
    }
    const found = overview.day_schedules.find(
      (d) => d.weekday === selectedWeekday
    );
    setDraftDay(found ? structuredClone(found) : null);
  }, [overview, selectedWeekday]);

  // Canlı saat & Otomatik Zil Zamanlayıcı Motoru (1 sn tick)
  useEffect(() => {
    const timer = setInterval(() => {
      const current = new Date();
      setNowDate(current);

      if (!overview || !termId) return;
      const cfg = overview.settings;
      if (!cfg.is_enabled || overview.is_silent_day || overview.is_muted) {
        stopBreakMusic();
        return;
      }

      const todayIso = current.toISOString().slice(0, 10);
      const hh = String(current.getHours()).padStart(2, "0");
      const mm = String(current.getMinutes()).padStart(2, "0");
      const ss = current.getSeconds();
      const nowHHMM = `${hh}:${mm}`;

      // Dakika başında (ilk 3 saniye içinde) eşleşen zil olayını çal
      if (ss <= 2) {
        for (const ev of overview.today_schedule) {
          if (ev.time === nowHHMM) {
            const fireKey = `${todayIso}|${ev.time}|${ev.event_type}|${ev.label}`;
            if (!lastFiredRef.current.has(fireKey)) {
              lastFiredRef.current.add(fireKey);
              if (cfg.audio_output_mode !== "server") {
                playBellSound(ev.sound_key, cfg.master_volume);
                if (ev.tts_text) {
                  setTimeout(
                    () => speakTurkish(ev.tts_text || "", cfg.master_volume),
                    1500
                  );
                }
              }
              void triggerBell(termId, {
                event_type: ev.event_type,
                label: ev.label,
                sound_key: ev.sound_key,
                profile_name:
                  overview.active_schedule_name ??
                  overview.active_profile?.name ??
                  "",
                source: "auto",
              }).then(() => {
                void loadOverview();
              });
            }
          }
        }
      }

      // Teneffüs Müziği yönetimi
      if (
        cfg.break_music_enabled &&
        cfg.break_music_sound &&
        cfg.audio_output_mode !== "server"
      ) {
        const nowSec =
          current.getHours() * 3600 + current.getMinutes() * 60 + ss;
        const activeDaySlots =
          overview.day_schedules.find((d) => d.weekday === overview.weekday)
            ?.slots ?? [];
        const slots = overview.active_profile?.slots ?? activeDaySlots;
        let inBreakNow = false;
        for (let i = 0; i < slots.length - 1; i++) {
          const endSec = hhmmToSec(slots[i].end);
          const nextStartSec = hhmmToSec(slots[i + 1].start);
          if (nowSec >= endSec + 10 && nowSec < nextStartSec - 15) {
            inBreakNow = true;
            break;
          }
        }
        if (inBreakNow) {
          startBreakMusic(cfg.break_music_sound, cfg.break_music_volume);
        } else {
          stopBreakMusic();
        }
      } else {
        stopBreakMusic();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [overview, termId, loadOverview]);

  // İstemci tarafında canlı geri sayım (her saniye akıcı güncelleme)
  const clientLive = useMemo(() => {
    const hh = String(nowDate.getHours()).padStart(2, "0");
    const mm = String(nowDate.getMinutes()).padStart(2, "0");
    const ss = String(nowDate.getSeconds()).padStart(2, "0");
    const clockStr = `${hh}:${mm}:${ss}`;
    const nowSec =
      nowDate.getHours() * 3600 +
      nowDate.getMinutes() * 60 +
      nowDate.getSeconds();

    let nextEv: (BellDailyEvent & { seconds_remaining: number }) | null = null;
    if (overview && !overview.is_silent_day && !overview.is_muted) {
      for (const ev of overview.today_schedule) {
        const evSec = hhmmToSec(ev.time);
        if (evSec > nowSec) {
          nextEv = { ...ev, seconds_remaining: evSec - nowSec };
          break;
        }
      }
    }
    return { clockStr, nowSec, nextEv };
  }, [nowDate, overview]);

  const handleUnlockAudio = async () => {
    const ok = await unlockAudioContext();
    setAudioReady(ok);
    if (ok) {
      setMessage("Tarayıcı ses motoru etkinleştirildi.");
    }
  };

  const handleManualRing = async (
    eventType: string,
    label: string,
    soundKey: string,
    ttsText = ""
  ) => {
    if (!termId || !overview) return;
    await unlockAudioContext();
    setAudioReady(true);
    if (overview.settings.audio_output_mode !== "server") {
      playBellSound(soundKey, overview.settings.master_volume);
      if (ttsText) {
        setTimeout(
          () => speakTurkish(ttsText, overview.settings.master_volume),
          1200
        );
      }
    }
    try {
      await triggerBell(termId, {
        event_type: eventType,
        label,
        sound_key: soundKey,
        profile_name: overview.active_profile?.name ?? "Manuel",
        source: "manual",
      });
      setMessage(`"${label}" çalındı.`);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zil tetiklenemedi.");
    }
  };

  const handleEmergencyStop = () => {
    stopAllBellAudio();
    setMessage("Tüm aktif zil ve anons sesleri durduruldu.");
  };

  const handleUpdateSettings = async (
    patch: Parameters<typeof updateBellSettings>[1],
    infoMsg?: string
  ) => {
    if (!termId) return;
    try {
      await updateBellSettings(termId, patch);
      if (infoMsg) setMessage(infoMsg);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ayar güncellenemedi.");
    }
  };

  const handleQuickMute = async (minutes: number | "today" | "clear") => {
    if (minutes === "clear") {
      await handleUpdateSettings({ clear_mute: true }, "Susturma kaldırıldı.");
      return;
    }
    const target = new Date();
    if (minutes === "today") {
      target.setHours(23, 59, 59, 0);
    } else {
      target.setMinutes(target.getMinutes() + minutes);
    }
    await handleUpdateSettings(
      { mute_until: target.toISOString() },
      minutes === "today"
        ? "Zil sistemi gün sonuna kadar susturuldu."
        : `Zil sistemi ${minutes} dakika susturuldu.`
    );
  };

  const handleSaveCurrentDayAsTemplate = async () => {
    if (!termId || !newProfileName.trim() || !draftDay) return;
    try {
      const created = await createBellProfile(termId, {
        name: newProfileName.trim(),
        profile_type: "custom",
        weekdays: [],
        is_active: true,
        student_bell_offset_min: draftDay.student_bell_offset_min,
        slots: draftDay.slots,
      });
      setNewProfileName("");
      setSelectedTemplateId(created.id);
      setMessage(`"${created.name}" hazır şablon olarak kaydedildi.`);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Şablon oluşturulamadı.");
    }
  };

  const handleGenerateSlotsIntoDraft = async () => {
    if (!draftDay) return;
    try {
      const res = await generateBellSlots({
        start_hhmm: genStart,
        period_count: genCount,
        lesson_min: genLessonMin,
        break_min: genBreakMin,
        lunch_after_period: genLunchAfter > 0 ? genLunchAfter : null,
        lunch_min: genLunchMin,
      });
      setDraftDay({ ...draftDay, slots: res.slots });
      setMessage("Saatler otomatik olarak üretildi. Kaydedin veya diğer günlere uygulayın.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saatler üretilemedi.");
    }
  };

  const handleSaveDraftDay = async () => {
    if (!termId || !draftDay) return;
    try {
      await updateBellDaySchedule(termId, draftDay.weekday, {
        label: draftDay.label,
        is_enabled: draftDay.is_enabled,
        student_bell_offset_min: draftDay.student_bell_offset_min,
        slots: draftDay.slots,
      });
      setMessage(`${draftDay.label} zil programı kaydedildi.`);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Günlük program kaydedilemedi.");
    }
  };

  const handleCopyDayToTargets = async (targets: number[]) => {
    if (!termId || !draftDay) return;
    const filtered = targets.filter((w) => w !== draftDay.weekday);
    if (filtered.length === 0) {
      setError("Kopyalamak için en az bir hedef gün seçin.");
      return;
    }
    try {
      await updateBellDaySchedule(termId, draftDay.weekday, {
        label: draftDay.label,
        is_enabled: draftDay.is_enabled,
        student_bell_offset_min: draftDay.student_bell_offset_min,
        slots: draftDay.slots,
      });
      await copyBellDaySchedule(termId, draftDay.weekday, filtered, true);
      const dayNames = filtered
        .map((d) => WEEKDAY_LABELS.find((w) => w.day === d)?.short)
        .filter(Boolean)
        .join(", ");
      setMessage(`${draftDay.label} saatleri şu günlere uygulandı: ${dayNames}`);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kopyalama başarısız.");
    }
  };

  const handleShiftDay = async (deltaMinutes: number) => {
    if (!termId || !draftDay) return;
    try {
      await updateBellDaySchedule(termId, draftDay.weekday, {
        slots: draftDay.slots,
      });
      await shiftBellDaySchedule(termId, draftDay.weekday, deltaMinutes);
      setMessage(
        `${draftDay.label} saatleri ${deltaMinutes > 0 ? `+${deltaMinutes}` : deltaMinutes} dakika kaydırıldı.`
      );
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Saat kaydırma başarısız.");
    }
  };

  const handleApplyTemplate = async (targets: number[]) => {
    if (!termId || selectedTemplateId === "") return;
    if (targets.length === 0) return;
    try {
      await applyBellProfileToDays(
        termId,
        Number(selectedTemplateId),
        targets,
        true
      );
      setMessage("Hazır şablon seçilen günlere uygulandı.");
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Şablon uygulanamadı.");
    }
  };

  const handleSyncDayToSchool = async () => {
    if (!termId || !draftDay) return;
    try {
      const res = await syncBellDayToSchool(termId, draftDay.weekday);
      setMessage(
        `${res.count} ders saati Okul Ayarları (${res.target === "bell_schedule_fri" ? "Cuma" : "Pzt-Per"}) bölümüne aktarıldı.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Aktarım başarısız.");
    }
  };

  const handleAddSlotRow = () => {
    if (!draftDay) return;
    const prevSlots = draftDay.slots;
    const nextPeriod = prevSlots.length + 1;
    let startStr = "08:30";
    let endStr = "09:10";
    if (prevSlots.length > 0) {
      const last = prevSlots[prevSlots.length - 1];
      const gap = last.is_lunch_after ? 45 : 10;
      const sMin = hhmmToMin(last.end) + gap;
      startStr = minToHhmm(sMin);
      endStr = minToHhmm(sMin + 40);
    }
    setDraftDay({
      ...draftDay,
      slots: [
        ...prevSlots,
        {
          period: nextPeriod,
          label: `${nextPeriod}. Ders`,
          start: startStr,
          end: endStr,
          student_bell: true,
          teacher_bell: true,
          exit_bell: true,
          is_lunch_after: false,
        },
      ],
    });
  };

  const handleRemoveSlotRow = (idx: number) => {
    if (!draftDay) return;
    const updated = draftDay.slots
      .filter((_, i) => i !== idx)
      .map((s, i) => ({
        ...s,
        period: i + 1,
        label: `${i + 1}. Ders`,
      }));
    setDraftDay({ ...draftDay, slots: updated });
  };

  const handleUploadSound = async (file: File | undefined) => {
    if (!file) return;
    try {
      const uploaded = await uploadBellSound(file);
      setMessage(`"${uploaded.name}" ses kütüphanesine eklendi.`);
      await loadOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ses dosyası yüklenemedi.");
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termId || !annTitle.trim()) return;
    try {
      await createBellAnnouncement(termId, {
        title: annTitle.trim(),
        time_hhmm: annTime,
        weekdays: annSpecificDate ? [] : annWeekdays,
        specific_date: annSpecificDate || null,
        sound_key: annSound || null,
        tts_text: annTts.trim(),
        is_active: true,
      });
      setAnnTitle("");
      setAnnTts("");
      setAnnSpecificDate("");
      setMessage("Zamanlanmış anons eklendi.");
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Anons eklenemedi.");
    }
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
        <p className="text-sm text-[var(--text-secondary)]">
          Zil sistemini yönetmek için lütfen önce bir akademik dönem seçin.
        </p>
      </div>
    );
  }

  const cfg = overview?.settings;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Üst Bildirimler */}
      {message && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-[var(--status-ok-bg)] text-[var(--status-ok)] px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-xs underline cursor-pointer"
          >
            Kapat
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-[var(--status-err-bg)] text-[var(--status-err)] px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs underline cursor-pointer"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Tarayıcı Ses Kilidi Uyarısı */}
      {!audioReady && cfg?.audio_output_mode !== "server" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[var(--status-warn-bg)] text-[var(--status-warn)] px-4 py-3 text-sm">
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-5 h-5 shrink-0" />
            <span>
              Tarayıcı güvenlik politikası gereği otomatik zil seslerinin
              çalabilmesi için ses motorunu bir kez etkinleştirin.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleUnlockAudio()}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs cursor-pointer"
          >
            Ses Motorunu Etkinleştir
          </button>
        </div>
      )}

      {/* Canlı Zil Merkezi (Hero) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Bell className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-xl font-display font-bold tracking-tight">
                  Gelişmiş Okul Zil & Anons Sistemi
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  {selectedTerm.name} • Aktif Program:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {overview?.active_schedule_name ??
                      overview?.active_profile?.name ??
                      "Tanımlı Program Yok"}
                  </strong>
                  {overview?.is_override && (
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
                      Özel Gün Geçersiz Kılma
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right">
              <div className="text-3xl md:text-4xl font-display font-bold tabular-nums tracking-tight text-[var(--accent)]">
                {clientLive.clockStr}
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {overview?.live_status.current_label ?? "Hazırlanıyor..."}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!termId) return;
                try {
                  await seedBellDemo(termId, true);
                  setMessage("Örnek zil saatleri, anonslar ve günlük kayıtları yenilendi.");
                  await loadOverview();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Örnek kayıtlar yenilenemedi.");
                }
              }}
              disabled={loading}
              className="px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="7 günlük örnek zil programını, anonsları ve günlükleri yenile"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              Örnek Kayıtları Yenile
            </button>
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="p-2.5 rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] cursor-pointer"
              title="Yenile"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* İlerleme Çubuğu ve Sonraki Zil */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="w-4 h-4 text-[var(--accent)]" />
                <span>{overview?.live_status.current_label ?? "Durum"}</span>
              </div>
              {clientLive.nextEv ? (
                <div className="text-sm font-semibold tabular-nums">
                  Sonraki: <span className="text-[var(--accent)]">{clientLive.nextEv.time}</span>{" "}
                  ({formatCountdown(clientLive.nextEv.seconds_remaining)})
                </div>
              ) : (
                <div className="text-xs text-[var(--text-secondary)]">
                  Bugün için bekleyen zil yok
                </div>
              )}
            </div>
            <div className="w-full h-2.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all duration-500"
                style={{ width: `${overview?.live_status.progress_pct ?? 0}%` }}
              />
            </div>
            {clientLive.nextEv && (
              <div className="text-xs text-[var(--text-secondary)] truncate">
                Sıradaki Olay: <strong className="text-[var(--text-primary)]">{clientLive.nextEv.label}</strong>
              </div>
            )}
          </div>

          {/* Sistem Kontrol & Hızlı Susturma */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Otomatik Zil
              </span>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateSettings(
                    { is_enabled: !cfg?.is_enabled },
                    cfg?.is_enabled ? "Otomatik zil kapatıldı." : "Otomatik zil açıldı."
                  )
                }
                className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  cfg?.is_enabled
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-500/20 text-[var(--text-secondary)]"
                }`}
              >
                {cfg?.is_enabled ? "Aktif" : "Pasif"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={cfg?.master_volume ?? 85}
                onChange={(e) =>
                  void handleUpdateSettings({ master_volume: Number(e.target.value) })
                }
                className="flex-1 accent-[var(--accent)] cursor-pointer"
              />
              <span className="text-xs font-semibold tabular-nums w-9 text-right">
                %{cfg?.master_volume ?? 85}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {overview?.is_muted ? (
                <button
                  type="button"
                  onClick={() => void handleQuickMute("clear")}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Susturmayı Kaldır
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleQuickMute(30)}
                    className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-medium cursor-pointer"
                  >
                    30 dk Sustur
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickMute(60)}
                    className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-medium cursor-pointer"
                  >
                    1 sa Sustur
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickMute("today")}
                    className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-medium cursor-pointer"
                  >
                    Gün Boyu
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Manuel Zil & Acil Durum Konsolu */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)] mr-1">
              Anlık Zil:
            </span>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "student",
                  "Manuel Öğrenci Toplanma Zili",
                  cfg?.student_sound ?? "builtin:westminster"
                )
              }
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Öğrenci Zili
            </button>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "teacher",
                  "Manuel Öğretmen Ders Zili",
                  cfg?.teacher_sound ?? "builtin:classic_chime"
                )
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Öğretmen Zili
            </button>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "exit",
                  "Manuel Teneffüs Zili",
                  cfg?.exit_sound ?? "builtin:soft_bell"
                )
              }
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Teneffüs Zili
            </button>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "announcement",
                  "İstiklal Marşı / Tören Çağrısı",
                  cfg?.anthem_sound ?? "builtin:anthem_fanfare"
                )
              }
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" /> Tören / Marş
            </button>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "announcement",
                  "Saygı Duruşu Sireni",
                  "builtin:silence_minute"
                )
              }
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <PauseCircle className="w-3.5 h-3.5" /> Saygı Duruşu
            </button>
            <button
              type="button"
              onClick={() =>
                void handleManualRing(
                  "emergency",
                  "ACİL DURUM / TAHLİYE SİRENİ",
                  cfg?.emergency_sound ?? "builtin:emergency_siren"
                )
              }
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Acil Sireni
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={cfg?.active_override_profile_id ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  void handleUpdateSettings(
                    { clear_override: true },
                    "Özel gün geçersiz kılması kaldırıldı."
                  );
                } else {
                  void handleUpdateSettings(
                    {
                      active_override_profile_id: Number(val),
                      override_date: overview?.target_date ?? null,
                    },
                    "Bugün için özel zil profili seçildi."
                  );
                }
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              title="Bugün için geçici profil seç"
            >
              <option value="">Otomatik Gün Profili</option>
              {overview?.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  Bugün Uygula: {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleEmergencyStop}
              className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" /> TÜM SESLERİ SUSTUR
            </button>
          </div>
        </div>
      </section>

      {/* Sekme Çubuğu */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-2">
        {[
          { key: "schedule", label: "Bugünün Akışı", icon: CalendarClock },
          { key: "profiles", label: "Haftalık Zil Programı (7 Gün)", icon: Sliders },
          { key: "sounds", label: "Ses Kütüphanesi & Amfi", icon: Music },
          { key: "announcements", label: "Zamanlanmış Anonslar", icon: Megaphone },
          { key: "logs", label: "Zil Günlüğü", icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key as BellTabKey)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SEKME 1: Bugünün Akışı */}
      {activeTab === "schedule" && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-semibold">
                Bugünün Kronolojik Zil Akışı
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {overview?.is_silent_day
                  ? `Bugün zil kapalı: ${overview.silent_reason}`
                  : `${overview?.today_schedule.length ?? 0} planlanmış zil/anons olayı`}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg?.skip_holidays ?? true}
                  onChange={(e) =>
                    void handleUpdateSettings({ skip_holidays: e.target.checked })
                  }
                />
                Resmi Tatillerde Sus
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfg?.skip_weekends ?? true}
                  onChange={(e) =>
                    void handleUpdateSettings({ skip_weekends: e.target.checked })
                  }
                />
                Hafta Sonu Sus
              </label>
            </div>
          </div>

          {!overview || overview.today_schedule.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-secondary)]">
              <BellOff className="w-8 h-8 mx-auto mb-2 opacity-50" />
              Bugün için çalacak zil olayı bulunmuyor.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-xs text-[var(--text-secondary)]">
                    <th className="py-2 px-3">Saat</th>
                    <th className="py-2 px-3">Tür</th>
                    <th className="py-2 px-3">Açıklama</th>
                    <th className="py-2 px-3">Durum</th>
                    <th className="py-2 px-3 text-right">Test</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {overview.today_schedule.map((ev, idx) => {
                    const evSec = hhmmToSec(ev.time);
                    const passed = evSec <= clientLive.nowSec;
                    const isNext =
                      clientLive.nextEv?.time === ev.time &&
                      clientLive.nextEv?.label === ev.label;
                    const badge = eventTypeBadge(ev.event_type);
                    return (
                      <tr
                        key={`${ev.time}-${ev.event_type}-${idx}`}
                        className={
                          isNext
                            ? "bg-[var(--accent-soft)]/60"
                            : passed
                              ? "opacity-60"
                              : ""
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                          {ev.time}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">{ev.label}</td>
                        <td className="py-2.5 px-3 text-xs">
                          {isNext ? (
                            <span className="font-semibold text-[var(--accent)]">
                              Sıradaki ({formatCountdown(clientLive.nextEv!.seconds_remaining)})
                            </span>
                          ) : passed ? (
                            <span className="text-[var(--text-secondary)]">Geçti</span>
                          ) : (
                            <span className="text-[var(--text-secondary)]">Bekliyor</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              void handleManualRing(
                                ev.event_type,
                                ev.label,
                                ev.sound_key,
                                ev.tts_text ?? ""
                              )
                            }
                            className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium cursor-pointer"
                          >
                            Şimdi Çal
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* SEKME 2: Haftalık Zil Programı (7 Gün) */}
      {activeTab === "profiles" && (
        <div className="space-y-5">
          {/* 7 Günlük Kart Şeridi */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {WEEKDAY_LABELS.map((w) => {
              const dayItem = overview?.day_schedules.find(
                (d) => d.weekday === w.day
              );
              const isSelected = selectedWeekday === w.day;
              const isToday = overview?.weekday === w.day;
              const firstStart = dayItem?.slots[0]?.start;
              const lastEnd = dayItem?.slots[dayItem.slots.length - 1]?.end;
              return (
                <button
                  key={w.day}
                  type="button"
                  onClick={() => {
                    setSelectedWeekday(w.day);
                    setCopyTargets(
                      WEEKDAY_LABELS.filter((x) => x.day !== w.day && x.day <= 4).map(
                        (x) => x.day
                      )
                    );
                  }}
                  className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                    isSelected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display font-bold text-sm">
                      {w.full}
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full ${
                        dayItem?.is_enabled ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                      title={dayItem?.is_enabled ? "Zil Aktif" : "Zil Kapalı"}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>
                      {dayItem?.is_enabled
                        ? `${dayItem.slots.length} ders`
                        : "Kapalı"}
                    </span>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--accent)] text-white text-[9px] font-bold">
                        Bugün
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                    {dayItem?.is_enabled && firstStart && lastEnd
                      ? `${firstStart}–${lastEnd}`
                      : "—"}
                  </div>
                </button>
              );
            })}
          </div>

          {draftDay ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Sol / Ana: Seçili Günün Saat Tablosu */}
              <div className="lg:col-span-8 space-y-4">
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-base font-display font-bold">
                        {
                          WEEKDAY_LABELS.find((w) => w.day === draftDay.weekday)
                            ?.full
                        }{" "}
                        Programı
                      </h2>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftDay({
                            ...draftDay,
                            is_enabled: !draftDay.is_enabled,
                          })
                        }
                        className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                          draftDay.is_enabled
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-500/20 text-[var(--text-secondary)]"
                        }`}
                      >
                        {draftDay.is_enabled ? "Zil Aktif" : "Bu Gün Kapalı"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSyncDayToSchool()}
                        className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] text-xs font-semibold cursor-pointer"
                      >
                        Okul Ayarlarına Aktar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveDraftDay()}
                        className="px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" /> Günü Kaydet
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[var(--text-secondary)] mb-1">
                        Gün Açıklaması
                      </label>
                      <input
                        type="text"
                        value={draftDay.label}
                        onChange={(e) =>
                          setDraftDay({ ...draftDay, label: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[var(--text-secondary)] mb-1">
                        Öğrenci Ön Zili (dk önce)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={draftDay.student_bell_offset_min}
                        onChange={(e) =>
                          setDraftDay({
                            ...draftDay,
                            student_bell_offset_min: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Pratik Saat Kaydırma ve Satır Ekleme Şeridi */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)] mr-1">
                        Tüm Saatleri Kaydır:
                      </span>
                      {[-10, -5, 5, 10].map((delta) => (
                        <button
                          key={delta}
                          type="button"
                          onClick={() => void handleShiftDay(delta)}
                          className="px-2 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold tabular-nums cursor-pointer"
                        >
                          {delta > 0 ? `+${delta}` : delta} dk
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddSlotRow}
                      className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Ders Satırı Ekle
                    </button>
                  </div>

                  {/* Slot Tablosu */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
                          <th className="py-2 px-2">Ders</th>
                          <th className="py-2 px-2">Başlangıç</th>
                          <th className="py-2 px-2">Bitiş</th>
                          <th className="py-2 px-2 text-center">Öğrenci</th>
                          <th className="py-2 px-2 text-center">Öğretmen</th>
                          <th className="py-2 px-2 text-center">Çıkış</th>
                          <th className="py-2 px-2 text-center">Öğle</th>
                          <th className="py-2 px-2 text-right">Sil</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {draftDay.slots.map((sl, idx) => {
                          const updateSlot = (patch: Partial<BellSlotItem>) => {
                            const next = [...draftDay.slots];
                            next[idx] = { ...next[idx], ...patch };
                            setDraftDay({ ...draftDay, slots: next });
                          };
                          return (
                            <tr key={`${sl.period}-${idx}`}>
                              <td className="py-1.5 px-2 font-semibold tabular-nums">
                                {sl.period}. Ders
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="time"
                                  value={sl.start}
                                  onChange={(e) =>
                                    updateSlot({ start: e.target.value })
                                  }
                                  className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="time"
                                  value={sl.end}
                                  onChange={(e) =>
                                    updateSlot({ end: e.target.value })
                                  }
                                  className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-app)] tabular-nums"
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={sl.student_bell}
                                  onChange={(e) =>
                                    updateSlot({ student_bell: e.target.checked })
                                  }
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={sl.teacher_bell}
                                  onChange={(e) =>
                                    updateSlot({ teacher_bell: e.target.checked })
                                  }
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={sl.exit_bell}
                                  onChange={(e) =>
                                    updateSlot({ exit_bell: e.target.checked })
                                  }
                                />
                              </td>
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={sl.is_lunch_after}
                                  onChange={(e) =>
                                    updateSlot({
                                      is_lunch_after: e.target.checked,
                                    })
                                  }
                                />
                              </td>
                              <td className="py-1.5 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSlotRow(idx)}
                                  className="p-1 rounded text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                  title="Satırı Sil"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Sağ: Diğer Günlere Uygula + Otomatik Saat Üretici + Hazır Şablonlar */}
              <div className="lg:col-span-4 space-y-4">
                {/* Diğer Günlere Kopyala / Uygula */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold">
                    <Copy className="w-4 h-4 text-[var(--accent)]" />
                    Diğer Günlere Uygula
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Bu günün saatlerini tek tıkla diğer günlere kopyalayın:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyDayToTargets([0, 1, 2, 3])}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold cursor-pointer"
                    >
                      Pzt–Per&apos;e Uygula
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyDayToTargets([0, 1, 2, 3, 4])
                      }
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold cursor-pointer"
                    >
                      Hafta İçine (Pzt–Cum)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyDayToTargets([0, 1, 2, 3, 4, 5, 6])
                      }
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold cursor-pointer"
                    >
                      Tüm Haftaya (7 Gün)
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {WEEKDAY_LABELS.filter((w) => w.day !== draftDay.weekday).map(
                      (w) => {
                        const checked = copyTargets.includes(w.day);
                        return (
                          <button
                            key={w.day}
                            type="button"
                            onClick={() =>
                              setCopyTargets(
                                checked
                                  ? copyTargets.filter((d) => d !== w.day)
                                  : [...copyTargets, w.day].sort()
                              )
                            }
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                              checked
                                ? "bg-[var(--accent)] text-white"
                                : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {w.short}
                          </button>
                        );
                      }
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDayToTargets(copyTargets)}
                    className="w-full py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
                  >
                    Seçili Günlere Kopyala
                  </button>
                </section>

                {/* Otomatik Saat Üretici */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold">
                    <Wand2 className="w-4 h-4 text-[var(--accent)]" />
                    Otomatik Saat Üretici
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        İlk Ders
                      </label>
                      <input
                        type="time"
                        value={genStart}
                        onChange={(e) => setGenStart(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Ders Sayısı
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={genCount}
                        onChange={(e) => setGenCount(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Ders (dk)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={90}
                        value={genLessonMin}
                        onChange={(e) => setGenLessonMin(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Teneffüs (dk)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={genBreakMin}
                        onChange={(e) => setGenBreakMin(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Öğle Arası (Ders)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        value={genLunchAfter}
                        onChange={(e) => setGenLunchAfter(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Öğle (dk)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={genLunchMin}
                        onChange={(e) => setGenLunchMin(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleGenerateSlotsIntoDraft()}
                    className="w-full py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                    Bu Güne Saat Üret
                  </button>
                </section>

                {/* Hazır Şablonlar */}
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-display font-semibold">
                    <Layers className="w-4 h-4 text-[var(--accent)]" />
                    Hazır Şablonlar
                  </div>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) =>
                      setSelectedTemplateId(
                        e.target.value ? Number(e.target.value) : ""
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                  >
                    <option value="">Şablon seçin...</option>
                    {overview?.profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.slots.length} ders)
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleApplyTemplate([draftDay.weekday])}
                      className="py-1.5 px-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold cursor-pointer"
                    >
                      Bu Güne Uygula
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleApplyTemplate([0, 1, 2, 3, 4])
                      }
                      className="py-1.5 px-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-surface-muted)] text-[11px] font-semibold cursor-pointer"
                    >
                      Hafta İçine Uygula
                    </button>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex gap-2">
                    <input
                      type="text"
                      value={newProfileName}
                      onChange={(e) => setNewProfileName(e.target.value)}
                      placeholder="Bu günü şablon kaydet..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveCurrentDayAsTemplate()}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-muted)] hover:opacity-90 text-xs font-semibold cursor-pointer"
                    >
                      Kaydet
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* SEKME 3: Ses Kütüphanesi & Amfi */}
      {activeTab === "sounds" && cfg && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-display font-semibold">
              Zil Türlerine Ses Ataması
            </h2>
            <div className="space-y-3">
              {[
                { key: "student_sound", label: "Öğrenci Toplanma Zili" },
                { key: "teacher_sound", label: "Öğretmen / Ders Başlangıç Zili" },
                { key: "exit_sound", label: "Teneffüs / Ders Bitiş Zili" },
                { key: "lunch_sound", label: "Öğle Arası Zili" },
                { key: "anthem_sound", label: "Tören / İstiklal Marşı Çağrısı" },
                { key: "emergency_sound", label: "Acil Durum / Tahliye Sireni" },
              ].map((item) => {
                const curVal = cfg[item.key as keyof typeof cfg] as string;
                return (
                  <div
                    key={item.key}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3"
                  >
                    <span className="text-xs font-semibold">{item.label}</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={curVal}
                        onChange={(e) =>
                          void handleUpdateSettings({
                            [item.key]: e.target.value,
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                      >
                        {overview?.sounds.map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.is_custom ? `[Özel] ${s.name}` : s.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          await unlockAudioContext();
                          playBellSound(curVal, cfg.master_volume);
                        }}
                        className="p-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer"
                        title="Önizle"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Çıkış Modu & Teneffüs Müziği */}
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Ses Çıkış Hedefi</span>
                <select
                  value={cfg.audio_output_mode}
                  onChange={(e) =>
                    void handleUpdateSettings({ audio_output_mode: e.target.value })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                >
                  <option value="browser">Tarayıcı / Dijital Pano (Web Audio)</option>
                  <option value="server">Pardus Sunucu Amfi Çıkışı (Yerel)</option>
                  <option value="both">Her İkisi Birden</option>
                </select>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Teneffüs Arka Plan Müziği</span>
                  <input
                    type="checkbox"
                    checked={cfg.break_music_enabled}
                    onChange={(e) =>
                      void handleUpdateSettings({
                        break_music_enabled: e.target.checked,
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={cfg.break_music_sound ?? ""}
                    onChange={(e) =>
                      void handleUpdateSettings({
                        break_music_sound: e.target.value || null,
                      })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                  >
                    <option value="">Özel MP3/OGG seçin...</option>
                    {overview?.sounds
                      .filter((s) => s.is_custom)
                      .map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                  <span className="text-xs tabular-nums">%{cfg.break_music_volume}</span>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    value={cfg.break_music_volume}
                    onChange={(e) =>
                      void handleUpdateSettings({
                        break_music_volume: Number(e.target.value),
                      })
                    }
                    className="w-24 accent-[var(--accent)]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Sağ: Özel MP3/WAV/OGG Yükleme */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold">
                Özel Ses Dosyaları (MP3 / WAV / OGG)
              </h2>
              <label className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Ses Yükle
                <input
                  type="file"
                  accept=".mp3,.wav,.ogg"
                  className="hidden"
                  onChange={(e) => void handleUploadSound(e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {overview?.sounds.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{s.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {s.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await unlockAudioContext();
                        playBellSound(s.key, cfg.master_volume);
                      }}
                      className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                      title="Dinle"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                    {s.is_custom && s.filename && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBellSound(s.filename!);
                          setMessage("Ses dosyası silindi.");
                          await loadOverview();
                        }}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        title="Sil"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SEKME 4: Zamanlanmış Anonslar */}
      {activeTab === "announcements" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAnnouncement}
            className="lg:col-span-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <h2 className="text-base font-display font-semibold">
              Yeni Zamanlanmış Anons / Tören
            </h2>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Başlık
              </label>
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Örn: Pazartesi Bayrak Töreni"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Saat
                </label>
                <input
                  type="time"
                  required
                  value={annTime}
                  onChange={(e) => setAnnTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Tek Seferlik Tarih (Opsiyonel)
                </label>
                <input
                  type="date"
                  value={annSpecificDate}
                  onChange={(e) => setAnnSpecificDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                />
              </div>
            </div>

            {!annSpecificDate && (
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Haftanın Günleri
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((w) => {
                    const has = annWeekdays.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() =>
                          setAnnWeekdays(
                            has
                              ? annWeekdays.filter((d) => d !== w.day)
                              : [...annWeekdays, w.day].sort()
                          )
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                          has
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {w.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Anons Giriş Sesi
              </label>
              <select
                value={annSound}
                onChange={(e) => setAnnSound(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                {overview?.sounds.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">
                Türkçe Sesli Okuma Metni (TTS - Opsiyonel)
              </label>
              <textarea
                rows={2}
                value={annTts}
                onChange={(e) => setAnnTts(e.target.value)}
                placeholder="Örn: Dikkat! Öğrencilerimizin tören alanına geçmeleri rica olunur."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              Anonsu Kaydet
            </button>
          </form>

          <section className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="text-base font-display font-semibold">
              Kayıtlı Zamanlanmış Anonslar
            </h2>
            {!overview || overview.announcements.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                Henüz zamanlanmış anons eklenmedi.
              </p>
            ) : (
              <div className="space-y-2">
                {overview.announcements.map((a: BellAnnouncement) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm tabular-nums text-[var(--accent)]">
                          {a.time_hhmm}
                        </span>
                        <span className="font-semibold text-sm">{a.title}</span>
                      </div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {a.specific_date
                          ? `Tarih: ${a.specific_date}`
                          : `Günler: ${a.weekdays
                              .map((d) => WEEKDAY_LABELS.find((w) => w.day === d)?.short)
                              .filter(Boolean)
                              .join(", ")}`}
                        {a.tts_text ? ` • TTS: "${a.tts_text}"` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleManualRing(
                            "announcement",
                            a.title,
                            a.sound_key ?? "builtin:anthem_fanfare",
                            a.tts_text
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs font-medium cursor-pointer"
                      >
                        Test Et
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateBellAnnouncement(a.id, { is_active: !a.is_active });
                          await loadOverview();
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          a.is_active
                            ? "bg-emerald-600/15 text-emerald-600 dark:text-emerald-300"
                            : "bg-slate-500/15 text-[var(--text-secondary)]"
                        }`}
                      >
                        {a.is_active ? "Aktif" : "Pasif"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteBellAnnouncement(a.id);
                          await loadOverview();
                        }}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SEKME 5: Zil Günlüğü */}
      {activeTab === "logs" && (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold">
              Son Zil ve Anons Kayıtları
            </h2>
            <button
              type="button"
              onClick={async () => {
                if (!termId) return;
                await clearBellLogs(termId);
                setMessage("Zil günlüğü temizlendi.");
                await loadOverview();
              }}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" /> Günlüğü Temizle
            </button>
          </div>

          {!overview || overview.recent_logs.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Henüz kaydedilmiş zil olayı yok.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
                    <th className="py-2 px-3">Zaman</th>
                    <th className="py-2 px-3">Kaynak</th>
                    <th className="py-2 px-3">Olay</th>
                    <th className="py-2 px-3">Profil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {overview.recent_logs.map((lg) => (
                    <tr key={lg.id}>
                      <td className="py-2 px-3 font-mono tabular-nums">
                        {new Date(lg.triggered_at).toLocaleString("tr-TR")}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            lg.source === "auto"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                          }`}
                        >
                          {lg.source === "auto" ? "Otomatik" : "Manuel"}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-medium">{lg.label}</td>
                      <td className="py-2 px-3 text-[var(--text-secondary)]">
                        {lg.profile_name || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
