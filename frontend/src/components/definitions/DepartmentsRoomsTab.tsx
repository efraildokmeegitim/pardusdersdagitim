import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Department, Room } from "../../types/definitions";
import {
  createDepartment,
  createRoom,
  deleteDepartment,
  deleteRoom,
  listDepartments,
  listRooms,
} from "../../services/api";

interface DepartmentsRoomsTabProps {
  termId: number;
  readonly: boolean;
}

export function DepartmentsRoomsTab({
  termId,
  readonly,
}: DepartmentsRoomsTabProps) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");

  const [roomName, setRoomName] = useState("");
  const [roomType, setRoomType] = useState<Room["room_type"]>("Normal");
  const [roomCap, setRoomCap] = useState(30);
  const [roomDeptId, setRoomDeptId] = useState<number | "">("");

  const loadData = async () => {
    const [d, r] = await Promise.all([
      listDepartments(termId),
      listRooms(termId),
    ]);
    setDepartments(d);
    setRooms(r);
  };

  useEffect(() => {
    void loadData();
  }, [termId]);

  const handleAddDept = async (e: FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    await createDepartment({
      term_id: termId,
      name: deptName.trim(),
      code: deptCode.trim(),
      chief_teacher_id: null,
    });
    setDeptName("");
    setDeptCode("");
    await loadData();
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    await createRoom({
      term_id: termId,
      name: roomName.trim(),
      room_type: roomType,
      capacity: roomCap,
      department_id: roomDeptId ? Number(roomDeptId) : null,
      closed_slots: {},
    });
    setRoomName("");
    await loadData();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Alanlar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">
          MTAL Alanları / Dallar
        </h2>

        {!readonly && (
          <form onSubmit={handleAddDept} className="flex gap-2">
            <input
              type="text"
              required
              placeholder="Alan Adı (Örn: Bilişim Teknolojileri)"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <input
              type="text"
              placeholder="Kodu"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              className="w-24 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
              aria-label="Alan ekle"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Alan Adı</th>
              <th className="py-2 pr-3">Kod</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {departments.map((d) => (
              <tr
                key={d.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">{d.name}</td>
                <td className="py-2 pr-3 text-xs text-[var(--text-secondary)]">
                  {d.code || "—"}
                </td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDepartment(d.id);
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

      {/* Derslik ve Atölyeler */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <h2 className="text-base font-display font-semibold">
          Derslikler, Laboratuvarlar ve Atölyeler
        </h2>

        {!readonly && (
          <form
            onSubmit={handleAddRoom}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input
              type="text"
              required
              placeholder="Oda / Atölye Adı"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <select
              value={roomType}
              onChange={(e) =>
                setRoomType(e.target.value as Room["room_type"])
              }
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="Normal">Normal</option>
              <option value="Atölye">Atölye</option>
              <option value="Laboratuvar">Laboratuvar</option>
              <option value="Spor Salonu">Spor Salonu</option>
            </select>
            <input
              type="number"
              min={1}
              value={roomCap}
              onChange={(e) => setRoomCap(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm tabular-nums"
              title="Kapasite"
            />
            <select
              value={roomDeptId}
              onChange={(e) =>
                setRoomDeptId(e.target.value ? Number(e.target.value) : "")
              }
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            >
              <option value="">Ortak Alan (Bağımsız)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Ekle</span>
            </button>
          </form>
        )}

        <table className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <th className="py-2 pr-3">Ad</th>
              <th className="py-2 pr-3">Tür</th>
              <th className="py-2 pr-3">Kapasite</th>
              <th className="py-2 text-right">Sil</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr
                key={r.id}
                className="border-b border-[var(--border-subtle)] last:border-0"
              >
                <td className="py-2 pr-3 font-medium">{r.name}</td>
                <td className="py-2 pr-3 text-xs">{r.room_type}</td>
                <td className="py-2 pr-3 text-xs tabular-nums">{r.capacity}</td>
                <td className="py-2 text-right">
                  {!readonly && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteRoom(r.id);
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
