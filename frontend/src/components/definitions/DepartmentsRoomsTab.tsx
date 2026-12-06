import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  Building2,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Layers,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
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

type RoomTypeFilter = "all" | Room["room_type"];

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

  const [showRoomForm, setShowRoomForm] = useState(false);
  const [roomName, setRoomName] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("Ana Bina");
  const [roomType, setRoomType] = useState<Room["room_type"]>("Normal");
  const [roomCap, setRoomCap] = useState(30);
  const [roomDeptId, setRoomDeptId] = useState<number | "">("");

  // Oda arama & filtreleri
  const [roomSearch, setRoomSearch] = useState("");
  const [roomBuildingFilter, setRoomBuildingFilter] = useState<string>("all");
  const [roomTypeFilter, setRoomTypeFilter] = useState<RoomTypeFilter>("all");

  const loadData = useCallback(async () => {
    const [d, r, b] = await Promise.all([
      listDepartments(termId),
      listRooms(termId),
      listBuildings(termId),
    ]);
    setDepartments(d);
    setRooms(r);
    setBuildings(b);
    if (r.length === 0) setShowRoomForm(true);
    if (b.length > 0 && !b.some((item) => item.name === roomBuilding)) {
      setRoomBuilding(b[0].name);
    }
  }, [termId, roomBuilding]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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

  const buildingOptions =
    buildings.length > 0
      ? buildings.map((b) => b.name)
      : ["Ana Bina", "A Blok Atölye", "B Blok Atölye"];

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLocaleLowerCase("tr");
    return rooms.filter((r) => {
      if (roomTypeFilter !== "all" && r.room_type !== roomTypeFilter)
        return false;
      if (
        roomBuildingFilter !== "all" &&
        (r.building || "Ana Bina") !== roomBuildingFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLocaleLowerCase("tr").includes(q) ||
        (r.building || "").toLocaleLowerCase("tr").includes(q)
      );
    });
  }, [rooms, roomSearch, roomBuildingFilter, roomTypeFilter]);

  const roomTypeBadgeClass = (rt: Room["room_type"]) => {
    if (rt === "Atölye")
      return "bg-[var(--accent-soft)] text-[var(--accent)]";
    if (rt === "Laboratuvar")
      return "bg-[var(--status-ok-bg)] text-[var(--status-ok)]";
    if (rt === "Spor Salonu")
      return "bg-[var(--status-warn-bg)] text-[var(--status-warn)]";
    return "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]";
  };

  return (
    <div className="space-y-6">
      {/* Binalar / Bloklar */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-semibold">
                  Okul Binaları / Bloklar (Çoklu Bina Desteği)
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                  {buildings.length}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Derslik, atölye ve nöbet yerlerini binalara bağlayarak ardışık
                bina geçişlerini ve nöbet yerleşimini optimize edebilirsiniz.
              </p>
            </div>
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium cursor-pointer transition-colors"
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
                  <span className="text-[var(--text-secondary)] font-mono">
                    ({b.code})
                  </span>
                )}
                {!readonly && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteBuilding(b.id);
                      await loadData();
                    }}
                    aria-label={`${b.name} binasını sil`}
                    className="p-0.5 rounded text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Alanlar */}
        <section className="lg:col-span-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden flex flex-col">
          <div className="p-5 border-b border-[var(--border-subtle)] space-y-3.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-semibold">
                  MTAL Alanları / Dallar
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                  {departments.length}
                </span>
              </div>
            </div>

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
                  className="px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm cursor-pointer transition-colors"
                  aria-label="Alan ekle"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>

          <div className="overflow-x-auto max-h-[45vh] overflow-y-auto flex-1">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                <tr className="text-xs text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Alan Adı</th>
                  <th className="py-2.5 px-3 font-semibold">Kod</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                    Sil
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {departments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-8 text-center text-xs text-[var(--text-secondary)]"
                    >
                      Henüz alan eklenmemiş.
                    </td>
                  </tr>
                ) : (
                  departments.map((d) => (
                    <tr
                      key={d.id}
                      className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-medium">{d.name}</td>
                      <td className="py-2.5 px-3 text-xs font-mono text-[var(--text-secondary)]">
                        {d.code || "—"}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        {!readonly && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteDepartment(d.id);
                              await loadData();
                            }}
                            aria-label={`${d.name} alanını sil`}
                            className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Derslik ve Atölyeler */}
        <section className="lg:col-span-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)] overflow-hidden flex flex-col">
          <div className="p-5 border-b border-[var(--border-subtle)] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <DoorOpen className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-display font-semibold">
                    Derslikler, Laboratuvarlar ve Atölyeler
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] tabular-nums">
                    {rooms.length}
                  </span>
                </div>
              </div>

              {!readonly && (
                <button
                  type="button"
                  onClick={() => setShowRoomForm((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    showRoomForm
                      ? "bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                      : "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-[var(--shadow-xs)]"
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Oda / Atölye</span>
                  {showRoomForm ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {!readonly && showRoomForm && (
              <form
                onSubmit={handleAddRoom}
                className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] grid grid-cols-1 sm:grid-cols-4 gap-2 poys-fade-in"
              >
                <input
                  type="text"
                  required
                  placeholder="Oda / Atölye Adı"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
                />
                <select
                  value={roomType}
                  onChange={(e) =>
                    setRoomType(e.target.value as Room["room_type"])
                  }
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm tabular-nums"
                  title="Kapasite"
                />
                <select
                  value={roomBuilding}
                  onChange={(e) => setRoomBuilding(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm"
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
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ekle</span>
                </button>
              </form>
            )}

            {/* Oda Arama ve Filtreler */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                    placeholder="Oda veya atölye ara..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                  />
                </div>
                <select
                  value={roomBuildingFilter}
                  onChange={(e) => setRoomBuildingFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-xs"
                >
                  <option value="all">Tüm Binalar</option>
                  {buildingOptions.map((bName) => (
                    <option key={bName} value={bName}>
                      {bName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { key: "all", label: "Tümü" },
                    { key: "Normal", label: "Normal" },
                    { key: "Atölye", label: "Atölye" },
                    { key: "Laboratuvar", label: "Lab" },
                    { key: "Spor Salonu", label: "Spor" },
                  ] as { key: RoomTypeFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setRoomTypeFilter(f.key)}
                    className={`px-2 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                      roomTypeFilter === f.key
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[45vh] overflow-y-auto flex-1">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)]">
                <tr className="text-xs text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-3 font-semibold">Ad</th>
                  <th className="py-2.5 px-3 font-semibold">Bina / Blok</th>
                  <th className="py-2.5 px-3 font-semibold">Tür</th>
                  <th className="py-2.5 px-3 font-semibold">Kapasite</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">
                    Sil
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-[var(--text-secondary)]"
                    >
                      Gösterilecek derslik veya atölye bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-medium">{r.name}</td>
                      <td className="py-2.5 px-3 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-app)] border border-[var(--border-subtle)]">
                          {r.building || "Ana Bina"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${roomTypeBadgeClass(
                            r.room_type
                          )}`}
                        >
                          {r.room_type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs tabular-nums">
                        {r.capacity}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        {!readonly && (
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteRoom(r.id);
                              await loadData();
                            }}
                            aria-label={`${r.name} odasını sil`}
                            className="p-1.5 rounded-lg text-[var(--status-err)] hover:bg-[var(--status-err-bg)] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
