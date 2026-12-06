import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Building, Department, Room } from "../../types/definitions";
import {
  createBuilding,
  createDepartment,
  createRoom,
  deleteBuilding,
  deleteDepartment,
  deleteRoom,
  listBuildings,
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
  const [buildings, setBuildings] = useState<Building[]>([]);

  const [bldgName, setBldgName] = useState("");
  const [bldgCode, setBldgCode] = useState("");

  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");

  const [roomName, setRoomName] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("Ana Bina");
  const [roomType, setRoomType] = useState<Room["room_type"]>("Normal");
  const [roomCap, setRoomCap] = useState(30);
  const [roomDeptId, setRoomDeptId] = useState<number | "">("");

  const loadData = async () => {
    const [d, r, b] = await Promise.all([
      listDepartments(termId),
      listRooms(termId),
      listBuildings(termId),
    ]);
    setDepartments(d);
    setRooms(r);
    setBuildings(b);
    if (b.length > 0 && !b.some((item) => item.name === roomBuilding)) {
      setRoomBuilding(b[0].name);
    }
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

  const handleAddBuilding = async (e: FormEvent) => {
    e.preventDefault();
    if (!bldgName.trim()) return;
    await createBuilding({
      term_id: termId,
      name: bldgName.trim(),
      code: bldgCode.trim(),
      description: "",
    });
    setBldgName("");
    setBldgCode("");
    await loadData();
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    await createRoom({
      term_id: termId,
      name: roomName.trim(),
      building: roomBuilding.trim() || "Ana Bina",
      room_type: roomType,
      capacity: roomCap,
      department_id: roomDeptId ? Number(roomDeptId) : null,
      closed_slots: {},
    });
    setRoomName("");
    await loadData();
  };

  const buildingOptions = buildings.length > 0
    ? buildings.map((b) => b.name)
    : ["Ana Bina", "A Blok Atölye", "B Blok Atölye"];

  return (
    <div className="space-y-6">
      {/* Binalar / Bloklar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-semibold">
              Okul Binaları / Bloklar (Çoklu Bina Desteği)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Derslik, atölye ve nöbet yerlerini binalara bağlayarak ardışık bina geçişlerini ve nöbet yerleşimini optimize edebilirsiniz.
            </p>
          </div>
        </div>
        {!readonly && (
          <form onSubmit={handleAddBuilding} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              placeholder="Bina / Blok Adı (Örn: C Blok Atölye)"
              value={bldgName}
              onChange={(e) => setBldgName(e.target.value)}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <input
              type="text"
              placeholder="Kısa Kod (Örn: C-BLOK)"
              value={bldgCode}
              onChange={(e) => setBldgCode(e.target.value)}
              className="w-36 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-white text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Bina Ekle
            </button>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {buildings.length === 0 ? (
            <span className="text-xs text-[var(--text-secondary)]">
              Henüz özel bina eklenmemiş (varsayılan: Ana Bina).
            </span>
          ) : (
            buildings.map((b) => (
              <div
                key={b.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
              >
                <span className="font-medium">{b.name}</span>
                {b.code && (
                  <span className="text-[var(--text-secondary)]">({b.code})</span>
                )}
                {!readonly && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBuilding(b.id);
                      await loadData();
                    }}
                    className="text-[var(--status-err)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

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
              value={roomBuilding}
              onChange={(e) => setRoomBuilding(e.target.value)}
              className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
              title="Bina / Blok"
            >
              {buildingOptions.map((bName) => (
                <option key={bName} value={bName}>
                  {bName}
                </option>
              ))}
            </select>
            <select
              value={roomDeptId}
              onChange={(e) =>
                setRoomDeptId(e.target.value ? Number(e.target.value) : "")
              }
              className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-sm"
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
              <th className="py-2 pr-3">Bina / Blok</th>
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
                <td className="py-2 pr-3 text-xs">
                  <span className="px-2 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                    {r.building || "Ana Bina"}
                  </span>
                </td>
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
    </div>
  );
}
