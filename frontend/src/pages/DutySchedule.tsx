import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronUp,
  Download,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import type {
  AcademicTerm,
  Building,
  ProgramVersion,
  Teacher,
} from "../types/definitions";
import type {
  DutyAssignmentDetail,
  DutyCandidate,
  DutyLocation,
} from "../types/duty";
import {
  assignDutyManual,
  clearDutySchedule,
  createDutyLocation,
  deleteDutyAssignment,
  deleteDutyLocation,
  getDutyCandidates,
  getDutySchedule,
  getReportUrl,
  listBuildings,
  listDutyLocations,
  listTeachers,
  rotateDutySchedule,
  solveDutySchedule,
  toggleDutyLock,
  updateDutyAssignment,
  updateDutyLocation,
} from "../services/api";
import { WEEKDAYS_TR } from "../utils/date";

interface DutyScheduleProps {
  selectedTerm: AcademicTerm | null;
  selectedVersion: ProgramVersion | null;
}

export function DutySchedule({
  selectedTerm,
  selectedVersion,
}: DutyScheduleProps) {
  const [locations, setLocations] = useState<DutyLocation[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [assignments, setAssignments] = useState<DutyAssignmentDetail[]>([]);
  const [rotationIndex, setRotationIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  // Filtreler & paneller
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [showLocationForm, setShowLocationForm] = useState(false);
  const [showTeacherLoad, setShowTeacherLoad] = useState(false);
  const [teacherLoadSearch, setTeacherLoadSearch] = useState("");

  // İnteraktif hücre seçici & sürükle-bırak
  const [pickerCell, setPickerCell] = useState<{
    location: DutyLocation;
    day: number;
  } | null>(null);
  const [candidates, setCandidates] = useState<DutyCandidate[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [onlyEligible, setOnlyEligible] = useState(true);
  const [draggedItem, setDraggedItem] = useState<DutyAssignmentDetail | null>(
    null
  );
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const [locName, setLocName] = useState("");
  const [locBuilding, setLocBuilding] = useState("Ana Bina");
  const [locShift, setLocShift] = useState<DutyLocation["shift"]>("Tam Gün");
  const [locReq, setLocReq] = useState(1);
  const [editingLocationId, setEditingLocationId] = useState<number | null>(null);
  const [editingAssignment, setEditingAssignment] =
    useState<DutyAssignmentDetail | null>(null);

  const loadData = useCallback(async () => {
    if (!selectedTerm || !selectedVersion) return;
    const [locs, sched, bldgs, tList] = await Promise.all([
      listDutyLocations(selectedTerm.id),
      getDutySchedule(selectedTerm.id, selectedVersion.id, rotationIndex),
      listBuildings(selectedTerm.id),
      listTeachers(selectedTerm.id),
    ]);
    setLocations(locs);
    setAssignments(sched);
    setBuildings(bldgs);
    setTeachers(tList.filter((t) => t.is_active));
    if (locs.length === 0) setShowLocationForm(true);
  }, [selectedTerm, selectedVersion, rotationIndex]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddLocation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTerm || !locName.trim()) return;
    if (editingLocationId !== null) {
      await updateDutyLocation(editingLocationId, {
        name: locName.trim(),
        building: locBuilding || "Ana Bina",
        shift: locShift,
        required_teachers: locReq,
        is_active: true,
      });
      setBanner(`"${locName.trim()}" nöbet yeri güncellendi.`);
      setEditingLocationId(null);
      setShowLocationForm(false);
    } else {
      await createDutyLocation({
        term_id: selectedTerm.id,
        name: locName.trim(),
        building: locBuilding || "Ana Bina",
        shift: locShift,
        required_teachers: locReq,
        is_active: true,
      });
    }
    setLocName("");
    await loadData();
  };

  const handleStartEditLocation = (loc: DutyLocation) => {
    setEditingLocationId(loc.id);
    setLocName(loc.name);
    setLocBuilding(loc.building || "Ana Bina");
    setLocShift(loc.shift);
    setLocReq(loc.required_teachers);
    setShowLocationForm(true);
  };

  const handleCancelEditLocation = () => {
    setEditingLocationId(null);
    setLocName("");
    setLocReq(1);
    setShowLocationForm(false);
  };

  const handleSolve = async () => {
    if (!selectedTerm || !selectedVersion) return;
    setBusy(true);
    try {
      const res = await solveDutySchedule({
        term_id: selectedTerm.id,
        program_version_id: selectedVersion.id,
        rotation_index: rotationIndex,
      });
      setAssignments(res.assignments);
      setBanner(`${res.message} (${res.solve_time_ms} ms)`);
    } finally {
      setBusy(false);
    }
  };

  const handleRotateNext = async () => {
    if (!selectedTerm || !selectedVersion) return;
    const nextIdx = (rotationIndex + 1) % 4;
    setBusy(true);
    try {
      const res = await rotateDutySchedule({
        term_id: selectedTerm.id,
        program_version_id: selectedVersion.id,
        source_rotation_index: rotationIndex,
        target_rotation_index: nextIdx,
      });
      setRotationIndex(nextIdx);
      setAssignments(res.assignments);
      setBanner(
        `${nextIdx + 1}. Hafta rotasyonu üretildi: ${res.message} (${res.solve_time_ms} ms)`
      );
    } finally {
      setBusy(false);
    }
  };

  const openCellPicker = async (
    location: DutyLocation,
    day: number,
    existingAssignment: DutyAssignmentDetail | null = null
  ) => {
    if (readonly || !selectedTerm || !selectedVersion) return;
    setEditingAssignment(existingAssignment);
    setPickerCell({ location, day });
    setCandidateSearch("");
    setOnlyEligible(true);
    setCandidatesLoading(true);
    try {
      const list = await getDutyCandidates(
        selectedTerm.id,
        selectedVersion.id,
        rotationIndex,
        day,
        location.id
      );
      setCandidates(list);
    } finally {
      setCandidatesLoading(false);
    }
  };

  const handleChangePickerTarget = async (nextLocId: number, nextDay: number) => {
    if (!selectedTerm || !selectedVersion) return;
    const nextLoc = locations.find((l) => l.id === nextLocId);
    if (!nextLoc) return;
    setPickerCell({ location: nextLoc, day: nextDay });
    setCandidatesLoading(true);
    try {
      const list = await getDutyCandidates(
        selectedTerm.id,
        selectedVersion.id,
        rotationIndex,
        nextDay,
        nextLoc.id
      );
      setCandidates(list);
    } finally {
      setCandidatesLoading(false);
    }
  };

  const handleSaveEditedPositionOnly = async () => {
    if (!editingAssignment || !pickerCell) return;
    setBusy(true);
    try {
      await updateDutyAssignment(editingAssignment.id, {
        day: pickerCell.day,
        location_id: pickerCell.location.id,
        is_locked: true,
        force: true,
      });
      setBanner(
        `${editingAssignment.teacher_name} → ${WEEKDAYS_TR[pickerCell.day]?.label} / ${pickerCell.location.name} olarak güncellendi.`
      );
      setPickerCell(null);
      setEditingAssignment(null);
      await loadData();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Nöbet güncellenemedi.");
    } finally {
      setBusy(false);
    }
  };

  const handlePickCandidate = async (c: DutyCandidate) => {
    if (!selectedTerm || !selectedVersion || !pickerCell) return;
    setBusy(true);
    try {
      if (editingAssignment) {
        await updateDutyAssignment(editingAssignment.id, {
          teacher_id: c.teacher_id,
          day: pickerCell.day,
          location_id: pickerCell.location.id,
          is_locked: true,
          force: !c.eligible,
        });
        setBanner(
          `Nöbet güncellendi: ${c.full_name} — ${WEEKDAYS_TR[pickerCell.day]?.label} / ${pickerCell.location.name}.`
        );
      } else {
        await assignDutyManual({
          term_id: selectedTerm.id,
          program_version_id: selectedVersion.id,
          rotation_index: rotationIndex,
          day: pickerCell.day,
          location_id: pickerCell.location.id,
          teacher_id: c.teacher_id,
          is_locked: true,
          force: !c.eligible,
        });
        setBanner(
          `${c.full_name} — ${WEEKDAYS_TR[pickerCell.day]?.label} / ${pickerCell.location.name} nöbetine eklendi.`
        );
      }
      setPickerCell(null);
      setEditingAssignment(null);
      await loadData();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Nöbet kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAssignment = async (id: number) => {
    if (readonly) return;
    await deleteDutyAssignment(id);
    await loadData();
  };

  const handleClearUnlocked = async () => {
    if (readonly || !selectedTerm || !selectedVersion) return;
    setBusy(true);
    try {
      const res = await clearDutySchedule(
        selectedTerm.id,
        selectedVersion.id,
        rotationIndex,
        true
      );
      setBanner(`${res.deleted} kilitsiz nöbet görevi temizlendi.`);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleDropOnCell = async (targetLoc: DutyLocation, targetDay: number) => {
    setDragOverKey(null);
    if (!draggedItem || readonly || !selectedTerm || !selectedVersion) return;
    if (
      draggedItem.location_id === targetLoc.id &&
      draggedItem.day === targetDay
    ) {
      setDraggedItem(null);
      return;
    }
    const item = draggedItem;
    setDraggedItem(null);
    setBusy(true);
    try {
      await updateDutyAssignment(item.id, {
        day: targetDay,
        location_id: targetLoc.id,
        is_locked: true,
        force: true,
      });
      setBanner(
        `${item.teacher_name} → ${WEEKDAYS_TR[targetDay]?.label} / ${targetLoc.name} konumuna taşındı.`
      );
      await loadData();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Nöbet taşınamadı.");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const filteredCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLocaleLowerCase("tr");
    return candidates.filter((c) => {
      if (onlyEligible && !c.eligible) return false;
      if (!q) return true;
      return (
        c.full_name.toLocaleLowerCase("tr").includes(q) ||
        c.branch.toLocaleLowerCase("tr").includes(q)
      );
    });
  }, [candidates, candidateSearch, onlyEligible]);

  const buildingFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of locations) {
      set.add(l.building || "Ana Bina");
    }
    for (const b of buildings) {
      set.add(b.name);
    }
    return Array.from(set);
  }, [locations, buildings]);

  const visibleLocations = useMemo(() => {
    if (buildingFilter === "all") return locations;
    return locations.filter(
      (l) => (l.building || "Ana Bina") === buildingFilter
    );
  }, [locations, buildingFilter]);

  const teacherDutyStats = useMemo(() => {
    const q = teacherLoadSearch.trim().toLocaleLowerCase("tr");
    return teachers
      .filter((t) => {
        if (!q) return true;
        return (
          t.full_name.toLocaleLowerCase("tr").includes(q) ||
          t.branch.toLocaleLowerCase("tr").includes(q)
        );
      })
      .map((t) => {
        const list = assignments.filter((a) => a.teacher_id === t.id);
        return {
          teacher: t,
          count: list.length,
          duties: list,
        };
      });
  }, [teachers, assignments, teacherLoadSearch]);

  if (!selectedTerm || !selectedVersion) {
    return (
      <div className="max-w-4xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--text-secondary)]">
        Nöbet dağıtımı için önce bir eğitim-öğretim dönemi ve program sürümü
        seçiniz.
      </div>
    );
  }

  const readonly = selectedTerm.is_readonly;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Adaletli Nöbet Dağıtımı ve Rotasyon
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {selectedTerm.name} • {selectedVersion.name} — Ders günleri,
            koordinatörlük ve muafiyet kuralları otomatik uygulanır.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={rotationIndex}
            onChange={(e) => setRotationIndex(Number(e.target.value))}
            className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
          >
            {[0, 1, 2, 3].map((idx) => (
              <option key={idx} value={idx}>
                {idx + 1}. Hafta / Rotasyon
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowTeacherLoad((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              showTeacherLoad
                ? "bg-[var(--accent)] text-white"
                : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
            }`}
          >
            <Users className="w-4 h-4" />
            Öğretmen Yükü
          </button>

          {!readonly && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSolve()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Nöbet Dağıt
              </button>
              <button
                type="button"
                disabled={busy || assignments.length === 0}
                onClick={() => void handleRotateNext()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4" />
                Sonraki Rotasyonu Üret
              </button>
              <button
                type="button"
                disabled={busy || assignments.length === 0}
                onClick={() => void handleClearUnlocked()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-xs font-medium cursor-pointer disabled:opacity-50"
                title="Kilitli olmayan nöbetleri temizle"
              >
                <Trash2 className="w-3.5 h-3.5 text-[var(--status-err)]" />
                Kilitsizleri Temizle
              </button>
            </>
          )}
          <a
            href={getReportUrl(
              `/api/reports/duty/pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&rotation_index=${rotationIndex}&signature=false`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-4 h-4" />
            Nöbet PDF
          </a>
          <a
            href={getReportUrl(
              `/api/reports/duty/pdf?term_id=${selectedTerm.id}&program_version_id=${selectedVersion.id}&rotation_index=${rotationIndex}&signature=true`
            )}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
          >
            <Download className="w-4 h-4" />
            İmza Çizelgesi PDF
          </a>
        </div>
      </div>

      {banner && (
        <div className="px-4 py-2.5 rounded-xl border border-emerald-500/20 bg-[var(--status-ok-bg)] text-[var(--status-ok)] text-sm">
          {banner}
        </div>
      )}

      {/* Nöbet Yerleri Yönetimi & Bina Filtresi */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-display font-semibold">
              Nöbet Yerleri
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
              {locations.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[var(--text-secondary)] mr-0.5" />
            <button
              type="button"
              onClick={() => setBuildingFilter("all")}
              className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                buildingFilter === "all"
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Tüm Binalar
            </button>
            {buildingFilterOptions.map((bName) => (
              <button
                key={bName}
                type="button"
                onClick={() => setBuildingFilter(bName)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  buildingFilter === bName
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {bName}
              </button>
            ))}

            {!readonly && (
              <button
                type="button"
                onClick={() => setShowLocationForm((prev) => !prev)}
                className="ml-2 inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs font-medium hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Nöbet Yeri</span>
                {showLocationForm ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        </div>

        {!readonly && showLocationForm && (
          <form
            onSubmit={handleAddLocation}
            className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 sm:grid-cols-5 gap-2.5 poys-fade-in"
          >
            <input
              type="text"
              required
              placeholder="Nöbet Yeri (Örn: Zemin Kat ve Giriş)"
              value={locName}
              onChange={(e) => setLocName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
            />
            <select
              value={locBuilding}
              onChange={(e) => setLocBuilding(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
              title="Bina / Blok"
            >
              {(buildings.length > 0
                ? buildings.map((b) => b.name)
                : ["Ana Bina", "A Blok Atölye", "B Blok Atölye"]
              ).map((bName) => (
                <option key={bName} value={bName}>
                  {bName}
                </option>
              ))}
            </select>
            <select
              value={locShift}
              onChange={(e) =>
                setLocShift(e.target.value as DutyLocation["shift"])
              }
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
            >
              <option value="Tam Gün">Tam Gün</option>
              <option value="Sabahçı">Sabahçı</option>
              <option value="Öğlenci">Öğlenci</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={10}
                value={locReq}
                onChange={(e) => setLocReq(Number(e.target.value))}
                className="w-20 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                title="Gerekli Öğretmen"
              />
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium cursor-pointer"
              >
                {editingLocationId !== null ? (
                  <span>Güncelle</span>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Ekle</span>
                  </>
                )}
              </button>
              {editingLocationId !== null && (
                <button
                  type="button"
                  onClick={handleCancelEditLocation}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium cursor-pointer"
                >
                  İptal
                </button>
              )}
            </div>
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          {visibleLocations.map((loc) => (
            <div
              key={loc.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
            >
              <span className="font-medium">{loc.name}</span>
              <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[10px]">
                {loc.building || "Ana Bina"}
              </span>
              <span className="text-[var(--text-secondary)]">
                ({loc.shift} • {loc.required_teachers} kişi)
              </span>
              {!readonly && (
                <>
                  <button
                    type="button"
                    onClick={() => handleStartEditLocation(loc)}
                    className="text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                    title="Nöbet Yerini Düzenle"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDutyLocation(loc.id);
                      await loadData();
                    }}
                    className="text-[var(--status-err)] cursor-pointer"
                    title="Nöbet Yerini Sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Matris + Opsiyonel Öğretmen Nöbet Yükü Paneli */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          showTeacherLoad ? "lg:grid-cols-12" : ""
        }`}
      >
        <div
          className={`${
            showTeacherLoad ? "lg:col-span-8" : ""
          } overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]`}
        >
          <table className="w-full text-xs border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                <th className="p-3 text-left font-semibold w-48">Nöbet Yeri</th>
                {WEEKDAYS_TR.map((d) => (
                  <th key={d.index} className="p-3 text-left font-semibold">
                    {d.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleLocations.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-xs text-[var(--text-secondary)]"
                  >
                    Seçili filtreye uygun nöbet yeri bulunamadı.
                  </td>
                </tr>
              ) : (
                visibleLocations.map((loc) => (
                  <tr
                    key={loc.id}
                    className="border-b border-[var(--border-subtle)] last:border-0"
                  >
                    <td className="p-3 font-medium bg-[var(--bg-app)]/40">
                      <div>{loc.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {loc.building || "Ana Bina"} • {loc.shift}
                      </div>
                    </td>
                    {WEEKDAYS_TR.map((day) => {
                      const cellItems = assignments.filter(
                        (a) => a.location_id === loc.id && a.day === day.index
                      );
                      const cellKey = `${loc.id}-${day.index}`;
                      const isOver = dragOverKey === cellKey;
                      const needsMore = cellItems.length < loc.required_teachers;
                      return (
                        <td
                          key={day.index}
                          onDragOver={(e) => {
                            if (readonly || !draggedItem) return;
                            e.preventDefault();
                            if (dragOverKey !== cellKey) setDragOverKey(cellKey);
                          }}
                          onDragLeave={() => {
                            if (dragOverKey === cellKey) setDragOverKey(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            void handleDropOnCell(loc, day.index);
                          }}
                          className={`p-2 border-l border-[var(--border-subtle)] align-top space-y-1.5 transition-colors ${
                            isOver ? "bg-[var(--accent-soft)]/70" : ""
                          }`}
                        >
                          {cellItems.map((item) => (
                            <div
                              key={item.id}
                              draggable={!readonly}
                              onDragStart={() => setDraggedItem(item)}
                              onDragEnd={() => {
                                setDraggedItem(null);
                                setDragOverKey(null);
                              }}
                              className={`rounded-lg p-2 border flex items-center justify-between gap-1.5 ${
                                !readonly ? "cursor-grab active:cursor-grabbing" : ""
                              } ${
                                item.is_locked
                                  ? "border-amber-500/40 bg-[var(--status-warn-bg)]"
                                  : "border-[var(--border-subtle)] bg-[var(--accent-soft)]"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold truncate">
                                  {item.teacher_name}
                                </div>
                                <div className="text-[10px] text-[var(--text-secondary)] truncate">
                                  {item.teacher_branch}
                                </div>
                              </div>
                              {!readonly && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void openCellPicker(loc, day.index, item)}
                                    className="opacity-70 hover:opacity-100 hover:text-[var(--accent)] cursor-pointer p-0.5"
                                    title="Nöbeti Düzenle"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await toggleDutyLock(item.id);
                                      await loadData();
                                    }}
                                    className="opacity-75 hover:opacity-100 cursor-pointer p-0.5"
                                    title={item.is_locked ? "Kilidi Aç" : "Kilitle"}
                                  >
                                    {item.is_locked ? (
                                      <Lock className="w-3.5 h-3.5 text-[var(--status-warn)]" />
                                    ) : (
                                      <Unlock className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveAssignment(item.id)}
                                    className="opacity-65 hover:opacity-100 text-[var(--status-err)] cursor-pointer p-0.5"
                                    title="Nöbeti Kaldır"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}

                          {!readonly && (
                            <button
                              type="button"
                              onClick={() => void openCellPicker(loc, day.index)}
                              className={`w-full flex items-center justify-center gap-1 rounded-lg border border-dashed text-[11px] font-medium transition-colors cursor-pointer ${
                                needsMore
                                  ? "py-1.5 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
                                  : "py-0.5 border-transparent text-[var(--text-secondary)]/60 hover:border-[var(--border-subtle)] hover:text-[var(--accent)]"
                              }`}
                              title="Bu hücreye nöbetçi öğretmen ekle"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{needsMore ? "Nöbetçi Ekle" : "Ekle"}</span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {showTeacherLoad && (
          <aside className="lg:col-span-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden flex flex-col max-h-[65vh] poys-fade-in">
            <div className="p-3.5 border-b border-[var(--border-subtle)] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">
                  {rotationIndex + 1}. Hafta Öğretmen Nöbet Yükü
                </span>
                <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {teachers.length} aktif
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={teacherLoadSearch}
                  onChange={(e) => setTeacherLoadSearch(e.target.value)}
                  placeholder="Öğretmen veya branş ara..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {teacherDutyStats.map(({ teacher, count, duties }) => (
                <div key={teacher.id} className="p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium truncate">
                      {teacher.full_name}
                    </span>
                    {teacher.duty_exempt ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] text-[10px]">
                        Muaf
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                          count === 0
                            ? "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                            : count === 1
                              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                              : "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                        }`}
                      >
                        {count} nöbet
                      </span>
                    )}
                  </div>
                  {duties.length > 0 && (
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {duties
                        .map(
                          (d) =>
                            `${WEEKDAYS_TR[d.day]?.short ?? ""} (${d.location_name})`
                        )
                        .join(", ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Akıllı Nöbetçi Seçici / Düzenleyici Modal */}
      {pickerCell && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            setPickerCell(null);
            setEditingAssignment(null);
          }}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-display font-semibold">
                  {editingAssignment
                    ? `Nöbet Görevini Düzenle — ${editingAssignment.teacher_name}`
                    : `Nöbetçi Öğretmen Seç — ${WEEKDAYS_TR[pickerCell.day]?.label}`}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {pickerCell.location.name} ({pickerCell.location.building || "Ana Bina"}) •{" "}
                  {WEEKDAYS_TR[pickerCell.day]?.label} • {rotationIndex + 1}. Hafta
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickerCell(null);
                  setEditingAssignment(null);
                }}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingAssignment && (
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 flex flex-wrap items-center gap-2">
                <select
                  value={pickerCell.day}
                  onChange={(e) =>
                    void handleChangePickerTarget(
                      pickerCell.location.id,
                      Number(e.target.value)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
                >
                  {WEEKDAYS_TR.map((d) => (
                    <option key={d.index} value={d.index}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <select
                  value={pickerCell.location.id}
                  onChange={(e) =>
                    void handleChangePickerTarget(
                      Number(e.target.value),
                      pickerCell.day
                    )
                  }
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.building || "Ana Bina"})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveEditedPositionOnly()}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Gün / Yeri Kaydet
                </button>
              </div>
            )}

            <div className="p-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5 bg-[var(--bg-app)]/50">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  placeholder="Öğretmen veya branş ara..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyEligible}
                  onChange={(e) => setOnlyEligible(e.target.checked)}
                />
                <span>Sadece uygunlar</span>
              </label>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {candidatesLoading ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                  Uygun öğretmenler analiz ediliyor...
                </div>
              ) : filteredCandidates.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                  Kriterlere uygun öğretmen bulunamadı.
                </div>
              ) : (
                filteredCandidates.map((c) => (
                  <button
                    key={c.teacher_id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePickCandidate(c)}
                    className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-app)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold">{c.full_name}</span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          {c.branch}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        {c.same_building && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-medium">
                            Aynı Bina
                          </span>
                        )}
                        {c.teaches_today && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] text-[10px]">
                            Bugün Dersi Var
                          </span>
                        )}
                        {c.warning && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--status-warn-bg)] text-[var(--status-warn)] text-[10px]">
                            <AlertTriangle className="w-3 h-3" />
                            {c.warning}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface-muted)] text-[10px] font-semibold tabular-nums shrink-0">
                      {c.weekly_duty_count} nöbet
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
