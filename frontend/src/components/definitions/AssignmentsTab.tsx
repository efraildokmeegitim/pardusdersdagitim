import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type {
  Assignment,
  AssignmentTeacher,
  ClassRoom,
  ProgramVersion,
  Room,
  Subject,
  Teacher,
} from "../../types/definitions";
import {
  createAssignment,
  deleteAssignment,
  listAssignments,
  listClasses,
  listRooms,
  listSubjects,
  listTeachers,
} from "../../services/api";

interface AssignmentsTabProps {
  termId: number;
  selectedVersion: ProgramVersion | null;
  readonly: boolean;
}

export function AssignmentsTab({
  termId,
  selectedVersion,
  readonly,
}: AssignmentsTabProps) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  const [classId, setClassId] = useState<number | "">("");
  const [subjectId, setSubjectId] = useState<number | "">("");
  const [weeklyHours, setWeeklyHours] = useState(2);
  const [blockPattern, setBlockPattern] = useState("2");
  const [groups, setGroups] = useState<AssignmentTeacher[]>([
    { teacher_id: 0, room_id: null, group_label: "Grup 1" },
  ]);

  const loadData = async () => {
    const [c, s, t, r] = await Promise.all([
      listClasses(termId),
      listSubjects(termId),
      listTeachers(termId),
      listRooms(termId),
    ]);
    setClasses(c);
    setSubjects(s);
    setTeachers(t.filter((tc) => tc.is_active));
    setRooms(r);

    if (selectedVersion) {
      const a = await listAssignments(termId, selectedVersion.id);
      setAssignments(a);
    } else {
      setAssignments([]);
    }
  };

  useEffect(() => {
    void loadData();
  }, [termId, selectedVersion?.id]);

  const handleSubjectChange = (sid: number) => {
    setSubjectId(sid);
    const subj = subjects.find((s) => s.id === sid);
    if (subj) {
      setWeeklyHours(subj.weekly_hours);
      setBlockPattern(subj.default_block_pattern);
    }
  };

  const handleAddGroup = () => {
    setGroups((prev) => [
      ...prev,
      {
        teacher_id: teachers[0]?.id ?? 0,
        room_id: null,
        group_label: `Grup ${prev.length + 1}`,
      },
    ]);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedVersion || !classId || !subjectId) return;
    const validGroups = groups.filter((g) => g.teacher_id > 0);
    if (validGroups.length === 0) return;

    await createAssignment({
      term_id: termId,
      program_version_id: selectedVersion.id,
      class_id: Number(classId),
      subject_id: Number(subjectId),
      weekly_hours: weeklyHours,
      block_pattern: blockPattern,
      group_count: validGroups.length,
      teachers: validGroups,
    });
    setGroups([{ teacher_id: 0, room_id: null, group_label: "Grup 1" }]);
    await loadData();
  };

  if (!selectedVersion) {
    return (
      <div className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm text-[var(--text-secondary)]">
        Atama yapabilmek için önce bir Program Sürümü seçiniz.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-display font-semibold">
              Ders ve MTAL Grup Atamaları — {selectedVersion.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Atölye grup bölünmeleri için aynı derse birden fazla öğretmen ve
              atölye ekleyebilirsiniz.
            </p>
          </div>
        </div>

        {!readonly && (
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select
                required
                value={classId}
                onChange={(e) => setClassId(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Sınıf Seçin...</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                required
                value={subjectId}
                onChange={(e) => handleSubjectChange(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              >
                <option value="">Ders Seçin...</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.short_code})
                  </option>
                ))}
              </select>

              <input
                type="number"
                min={1}
                max={30}
                value={weeklyHours}
                onChange={(e) => setWeeklyHours(Number(e.target.value))}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
                placeholder="Saat"
              />

              <input
                type="text"
                value={blockPattern}
                onChange={(e) => setBlockPattern(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
                placeholder="Blok (Örn: 2+2 veya 10)"
              />
            </div>

            <div className="space-y-2">
              {groups.map((grp, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={grp.group_label}
                    onChange={(e) => {
                      const next = [...groups];
                      next[idx] = { ...next[idx], group_label: e.target.value };
                      setGroups(next);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                    placeholder="Grup Etiketi"
                  />
                  <select
                    required
                    value={grp.teacher_id || ""}
                    onChange={(e) => {
                      const next = [...groups];
                      next[idx] = {
                        ...next[idx],
                        teacher_id: Number(e.target.value),
                      };
                      setGroups(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                  >
                    <option value="">Öğretmen Seçin...</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.branch})
                      </option>
                    ))}
                  </select>
                  <select
                    value={grp.room_id ?? ""}
                    onChange={(e) => {
                      const next = [...groups];
                      next[idx] = {
                        ...next[idx],
                        room_id: e.target.value ? Number(e.target.value) : null,
                      };
                      setGroups(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                  >
                    <option value="">Derslik / Atölye (Opsiyonel)</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.room_type})
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    {groups.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setGroups(groups.filter((_, i) => i !== idx))
                        }
                        className="px-2 py-1 text-xs text-[var(--status-err)] cursor-pointer"
                      >
                        Kaldır
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={handleAddGroup}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Grup / Öğretmen Ekle
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Atamayı Kaydet
              </button>
            </div>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Sınıf</th>
              <th className="py-2 pr-3">Ders</th>
              <th className="py-2 pr-3">Saat / Blok</th>
              <th className="py-2 pr-3">Öğretmen & Atölyeler</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((a) => {
              const cls = classes.find((c) => c.id === a.class_id);
              const subj = subjects.find((s) => s.id === a.subject_id);
              return (
                <tr
                  key={a.id}
                  className="border-b border-[var(--border-subtle)] last:border-0"
                >
                  <td className="py-2.5 pr-3 font-medium">
                    {cls?.name ?? a.class_id}
                  </td>
                  <td className="py-2.5 pr-3">{subj?.name ?? a.subject_id}</td>
                  <td className="py-2.5 pr-3 text-xs tabular-nums">
                    {a.weekly_hours}s ({a.block_pattern})
                  </td>
                  <td className="py-2.5 pr-3 text-xs space-y-0.5">
                    {a.teachers.map((at, idx) => {
                      const t = teachers.find((x) => x.id === at.teacher_id);
                      const r = rooms.find((x) => x.id === at.room_id);
                      return (
                        <div key={idx}>
                          <span className="font-medium">{at.group_label}:</span>{" "}
                          {t?.full_name ?? `#${at.teacher_id}`}
                          {r ? ` (${r.name})` : ""}
                        </div>
                      );
                    })}
                  </td>
                  <td className="py-2.5 text-right">
                    {!readonly && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteAssignment(a.id);
                          await loadData();
                        }}
                        className="p-1 text-[var(--status-err)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
