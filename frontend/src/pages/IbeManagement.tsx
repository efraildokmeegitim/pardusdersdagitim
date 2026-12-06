import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Download, Plus, Trash2 } from "lucide-react";
import type {
  AcademicTerm,
  ClassRoom,
  ProgramVersion,
  Teacher,
} from "../types/definitions";
import type {
  IbeBusiness,
  IbeConflict,
  IbePlacementDetail,
} from "../types/ibe_kiosk";
import {
  checkIbeConflicts,
  createIbeBusiness,
  createIbePlacement,
  deleteIbeBusiness,
  deleteIbePlacement,
  getReportUrl,
  listClasses,
  listIbeBusinesses,
  listIbePlacements,
  listTeachers,
} from "../services/api";
import { WEEKDAYS_TR } from "../utils/date";

interface IbeManagementProps {
  selectedTerm: AcademicTerm | null;
  selectedVersion: ProgramVersion | null;
}

export function IbeManagement({
  selectedTerm,
  selectedVersion,
}: IbeManagementProps) {
  const [businesses, setBusinesses] = useState<IbeBusiness[]>([]);
  const [placements, setPlacements] = useState<IbePlacementDetail[]>([]);
  const [conflicts, setConflicts] = useState<IbeConflict[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);

  const [bizName, setBizName] = useState("");
  const [bizSector, setBizSector] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizTrainer, setBizTrainer] = useState("");

  const [plBizId, setPlBizId] = useState<number | "">("");
  const [plStudent, setPlStudent] = useState("");
  const [plStudentNo, setPlStudentNo] = useState("");
  const [plClassId, setPlClassId] = useState<number | "">("");
  const [plCoordId, setPlCoordId] = useState<number | "">("");
  const [plDay, setPlDay] = useState(2);
  const [plHours, setPlHours] = useState(4);

  const loadData = useCallback(async () => {
    if (!selectedTerm) return;
    const [b, p, c, t, cl] = await Promise.all([
      listIbeBusinesses(selectedTerm.id),
      listIbePlacements(selectedTerm.id),
      checkIbeConflicts(selectedTerm.id, selectedVersion?.id),
      listTeachers(selectedTerm.id),
      listClasses(selectedTerm.id),
    ]);
    setBusinesses(b);
    setPlacements(p);
    setConflicts(c);
    setTeachers(t.filter((x) => x.is_active));
    setClasses(cl);
  }, [selectedTerm, selectedVersion?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddBusiness = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !bizName.trim()) return;
    await createIbeBusiness({
      term_id: selectedTerm.id,
      name: bizName.trim(),
      sector: bizSector.trim(),
      address: "",
      contact_person: "",
      phone: bizPhone.trim(),
      master_trainer: bizTrainer.trim(),
    });
    setBizName("");
    setBizSector("");
    setBizPhone("");
    setBizTrainer("");
    await loadData();
  };

  const handleAddPlacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !plBizId || !plStudent.trim() || !plCoordId) return;
    await createIbePlacement({
      term_id: selectedTerm.id,
      business_id: Number(plBizId),
      student_name: plStudent.trim(),
      student_no: plStudentNo.trim(),
      class_id: plClassId ? Number(plClassId) : null,
      coordinator_teacher_id: Number(plCoordId),
      supervision_day: plDay,
      weekly_hours: plHours,
    });
    setPlStudent("");
    setPlStudentNo("");
    await loadData();
  };

  if (!selectedTerm) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        MTAL İşletme / İBE yönetimi için önce bir eğitim-öğretim dönemi seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            MTAL Koordinatörlük ve İşletme (İBE) Yönetimi
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} — İşletme, öğrenci ve koordinatör denetim
            günlerini yönetir; ders programıyla çakışmaları anlık kontrol eder.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={getReportUrl(
              `/api/ibe/pdf?term_id=${selectedTerm.id}&form_type=coordinator`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            Koordinatörlük Formu PDF
          </a>
          <a
            href={getReportUrl(
              `/api/ibe/pdf?term_id=${selectedTerm.id}&form_type=attendance`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-3.5 h-3.5" />
            Devam Çizelgesi PDF
          </a>
        </div>
      </div>

      {conflicts.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-[var(--status-warn-bg)] text-[var(--status-warn)] p-4 text-xs space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Koordinatörlük – Ders Programı Çakışma Uyarıları
          </div>
          {conflicts.map((c, idx) => (
            <div key={idx}>• {c.message}</div>
          ))}
        </div>
      )}

      {/* İşletmeler */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">
          Anlaşmalı İşletmeler ({businesses.length})
        </h2>
        {!readonly && (
          <form
            onSubmit={handleAddBusiness}
            className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end"
          >
            <input
              type="text"
              required
              placeholder="İşletme Adı"
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <input
              type="text"
              placeholder="Sektör / Alan"
              value={bizSector}
              onChange={(e) => setBizSector(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <input
              type="text"
              placeholder="Usta Öğretici / Tel"
              value={bizTrainer}
              onChange={(e) => setBizTrainer(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              İşletme Ekle
            </button>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {businesses.map((b) => (
            <div
              key={b.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <span className="font-semibold">{b.name}</span>
              {b.sector && (
                <span className="text-[var(--text-secondary)]">
                  ({b.sector})
                </span>
              )}
              {!readonly && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteIbeBusiness(b.id);
                    await loadData();
                  }}
                  className="text-[var(--status-err)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Öğrenci-İşletme-Koordinatör Eşleştirmeleri */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">
          Öğrenci – İşletme – Koordinatör Öğretmen Eşleştirmeleri
        </h2>
        {!readonly && (
          <form
            onSubmit={handleAddPlacement}
            className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-7 gap-2 items-end"
          >
            <select
              required
              value={plBizId}
              onChange={(e) => setPlBizId(Number(e.target.value))}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <option value="">İşletme...</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Öğrenci Ad Soyad"
              value={plStudent}
              onChange={(e) => setPlStudent(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            />
            <input
              type="text"
              placeholder="Okul No"
              value={plStudentNo}
              onChange={(e) => setPlStudentNo(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
            />
            <select
              value={plClassId}
              onChange={(e) =>
                setPlClassId(e.target.value ? Number(e.target.value) : "")
              }
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <option value="">Sınıf...</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              required
              value={plCoordId}
              onChange={(e) => setPlCoordId(Number(e.target.value))}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <option value="">Koordinatör...</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
            <select
              value={plDay}
              onChange={(e) => setPlDay(Number(e.target.value))}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              {WEEKDAYS_TR.map((d) => (
                <option key={d.index} value={d.index}>
                  {d.label}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={20}
                value={plHours}
                onChange={(e) => setPlHours(Number(e.target.value))}
                className="w-14 px-2 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs tabular-nums"
              />
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ekle
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Öğrenci</th>
              <th className="py-2 pr-3">Sınıf</th>
              <th className="py-2 pr-3">İşletme</th>
              <th className="py-2 pr-3">Koordinatör</th>
              <th className="py-2 pr-3">Denetim Günü / Saat</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {placements.map((p) => (
              <tr
                key={p.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">
                  {p.student_no ? `${p.student_no} — ` : ""}
                  {p.student_name}
                </td>
                <td className="py-2 pr-3 text-xs">{p.class_name}</td>
                <td className="py-2 pr-3 text-xs">{p.business_name}</td>
                <td className="py-2 pr-3 text-xs">{p.coordinator_name}</td>
                <td className="py-2 pr-3 text-xs tabular-nums">
                  {WEEKDAYS_TR[p.supervision_day]?.label} ({p.weekly_hours}s)
                </td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteIbePlacement(p.id);
                        await loadData();
                      }}
                      className="p-1 text-[var(--status-err)] cursor-pointer"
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
