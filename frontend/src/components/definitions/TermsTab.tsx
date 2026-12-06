import { useState, type FormEvent } from "react";
import {
  Archive,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  GitBranch,
  Plus,
  X,
} from "lucide-react";
import type { AcademicTerm, ProgramVersion } from "../../types/definitions";
import {
  activateProgramVersion,
  activateTerm,
  archiveTerm,
  cloneTerm,
  createProgramVersion,
  createTerm,
} from "../../services/api";
import { formatDateTr } from "../../utils/date";

interface TermsTabProps {
  terms: AcademicTerm[];
  selectedTerm: AcademicTerm | null;
  versions: ProgramVersion[];
  onRefreshAll: (selectTermId?: number, selectVersionId?: number) => Promise<void>;
}

export function TermsTab({
  terms,
  selectedTerm,
  versions,
  onRefreshAll,
}: TermsTabProps) {
  const [showTermForm, setShowTermForm] = useState(terms.length === 0);
  const [showVersionForm, setShowVersionForm] = useState(versions.length === 0);
  const [confirmArchiveId, setConfirmArchiveId] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("2026-09-07");
  const [endDate, setEndDate] = useState("2027-01-22");
  const [cloneSourceId, setCloneSourceId] = useState<number | "">("");

  const [verName, setVerName] = useState("");
  const [verEffectiveFrom, setVerEffectiveFrom] = useState("2026-12-07");
  const [verSourceId, setVerSourceId] = useState<number | "">("");
  const [verNotes, setVerNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleCreateTerm = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const created = cloneSourceId
        ? await cloneTerm(Number(cloneSourceId), {
            name: name.trim(),
            start_date: startDate,
            end_date: endDate,
          })
        : await createTerm({
            name: name.trim(),
            start_date: startDate,
            end_date: endDate,
            is_active: true,
          });
      setName("");
      setCloneSourceId("");
      setShowTermForm(false);
      setMsg(`"${created.name}" dönemi oluşturuldu.`);
      await onRefreshAll(created.id);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "İşlem başarısız");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVersion = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !verName.trim()) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const created = await createProgramVersion(selectedTerm.id, {
        name: verName.trim(),
        effective_from: verEffectiveFrom || null,
        notes: verNotes.trim() || null,
        source_version_id: verSourceId ? Number(verSourceId) : null,
      });
      setVerName("");
      setVerNotes("");
      setShowVersionForm(false);
      setMsg(`"${created.name}" taslak sürümü oluşturuldu.`);
      await onRefreshAll(selectedTerm.id, created.id);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Sürüm oluşturulamadı");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-500/20 bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm flex items-center justify-between gap-2 poys-fade-in">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            aria-label="Mesajı kapat"
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {err && (
        <div className="px-4 py-2.5 rounded-xl border border-rose-500/20 bg-[var(--status-err-bg)] text-[var(--status-err)] text-sm flex items-center justify-between gap-2 poys-fade-in">
          <span>{err}</span>
          <button
            type="button"
            onClick={() => setErr(null)}
            aria-label="Hatayı kapat"
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Eğitim-Öğretim Dönemleri */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
        <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-display font-semibold">
                    Eğitim-Öğretim Dönemleri
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                    {terms.length} Dönem
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Yeni dönem oluşturun, önceki dönemden verileri klonlayın veya
                  tamamlanan dönemleri salt-okunur arşive alın.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowTermForm((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                showTermForm
                  ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yeni Dönem</span>
              {showTermForm ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showTermForm && (
            <form
              onSubmit={handleCreateTerm}
              className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 md:grid-cols-5 gap-3 items-end poys-fade-in"
            >
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Dönem Adı
                </label>
                <input
                  type="text"
                  required
                  placeholder="Örn: 2026-2027 2. Dönem"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Başlangıç
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Bitiş
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Veri Kopyala (Opsiyonel)
                </label>
                <select
                  value={cloneSourceId}
                  onChange={(e) =>
                    setCloneSourceId(
                      e.target.value ? Number(e.target.value) : ""
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                >
                  <option value="">Sıfırdan Başla</option>
                  {terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} verilerini kopyala
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-5 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
                >
                  {cloneSourceId ? (
                    <Copy className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span>
                    {cloneSourceId
                      ? "Önceki Dönemden Kopyala"
                      : "Dönem Oluştur"}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="overflow-x-auto max-h-[38vh] overflow-y-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
              <tr className="text-xs text-[var(--text-secondary)]">
                <th className="py-2.5 pl-5 pr-4 font-semibold">Dönem</th>
                <th className="py-2.5 px-4 font-semibold">Tarih Aralığı</th>
                <th className="py-2.5 px-4 font-semibold">Durum</th>
                <th className="py-2.5 pl-4 pr-5 text-right font-semibold">
                  İşlem
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {terms.map((t) => (
                <tr
                  key={t.id}
                  className={`transition-colors ${
                    t.is_active
                      ? "bg-[var(--status-ok-bg)]/30"
                      : "hover:bg-[var(--bg-surface-muted)]/60"
                  }`}
                >
                  <td className="py-2.5 pl-5 pr-4 font-medium">
                    {t.name}
                    {selectedTerm?.id === t.id && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[10px]">
                        Seçili
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                    {formatDateTr(t.start_date)} – {formatDateTr(t.end_date)}
                  </td>
                  <td className="py-2.5 px-4">
                    {t.is_readonly ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--status-warn-bg)] text-[var(--status-warn)] text-xs font-medium">
                        Salt-Okunur Arşiv
                      </span>
                    ) : t.is_active ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-xs font-medium">
                        Aktif Dönem
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] text-xs">
                        Pasif
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pl-4 pr-5 text-right space-x-2 whitespace-nowrap">
                    {!t.is_active && !t.is_readonly && (
                      <button
                        type="button"
                        onClick={async () => {
                          await activateTerm(t.id);
                          await onRefreshAll(t.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Aktif Yap
                      </button>
                    )}
                    {!t.is_readonly &&
                      (confirmArchiveId === t.id ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] text-[var(--status-warn)] font-medium">
                            Arşivlensin mi?
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              await archiveTerm(t.id);
                              setConfirmArchiveId(null);
                              await onRefreshAll(t.id);
                            }}
                            className="px-2 py-1 rounded-md bg-[var(--status-warn)] text-white text-[11px] font-medium cursor-pointer"
                          >
                            Onayla
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmArchiveId(null)}
                            className="px-2 py-1 rounded-md border border-[var(--border-subtle)] text-[11px] cursor-pointer"
                          >
                            İptal
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmArchiveId(t.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--status-warn)] hover:bg-[var(--status-warn-bg)] cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Arşivle
                        </button>
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dönem İçi Çoklu Program Sürümleri */}
      {selectedTerm && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden">
          <div className="p-5 border-b border-[var(--border-subtle)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <GitBranch className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-display font-semibold">
                      Dönem İçi Program Sürümleri ({selectedTerm.name})
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                      {versions.length} Sürüm
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Öğretmen geliş-gidişlerinde mevcut programı bozmadan yeni
                    sürüm türetin ve yürürlük tarihiyle devreye alın.
                  </p>
                </div>
              </div>

              {!selectedTerm.is_readonly && (
                <button
                  type="button"
                  onClick={() => setShowVersionForm((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    showVersionForm
                      ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Program Sürümü</span>
                  {showVersionForm ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {!selectedTerm.is_readonly && showVersionForm && (
              <form
                onSubmit={handleCreateVersion}
                className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 md:grid-cols-4 gap-3 items-end poys-fade-in"
              >
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Yeni Sürüm Adı
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Örn: 2. Program (Aralık Revizyonu)"
                    value={verName}
                    onChange={(e) => setVerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Planlanan Yürürlük Tarihi
                  </label>
                  <input
                    type="date"
                    value={verEffectiveFrom}
                    onChange={(e) => setVerEffectiveFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Atamaları Kopyala
                  </label>
                  <select
                    value={verSourceId}
                    onChange={(e) =>
                      setVerSourceId(
                        e.target.value ? Number(e.target.value) : ""
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                  >
                    <option value="">Boş Taslak Oluştur</option>
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} sürümünden klonla
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Açıklama / Gerekçe
                  </label>
                  <input
                    type="text"
                    placeholder="Öğretmen görev değişikliği vb."
                    value={verNotes}
                    onChange={(e) => setVerNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                  />
                </div>
                <div className="md:col-span-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Yeni Program Sürümü Oluştur</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="overflow-x-auto max-h-[38vh] overflow-y-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                <tr className="text-xs text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-4 font-semibold">Sürüm Adı</th>
                  <th className="py-2.5 px-4 font-semibold">
                    Yürürlük Aralığı
                  </th>
                  <th className="py-2.5 px-4 font-semibold">Durum</th>
                  <th className="py-2.5 px-4 font-semibold">Not</th>
                  <th className="py-2.5 pl-4 pr-5 text-right font-semibold">
                    İşlem
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {versions.map((v) => (
                  <tr
                    key={v.id}
                    className={`transition-colors ${
                      v.status === "active"
                        ? "bg-[var(--status-ok-bg)]/30"
                        : "hover:bg-[var(--bg-surface-muted)]/60"
                    }`}
                  >
                    <td className="py-2.5 pl-5 pr-4 font-medium">{v.name}</td>
                    <td className="py-2.5 px-4 tabular-nums text-xs text-[var(--text-secondary)]">
                      {formatDateTr(v.effective_from)} –{" "}
                      {v.effective_to
                        ? formatDateTr(v.effective_to)
                        : "Devam Ediyor"}
                    </td>
                    <td className="py-2.5 px-4">
                      {v.status === "active" ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-xs font-medium">
                          Yürürlükte
                        </span>
                      ) : v.status === "draft" ? (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium">
                          Taslak
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] text-xs">
                          Geçmiş Sürüm
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[var(--text-secondary)]">
                      {v.notes ?? "—"}
                    </td>
                    <td className="py-2.5 pl-4 pr-5 text-right">
                      {v.status !== "active" && !selectedTerm.is_readonly && (
                        <button
                          type="button"
                          onClick={async () => {
                            const eff =
                              v.effective_from ||
                              new Date().toISOString().slice(0, 10);
                            await activateProgramVersion(
                              selectedTerm.id,
                              v.id,
                              eff
                            );
                            await onRefreshAll(selectedTerm.id, v.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Yürürlüğe Al
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
