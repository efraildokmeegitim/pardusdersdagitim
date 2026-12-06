from collections import defaultdict
from dataclasses import dataclass, field
import time
from typing import Literal
from ortools.sat.python import cp_model


DAYS = (0, 1, 2, 3, 4)


@dataclass(frozen=True)
class DutyLocationSpec:
    id: int
    name: str
    shift: str
    required_teachers: int = 1
    building: str = "Ana Bina"


@dataclass(frozen=True)
class DutyTeacherSpec:
    id: int
    full_name: str
    is_active: bool
    duty_exempt: bool
    coordinator_days: set[int] = field(default_factory=set)
    teaching_days: set[int] = field(default_factory=set)
    teaching_shifts_by_day: dict[int, set[str]] = field(default_factory=dict)
    teaching_buildings_by_day: dict[int, set[str]] = field(default_factory=dict)


@dataclass(frozen=True)
class DutySlot:
    day: int
    location_id: int
    teacher_id: int
    is_locked: bool = False


@dataclass
class DutySolverInput:
    locations: list[DutyLocationSpec]
    teachers: list[DutyTeacherSpec]
    locked_slots: list[DutySlot] = field(default_factory=list)
    previous_rotation_slots: list[DutySlot] = field(default_factory=list)


@dataclass(frozen=True)
class DutySolveResult:
    status: Literal["optimal", "feasible", "infeasible"]
    message: str
    assignments: list[DutySlot]
    solve_time_ms: int


def _is_teacher_eligible(
    teacher: DutyTeacherSpec, loc: DutyLocationSpec, day: int
) -> bool:
    if not teacher.is_active or teacher.duty_exempt:
        return False
    if day in teacher.coordinator_days:
        return False
    if teacher.teaching_days and day not in teacher.teaching_days:
        return False
    if loc.shift in ("Sabahçı", "Öğlenci"):
        day_shifts = teacher.teaching_shifts_by_day.get(day)
        if day_shifts and loc.shift not in day_shifts and "Tam Gün" not in day_shifts:
            return False
    return True


def solve_duty_schedule(
    data: DutySolverInput, time_limit_seconds: float = 10.0
) -> DutySolveResult:
    """Google OR-Tools CP-SAT kullanarak adaletli ve rotasyonlu nöbet çizelgesi üretir."""
    t0 = time.perf_counter()

    if not data.locations:
        return DutySolveResult(
            status="infeasible",
            message="Nöbet yeri tanımlanmamış.",
            assignments=[],
            solve_time_ms=0,
        )

    eligible_teachers = [
        t for t in data.teachers if t.is_active and not t.duty_exempt
    ]
    if not eligible_teachers:
        return DutySolveResult(
            status="infeasible",
            message="Nöbet tutabilecek (muafiyeti olmayan ve aktif) öğretmen bulunamadı.",
            assignments=[],
            solve_time_ms=0,
        )

    model = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    by_teacher_day: dict[tuple[int, int], list[cp_model.IntVar]] = defaultdict(list)
    by_teacher: dict[int, list[cp_model.IntVar]] = defaultdict(list)
    by_day_loc: dict[tuple[int, int], list[cp_model.IntVar]] = defaultdict(list)

    locked_map: dict[tuple[int, int, int], bool] = {
        (ls.day, ls.location_id, ls.teacher_id): True for ls in data.locked_slots
    }
    prev_teacher_locs: dict[int, set[int]] = defaultdict(set)
    for ps in data.previous_rotation_slots:
        prev_teacher_locs[ps.teacher_id].add(ps.location_id)

    for d in DAYS:
        for loc in data.locations:
            for t in eligible_teachers:
                is_locked = locked_map.get((d, loc.id, t.id), False)
                if not is_locked and not _is_teacher_eligible(t, loc, d):
                    continue
                var = model.NewBoolVar(f"duty_d{d}_l{loc.id}_t{t.id}")
                x[(d, loc.id, t.id)] = var
                by_teacher_day[(t.id, d)].append(var)
                by_teacher[t.id].append(var)
                by_day_loc[(d, loc.id)].append(var)
                if is_locked:
                    model.Add(var == 1)

    # Her öğretmen aynı gün en fazla 1 nöbet tutabilir
    for vars_list in by_teacher_day.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    # Her nöbet yeri kapasitesi kadar öğretmen alır
    for (d, loc_id), vars_list in by_day_loc.items():
        req = next(l.required_teachers for l in data.locations if l.id == loc_id)
        model.Add(sum(vars_list) <= req)

    # Adaletli yük dengeleme: en fazla nöbet alan öğretmenin yükünü minimize et
    max_load = model.NewIntVar(0, len(DAYS), "max_teacher_duties")
    for t in eligible_teachers:
        t_vars = by_teacher.get(t.id, [])
        if t_vars:
            model.Add(sum(t_vars) <= max_load)

    # Amaç fonksiyonu:
    # 1) Tüm nöbet yerlerini doldurma (+1000 per slot)
    # 2) Maksimum öğretmen nöbet sayısını düşük tutma (-300 * max_load)
    # 3) Rotasyon: önceki rotasyonla aynı yeri almama (-20 penalty)
    # 4) Bina uyumu: öğretmenin o gün dersinin olduğu binada nöbet tutması (+40 bonus)
    loc_building_map = {l.id: l.building for l in data.locations}
    teacher_map = {t.id: t for t in eligible_teachers}
    obj_terms: list[cp_model.LinearExpr] = []
    for (d, loc_id, t_id), var in x.items():
        obj_terms.append(1000 * var)
        if loc_id in prev_teacher_locs.get(t_id, set()):
            obj_terms.append(-20 * var)
        t_spec = teacher_map.get(t_id)
        loc_bldg = loc_building_map.get(loc_id)
        if t_spec and loc_bldg and loc_bldg in t_spec.teaching_buildings_by_day.get(d, set()):
            obj_terms.append(40 * var)
    obj_terms.append(-300 * max_load)

    model.Maximize(sum(obj_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    status = solver.Solve(model)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return DutySolveResult(
            status="infeasible",
            message="Uygun bir nöbet çizelgesi oluşturulamadı.",
            assignments=[],
            solve_time_ms=elapsed_ms,
        )

    assignments: list[DutySlot] = []
    for (d, loc_id, t_id), var in sorted(x.items()):
        if solver.Value(var) == 1:
            assignments.append(
                DutySlot(
                    day=d,
                    location_id=loc_id,
                    teacher_id=t_id,
                    is_locked=locked_map.get((d, loc_id, t_id), False),
                )
            )

    return DutySolveResult(
        status="optimal" if status == cp_model.OPTIMAL else "feasible",
        message=f"Nöbet çizelgesi oluşturuldu ({len(assignments)} görev atandı).",
        assignments=assignments,
        solve_time_ms=elapsed_ms,
    )
