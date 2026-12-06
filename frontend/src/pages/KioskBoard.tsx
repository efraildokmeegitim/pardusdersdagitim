import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Maximize2,
  Megaphone,
  RefreshCw,
  Shield,
  UserMinus,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { KioskBoardData } from "../types/ibe_kiosk";
import { getKioskBoard } from "../services/api";
import { formatDateTr } from "../utils/date";
import { playBellSound, speakTurkish, unlockAudioContext } from "../utils/bellAudio";

function hhmmToSec(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 3600 + (m || 0) * 60;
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

export function KioskBoard() {
  const [board, setBoard] = useState<KioskBoardData | null>(null);
  const [kioskAudio, setKioskAudio] = useState(false);
  const lastFiredRef = useRef<Set<string>>(new Set());
  const [nowDate, setNowDate] = useState(() => new Date());
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  );

  const loadBoard = useCallback(async () => {
    try {
      const data = await getKioskBoard();
      setBoard(data);
    } catch {
      // Ağ kesintisinde son veriyi koru
    }
  }, []);

  useEffect(() => {
    void loadBoard();
    const poll = setInterval(() => void loadBoard(), 30_000);
    const tick = setInterval(() => {
      const current = new Date();
      setNowDate(current);
      setClock(
        current.toLocaleTimeString("tr-TR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );

      if (kioskAudio && board?.bell_events && current.getSeconds() <= 2) {
        const hh = String(current.getHours()).padStart(2, "0");
        const mm = String(current.getMinutes()).padStart(2, "0");
        const nowHHMM = `${hh}:${mm}`;
        const todayIso = current.toISOString().slice(0, 10);
        for (const ev of board.bell_events) {
          if (ev.time === nowHHMM) {
            const key = `${todayIso}|${ev.time}|${ev.event_type}|${ev.label}`;
            if (!lastFiredRef.current.has(key)) {
              lastFiredRef.current.add(key);
              playBellSound(ev.sound_key, 85);
              if (ev.tts_text) {
                setTimeout(() => speakTurkish(ev.tts_text || "", 85), 1400);
              }
            }
          }
        }
      }
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [loadBoard, kioskAudio, board]);

  const { nowSec, nextBell } = useMemo(() => {
    const sec =
      nowDate.getHours() * 3600 +
      nowDate.getMinutes() * 60 +
      nowDate.getSeconds();
    let next: { time: string; label: string; remaining: number } | null = null;
    for (const ev of board?.bell_events ?? []) {
      const evSec = hhmmToSec(ev.time);
      if (evSec > sec) {
        next = { time: ev.time, label: ev.label, remaining: evSec - sec };
        break;
      }
    }
    return { nowSec: sec, nextBell: next };
  }, [nowDate, board]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Üst Pano Başlığı */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-display font-bold tracking-tight text-white">
            {board?.school_name ?? "PARS — Pardus Akıllı Okul Yönetim Sistemi"} — Öğretmenler
            Odası Panosu
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {board?.term_name} • {board ? formatDateTr(board.date) : ""}
            {board?.active_bell_profile
              ? ` (${board.active_bell_profile})`
              : board?.weekday === 4
                ? " (Cuma Zil Programı)"
                : ""}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {nextBell && (
            <div className="hidden md:flex items-center gap-2 rounded-xl bg-slate-900 border border-slate-800 px-3.5 py-2 text-xs">
              <Bell className="w-4 h-4 text-amber-400" />
              <span className="text-slate-300 truncate max-w-[200px]">
                {nextBell.label}
              </span>
              <span className="font-mono font-bold text-amber-300 tabular-nums">
                {formatCountdown(nextBell.remaining)}
              </span>
            </div>
          )}
          <div className="text-3xl font-display font-bold tabular-nums text-blue-400">
            {clock}
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!kioskAudio) {
                await unlockAudioContext();
              }
              setKioskAudio((v) => !v);
            }}
            className={`p-2 rounded-lg cursor-pointer ${
              kioskAudio
                ? "bg-emerald-600 text-white"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200"
            }`}
            title={kioskAudio ? "Kiosk Zili Açık" : "Kiosk Zil Sesini Aç"}
          >
            {kioskAudio ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Yenile"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Tam Ekran"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Günün Nöbetçileri */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-display font-semibold flex items-center gap-2 text-emerald-400">
            <Shield className="w-5 h-5" />
            Günün Nöbetçi Öğretmenleri
          </h2>
          {!board || board.duties.length === 0 ? (
            <p className="text-sm text-slate-400">Bugün için nöbet kaydı yok.</p>
          ) : (
            <div className="space-y-2">
              {board.duties.map((d, i) => (
                <div
                  key={i}
                  className="flex justify-between items-center rounded-lg bg-slate-800/70 px-3 py-2 text-sm"
                >
                  <span className="text-slate-300">{d.location}</span>
                  <span className="font-semibold text-white">{d.teacher}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* İzinli Öğretmenler & İkame */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-display font-semibold flex items-center gap-2 text-amber-400">
            <UserMinus className="w-5 h-5" />
            İzinli / Sevkli Öğretmenler ve İkame
          </h2>
          {!board ||
          (board.leaves.length === 0 && board.substitutions.length === 0) ? (
            <p className="text-sm text-slate-400">
              Bugün izinli öğretmen bulunmuyor.
            </p>
          ) : (
            <div className="space-y-2 text-sm">
              {board.leaves.map((lv, i) => (
                <div
                  key={i}
                  className="flex justify-between rounded-lg bg-slate-800/70 px-3 py-2"
                >
                  <span className="font-semibold">{lv.teacher}</span>
                  <span className="text-amber-300 text-xs">
                    {lv.leave_type} ({lv.scope})
                  </span>
                </div>
              ))}
              {board.substitutions.map((s, i) => (
                <div
                  key={`sub-${i}`}
                  className="rounded-lg bg-blue-950/60 border border-blue-800/50 px-3 py-2 text-xs"
                >
                  <strong>{s.period}. Ders:</strong> {s.original_teacher} yerine{" "}
                  <strong className="text-blue-300">
                    {s.substitute_teacher}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Duyurular & Zil Saatleri */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
          <div className="space-y-2">
            <h2 className="text-base font-display font-semibold flex items-center gap-2 text-blue-400">
              <Megaphone className="w-5 h-5" />
              İdari Duyurular
            </h2>
            {!board || board.announcements.length === 0 ? (
              <p className="text-sm text-slate-400">Aktif duyuru yok.</p>
            ) : (
              board.announcements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-lg bg-slate-800/70 p-3 space-y-1"
                >
                  <div className="font-semibold text-sm text-white">
                    {a.title}
                  </div>
                  {a.body && (
                    <div className="text-xs text-slate-300">{a.body}</div>
                  )}
                </div>
              ))
            )}
          </div>

          {board && board.bells.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Bugünün Zil Saatleri
              </h3>
              <div className="grid grid-cols-2 gap-1.5 text-xs tabular-nums">
                {board.bells.slice(0, 12).map((b) => {
                  const isActive =
                    nowSec >= hhmmToSec(b.start) && nowSec < hhmmToSec(b.end);
                  return (
                    <div
                      key={b.period}
                      className={`flex justify-between rounded px-2 py-1 ${
                        isActive
                          ? "bg-blue-600/30 border border-blue-500/50 text-white font-semibold"
                          : "bg-slate-800/50"
                      }`}
                    >
                      <span className={isActive ? "text-blue-200" : "text-slate-400"}>
                        {b.period}. Ders
                      </span>
                      <span>
                        {b.start} – {b.end}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
