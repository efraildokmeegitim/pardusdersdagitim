import { useCallback, useEffect, useState } from "react";
import { Maximize2, Megaphone, RefreshCw, Shield, UserMinus } from "lucide-react";
import type { KioskBoardData } from "../types/ibe_kiosk";
import { getKioskBoard } from "../services/api";
import { formatDateTr } from "../utils/date";

export function KioskBoard() {
  const [board, setBoard] = useState<KioskBoardData | null>(null);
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
      setClock(
        new Date().toLocaleTimeString("tr-TR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [loadBoard]);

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
            {board?.school_name ?? "Pardus Okul Yönetim Sistemi"} — Öğretmenler
            Odası Panosu
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {board?.term_name} • {board ? formatDateTr(board.date) : ""}
            {board?.weekday === 4 ? " (Cuma Zil Programı)" : ""}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-3xl font-display font-bold tabular-nums text-blue-400">
            {clock}
          </div>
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
                {board.bells.slice(0, 10).map((b) => (
                  <div
                    key={b.period}
                    className="flex justify-between rounded bg-slate-800/50 px-2 py-1"
                  >
                    <span className="text-slate-400">{b.period}. Ders</span>
                    <span>
                      {b.start} – {b.end}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
