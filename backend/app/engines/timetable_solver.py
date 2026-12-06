from collections import defaultdict
from dataclasses import dataclass, field
import time
from typing import Literal
from ortools.sat.python import cp_model


DAYS = (0, 1, 2, 3, 4)
DAY_NAMES = {
    0: "Pazartesi",
    1: "Salı",
    2: "Çarşamba",
    3: "Perşembe",
    4: "Cuma",
}


@dataclass(frozen=True)
class GroupMemberSpec:
    teacher_id: int
    teacher_name: str
    room_id: int | None
    room_name: str | None
    group_label: str


@dataclass(frozen=True)
class AssignmentSpec:
    id: int
    class_id: int
    subject_id: int
    subject_name: str
    short_code: str
    weekly_hours: int
    block_pattern: str
    members: list[GroupMemberSpec]


@dataclass(frozen=True)
class ClassSpec:
    id: int
    name: str
    shift: str
    daily_hours_matrix: dict[int, int]
    ibe_days: list[int]
    building: str = "Ana Bina"


@dataclass(frozen=True)
class TeacherSpec:
    id: int
    full_name: str
    is_active: bool
    closed_slots: dict[int, set[int]]


@dataclass(frozen=True)
class RoomSpec:
    id: int
    name: str
    closed_slots: dict[int, set[int]]
    building: str = "Ana Bina"


def _assignment_building(
    a: AssignmentSpec,
    classes: dict[int, ClassSpec],
    rooms: dict[int, RoomSpec],
) -> str:
    for m in a.members:
        if m.room_id is not None and m.room_id in rooms:
            return rooms[m.room_id].building or "Ana Bina"
    cls = classes.get(a.class_id)
    return (cls.building if cls else "Ana Bina") or "Ana Bina"


@dataclass(frozen=True)
class PlacedSlot:
    assignment_id: int
    day: int
    period: int
    is_locked: bool = False


@dataclass
class SolverInput:
    max_daily_periods: int
    shift_mode: str
    night_shift_start_period: int
    classes: dict[int, ClassSpec]
    teachers: dict[int, TeacherSpec]
    rooms: dict[int, RoomSpec]
    assignments: list[AssignmentSpec]
    locked_slots: list[PlacedSlot] = field(default_factory=list)
    previous_slots: list[PlacedSlot] = field(default_factory=list)


@dataclass(frozen=True)
class PreflightIssue:
    level: Literal["error", "warning"]
    code: str
    message: str
    entity_type: str
    entity_id: int | None = None


@dataclass(frozen=True)
class PreflightResult:
    ok: bool
    issues: list[PreflightIssue]


@dataclass(frozen=True)
class SolveResult:
    status: Literal["optimal", "feasible", "infeasible", "error"]
    message: str
    slots: list[PlacedSlot]
    solve_time_ms: int
    stats: dict[str, int] = field(default_factory=dict)


def parse_block_pattern(weekly_hours: int, pattern: str) -> list[int]:
    """Blok desenini (örn. '2+2+1' veya '10') saat listesine dönüştürür."""
    if pattern:
        parts = [int(p.strip()) for p in pattern.split("+") if p.strip().isdigit()]
        if parts and sum(parts) == weekly_hours and all(p > 0 for p in parts):
            return parts
    # Fallback: 2'şer saatlik bloklar + varsa 1 saat
    blocks: list[int] = []
    rem = weekly_hours
    while rem >= 2:
        blocks.append(2)
        rem -= 2
    if rem == 1:
        blocks.append(1)
    return blocks


def _allowed_period_bounds(cls: ClassSpec, max_daily_periods: int, shift_mode: str) -> tuple[int, int]:
    if shift_mode == "İkili Öğretim":
        mid = max_daily_periods // 2
        if cls.shift == "Sabahçı":
            return 1, mid
        if cls.shift == "Öğlenci":
            return mid + 1, max_daily_periods
    return 1, max_daily_periods


def _class_open_periods(
    cls: ClassSpec, day: int, max_daily_periods: int, shift_mode: str
) -> list[int]:
    if day in cls.ibe_days:
        return []
    day_limit = min(cls.daily_hours_matrix.get(day, 0), max_daily_periods)
    if day_limit <= 0:
        return []
    p_min, p_max = _allowed_period_bounds(cls, max_daily_periods, shift_mode)
    if shift_mode == "İkili Öğretim" and cls.shift == "Öğlenci":
        end_p = min(p_max, p_min + day_limit - 1)
        return list(range(p_min, end_p + 1))
    end_p = min(p_max, day_limit)
    return list(range(p_min, end_p + 1))


def run_preflight_check(data: SolverInput) -> PreflightResult:
    """Dağıtım öncesi imkânsız kısıtları ve uyarıları Türkçe olarak tespit eder."""
    issues: list[PreflightIssue] = []
    assign_by_id = {a.id: a for a in data.assignments}

    class_load: dict[int, int] = defaultdict(int)
    teacher_load: dict[int, int] = defaultdict(int)
    room_load: dict[int, int] = defaultdict(int)

    for a in data.assignments:
        cls = data.classes.get(a.class_id)
        if not cls:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="MISSING_CLASS",
                    message=f"{a.subject_name} ataması için sınıf kaydı bulunamadı.",
                    entity_type="assignment",
                    entity_id=a.id,
                )
            )
            continue

        class_load[a.class_id] += a.weekly_hours
        blocks = parse_block_pattern(a.weekly_hours, a.block_pattern)
        max_open_day = max(
            (len(_class_open_periods(cls, d, data.max_daily_periods, data.shift_mode)) for d in DAYS),
            default=0,
        )
        if blocks and max(blocks) > max_open_day:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="BLOCK_TOO_LARGE",
                    message=(
                        f"{cls.name} sınıfının '{a.subject_name}' dersindeki {max(blocks)} saatlik blok, "
                        f"sınıfın açık gün kapasitesini ({max_open_day} saat) aşıyor."
                    ),
                    entity_type="class",
                    entity_id=cls.id,
                )
            )

        for m in a.members:
            teacher_load[m.teacher_id] += a.weekly_hours
            t_spec = data.teachers.get(m.teacher_id)
            if t_spec and not t_spec.is_active:
                issues.append(
                    PreflightIssue(
                        level="warning",
                        code="INACTIVE_TEACHER",
                        message=(
                            f"{t_spec.full_name} pasif (ayrılmış) durumda olduğu halde "
                            f"{cls.name} - {a.subject_name} dersinde atanmış görünüyor."
                        ),
                        entity_type="teacher",
                        entity_id=t_spec.id,
                    )
                )
            if m.room_id is not None:
                room_load[m.room_id] += a.weekly_hours

    # 1. Sınıf haftalık kapasite kontrolü
    for cls_id, load in class_load.items():
        cls = data.classes[cls_id]
        capacity = sum(
            len(_class_open_periods(cls, d, data.max_daily_periods, data.shift_mode))
            for d in DAYS
        )
        if load > capacity:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="CLASS_OVER_CAPACITY",
                    message=(
                        f"{cls.name} sınıfına atanan toplam ders yükü ({load} saat), "
                        f"haftalık açık ders saati kapasitesini ({capacity} saat) aşıyor."
                    ),
                    entity_type="class",
                    entity_id=cls_id,
                )
            )

    # 2. Öğretmen açık slot kapasitesi
    for t_id, load in teacher_load.items():
        t_spec = data.teachers.get(t_id)
        if not t_spec:
            continue
        open_slots = sum(
            data.max_daily_periods - len([p for p in t_spec.closed_slots.get(d, set()) if 1 <= p <= data.max_daily_periods])
            for d in DAYS
        )
        if load > open_slots:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="TEACHER_OVER_CAPACITY",
                    message=(
                        f"{t_spec.full_name} öğretmeninin ders yükü ({load} saat), "
                        f"kapalı saatler düşüldükten sonraki açık saatlerini ({open_slots} saat) aşıyor."
                    ),
                    entity_type="teacher",
                    entity_id=t_id,
                )
            )

    # 3. Atölye / oda kapasitesi
    for r_id, load in room_load.items():
        r_spec = data.rooms.get(r_id)
        if not r_spec:
            continue
        open_slots = sum(
            data.max_daily_periods - len([p for p in r_spec.closed_slots.get(d, set()) if 1 <= p <= data.max_daily_periods])
            for d in DAYS
        )
        if load > open_slots:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="ROOM_OVER_CAPACITY",
                    message=(
                        f"{r_spec.name} derslik/atölyesinin yükü ({load} saat), "
                        f"haftalık açık kapasitesini ({open_slots} saat) aşıyor."
                    ),
                    entity_type="room",
                    entity_id=r_id,
                )
            )

    # 4. Kilitli slot çakışma ve uygunluk kontrolü
    locked_class_map: dict[tuple[int, int, int], int] = {}
    locked_teacher_map: dict[tuple[int, int, int], int] = {}
    locked_room_map: dict[tuple[int, int, int], int] = {}
    locked_count_by_assign: dict[int, int] = defaultdict(int)

    for ls in data.locked_slots:
        a = assign_by_id.get(ls.assignment_id)
        if not a:
            continue
        locked_count_by_assign[a.id] += 1
        cls = data.classes.get(a.class_id)
        if cls:
            open_p = _class_open_periods(cls, ls.day, data.max_daily_periods, data.shift_mode)
            if ls.period not in open_p:
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="LOCKED_SLOT_INVALID_CLASS_TIME",
                        message=(
                            f"Kilitli ders ({cls.name} - {a.subject_name}, {DAY_NAMES[ls.day]} {ls.period}. saat) "
                            f"sınıfın staj günü veya günlük ders saati sınırları dışında."
                        ),
                        entity_type="assignment",
                        entity_id=a.id,
                    )
                )

        c_key = (a.class_id, ls.day, ls.period)
        if c_key in locked_class_map:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="LOCKED_CLASS_CONFLICT",
                    message=f"Aynı sınıf için {DAY_NAMES[ls.day]} {ls.period}. saatte birden fazla kilitli ders var.",
                    entity_type="class",
                    entity_id=a.class_id,
                )
            )
        locked_class_map[c_key] = a.id

        for m in a.members:
            t_spec = data.teachers.get(m.teacher_id)
            if t_spec and ls.period in t_spec.closed_slots.get(ls.day, set()):
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="LOCKED_TEACHER_CLOSED",
                        message=(
                            f"Kilitli ders ({a.subject_name}), {t_spec.full_name} öğretmeninin "
                            f"{DAY_NAMES[ls.day]} {ls.period}. kapalı saatine denk geliyor."
                        ),
                        entity_type="teacher",
                        entity_id=m.teacher_id,
                    )
                )
            t_key = (m.teacher_id, ls.day, ls.period)
            if t_key in locked_teacher_map:
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="LOCKED_TEACHER_CONFLICT",
                        message=f"{m.teacher_name} için {DAY_NAMES[ls.day]} {ls.period}. saatte kilitli ders çakışması var.",
                        entity_type="teacher",
                        entity_id=m.teacher_id,
                    )
                )
            locked_teacher_map[t_key] = a.id

            if m.room_id is not None:
                r_key = (m.room_id, ls.day, ls.period)
                if r_key in locked_room_map:
                    issues.append(
                        PreflightIssue(
                            level="error",
                            code="LOCKED_ROOM_CONFLICT",
                            message=f"{m.room_name} için {DAY_NAMES[ls.day]} {ls.period}. saatte kilitli ders çakışması var.",
                            entity_type="room",
                            entity_id=m.room_id,
                        )
                    )
                locked_room_map[r_key] = a.id

    has_error = any(i.level == "error" for i in issues)
    return PreflightResult(ok=not has_error, issues=issues)


def solve_timetable(data: SolverInput, time_limit_seconds: float = 15.0) -> SolveResult:
    """Google OR-Tools CP-SAT kullanarak ders ve atölye programını çözer."""
    t0 = time.perf_counter()

    if not data.assignments:
        return SolveResult(
            status="optimal",
            message="Dağıtılacak ders ataması bulunamadı.",
            slots=[],
            solve_time_ms=0,
            stats={"total_slots": 0},
        )

    preflight = run_preflight_check(data)
    if not preflight.ok:
        first_err = next(i.message for i in preflight.issues if i.level == "error")
        return SolveResult(
            status="infeasible",
            message=f"Ön kontrol hatası: {first_err}",
            slots=[],
            solve_time_ms=int((time.perf_counter() - t0) * 1000),
            stats={"errors": sum(1 for i in preflight.issues if i.level == "error")},
        )

    model = cp_model.CpModel()

    # Değişkenler: block_vars[(assign_id, b_idx)][(day, start_p)] = BoolVar
    block_vars: dict[tuple[int, int], dict[tuple[int, int], cp_model.IntVar]] = {}
    # Kapsam haritaları: (day, period) -> ilgili aktif blok değişkenleri
    class_period_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    teacher_period_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    room_period_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    assign_day_vars: dict[tuple[int, int], list[cp_model.IntVar]] = defaultdict(list)
    assign_period_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    teacher_bldg_period: dict[tuple[int, str, int, int], list[cp_model.IntVar]] = defaultdict(list)
    class_bldg_period: dict[tuple[int, str, int, int], list[cp_model.IntVar]] = defaultdict(list)
    teacher_bldgs: dict[int, set[str]] = defaultdict(set)
    class_bldgs: dict[int, set[str]] = defaultdict(set)

    locked_by_assign: dict[int, set[tuple[int, int]]] = defaultdict(set)
    for ls in data.locked_slots:
        locked_by_assign[ls.assignment_id].add((ls.day, ls.period))

    prev_set: set[tuple[int, int, int]] = {
        (ps.assignment_id, ps.day, ps.period) for ps in data.previous_slots
    }

    for a in data.assignments:
        cls = data.classes[a.class_id]
        a_bldg = _assignment_building(a, data.classes, data.rooms)
        class_bldgs[a.class_id].add(a_bldg)
        for m in a.members:
            teacher_bldgs[m.teacher_id].add(a_bldg)
        blocks = parse_block_pattern(a.weekly_hours, a.block_pattern)

        for b_idx, length in enumerate(blocks):
            candidates: dict[tuple[int, int], cp_model.IntVar] = {}
            for d in DAYS:
                open_p = _class_open_periods(cls, d, data.max_daily_periods, data.shift_mode)
                if len(open_p) < length:
                    continue
                open_set = set(open_p)
                for start_p in open_p:
                    span = list(range(start_p, start_p + length))
                    if not all(p in open_set for p in span):
                        continue

                    # Tüm grup öğretmenleri ve odaları müsait olmalı
                    blocked = False
                    for m in a.members:
                        t_spec = data.teachers.get(m.teacher_id)
                        if t_spec:
                            t_closed = t_spec.closed_slots.get(d, set())
                            if any(p in t_closed for p in span):
                                blocked = True
                                break
                        if m.room_id is not None:
                            r_spec = data.rooms.get(m.room_id)
                            if r_spec:
                                r_closed = r_spec.closed_slots.get(d, set())
                                if any(p in r_closed for p in span):
                                    blocked = True
                                    break
                    if blocked:
                        continue

                    var = model.NewBoolVar(f"a{a.id}_b{b_idx}_d{d}_p{start_p}")
                    candidates[(d, start_p)] = var
                    assign_day_vars[(a.id, d)].append(var)

                    for p in span:
                        class_period_vars[(a.class_id, d, p)].append(var)
                        assign_period_vars[(a.id, d, p)].append(var)
                        class_bldg_period[(a.class_id, a_bldg, d, p)].append(var)
                        for m in a.members:
                            teacher_period_vars[(m.teacher_id, d, p)].append(var)
                            teacher_bldg_period[(m.teacher_id, a_bldg, d, p)].append(var)
                            if m.room_id is not None:
                                room_period_vars[(m.room_id, d, p)].append(var)

            if not candidates:
                return SolveResult(
                    status="infeasible",
                    message=(
                        f"{cls.name} sınıfının '{a.subject_name}' ({length} saatlik blok) dersi için "
                        f"uygun boş gün/saat bulunamadı."
                    ),
                    slots=[],
                    solve_time_ms=int((time.perf_counter() - t0) * 1000),
                )

            model.AddExactlyOne(candidates.values())
            block_vars[(a.id, b_idx)] = candidates

        # Aynı dersin blokları sınıfın açık gün sayısına sığıyorsa farklı günlere yayılsın
        open_day_count = sum(
            1
            for d in DAYS
            if len(_class_open_periods(cls, d, data.max_daily_periods, data.shift_mode)) > 0
        )
        if len(blocks) <= open_day_count:
            for d in DAYS:
                d_vars = assign_day_vars.get((a.id, d), [])
                if len(d_vars) > 1:
                    model.Add(sum(d_vars) <= 1)

    # Sert çakışma kısıtları
    for vars_list in class_period_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    for vars_list in teacher_period_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    for vars_list in room_period_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    # Kilitli slot kısıtları
    for a_id, locked_coords in locked_by_assign.items():
        for d, p in locked_coords:
            p_vars = assign_period_vars.get((a_id, d, p), [])
            if not p_vars:
                return SolveResult(
                    status="infeasible",
                    message="Kilitli ders konumu mevcut kısıtlarla uyumsuz.",
                    slots=[],
                    solve_time_ms=int((time.perf_counter() - t0) * 1000),
                )
            model.Add(sum(p_vars) == 1)

    # Amaç fonksiyonu:
    # 1) Kısmi yeniden dağıtımda önceki konumu koruma (çok yüksek ödül)
    # 2) Dersleri erken saatlere toplama (küçük ceza)
    objective_terms: list[cp_model.LinearExpr] = []
    for (a_id, b_idx), candidates in block_vars.items():
        # Blok uzunluğu
        a_obj = next(a for a in data.assignments if a.id == a_id)
        length = parse_block_pattern(a_obj.weekly_hours, a_obj.block_pattern)[b_idx]
        for (d, start_p), var in candidates.items():
            if prev_set:
                matches = sum(
                    1 for p in range(start_p, start_p + length) if (a_id, d, p) in prev_set
                )
                if matches > 0:
                    objective_terms.append(matches * 100 * var)
            # Erken saatlere hafif tercih
            objective_terms.append((-start_p) * var)

    # Çoklu bina geçiş minimizasyonu (öğretmen ve sınıflar için ardışık derslerde bina değişimini azalt)
    sw_idx = 0
    for entity_map, bldg_period_map, prefix in (
        (teacher_bldgs, teacher_bldg_period, "tsw"),
        (class_bldgs, class_bldg_period, "csw"),
    ):
        for ent_id, bldgs in entity_map.items():
            if len(bldgs) < 2:
                continue
            bldg_list = sorted(bldgs)
            for d in DAYS:
                for p in range(1, data.max_daily_periods):
                    for b1 in bldg_list:
                        v1 = bldg_period_map.get((ent_id, b1, d, p))
                        if not v1:
                            continue
                        for b2 in bldg_list:
                            if b1 == b2:
                                continue
                            v2 = bldg_period_map.get((ent_id, b2, d, p + 1))
                            if not v2:
                                continue
                            sw = model.NewBoolVar(f"{prefix}_{sw_idx}")
                            sw_idx += 1
                            model.Add(sw >= sum(v1) + sum(v2) - 1)
                            objective_terms.append(-25 * sw)

    if objective_terms:
        model.Maximize(sum(objective_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solver.parameters.num_search_workers = 4

    status = solver.Solve(model)
    elapsed_ms = int((time.perf_counter() - t0) * 1000)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return SolveResult(
            status="infeasible",
            message="Kısıtları aynı anda sağlayan bir ders programı bulunamadı. Kapalı saatleri veya blok desenlerini gözden geçirin.",
            slots=[],
            solve_time_ms=elapsed_ms,
        )

    placed: list[PlacedSlot] = []
    for a in data.assignments:
        blocks = parse_block_pattern(a.weekly_hours, a.block_pattern)
        a_locked = locked_by_assign.get(a.id, set())
        for b_idx, length in enumerate(blocks):
            for (d, start_p), var in block_vars[(a.id, b_idx)].items():
                if solver.Value(var) == 1:
                    for p in range(start_p, start_p + length):
                        placed.append(
                            PlacedSlot(
                                assignment_id=a.id,
                                day=d,
                                period=p,
                                is_locked=(d, p) in a_locked,
                            )
                        )
                    break

    placed.sort(key=lambda s: (s.day, s.period, s.assignment_id))

    # Bina geçiş sayısını hesapla
    assign_map = {a.id: a for a in data.assignments}
    t_day_slot_bldg: dict[tuple[int, int, int], str] = {}
    for s in placed:
        a_obj = assign_map.get(s.assignment_id)
        if not a_obj:
            continue
        bldg = _assignment_building(a_obj, data.classes, data.rooms)
        for m in a_obj.members:
            t_day_slot_bldg[(m.teacher_id, s.day, s.period)] = bldg
    building_switches = 0
    for t_id in teacher_bldgs:
        for d in DAYS:
            for p in range(1, data.max_daily_periods):
                b1 = t_day_slot_bldg.get((t_id, d, p))
                b2 = t_day_slot_bldg.get((t_id, d, p + 1))
                if b1 and b2 and b1 != b2:
                    building_switches += 1

    return SolveResult(
        status="optimal" if status == cp_model.OPTIMAL else "feasible",
        message=(
            f"Ders programı başarıyla oluşturuldu ({len(placed)} ders saati yerleşti)."
        ),
        slots=placed,
        solve_time_ms=elapsed_ms,
        stats={"total_slots": len(placed), "building_switches": building_switches},
    )


def check_slot_move(
    data: SolverInput,
    current_slots: list[PlacedSlot],
    moving_assignment_id: int,
    from_day: int,
    from_period: int,
    to_day: int,
    to_period: int,
) -> list[PreflightIssue]:
    """Sürükle-bırak taşıma sırasında hedef slot için canlı çakışma ve uyarıları döner."""
    issues: list[PreflightIssue] = []
    assign = next((a for a in data.assignments if a.id == moving_assignment_id), None)
    if not assign:
        return [
            PreflightIssue(
                level="error",
                code="MISSING_ASSIGNMENT",
                message="Taşınacak ders ataması bulunamadı.",
                entity_type="assignment",
                entity_id=moving_assignment_id,
            )
        ]

    cls = data.classes.get(assign.class_id)
    if cls:
        if to_day in cls.ibe_days:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="IBE_DAY",
                    message=f"{DAY_NAMES[to_day]} günü {cls.name} sınıfının İBE/Staj günüdür.",
                    entity_type="class",
                    entity_id=cls.id,
                )
            )
        open_p = _class_open_periods(cls, to_day, data.max_daily_periods, data.shift_mode)
        if to_period not in open_p:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="CLASS_LIMIT_EXCEEDED",
                    message=f"{cls.name} sınıfının {DAY_NAMES[to_day]} {to_period}. saatte dersi yoktur (günlük limit aşılıyor).",
                    entity_type="class",
                    entity_id=cls.id,
                )
            )

    assign_map = {a.id: a for a in data.assignments}
    moving_teachers = {m.teacher_id for m in assign.members}
    moving_rooms = {m.room_id for m in assign.members if m.room_id is not None}

    # Öğretmen ve oda kapalı saatleri
    for m in assign.members:
        t_spec = data.teachers.get(m.teacher_id)
        if t_spec and to_period in t_spec.closed_slots.get(to_day, set()):
            issues.append(
                PreflightIssue(
                    level="error",
                    code="TEACHER_CLOSED_SLOT",
                    message=f"{t_spec.full_name} öğretmeni {DAY_NAMES[to_day]} {to_period}. saatte kapalıdır.",
                    entity_type="teacher",
                    entity_id=m.teacher_id,
                )
            )
        if m.room_id is not None:
            r_spec = data.rooms.get(m.room_id)
            if r_spec and to_period in r_spec.closed_slots.get(to_day, set()):
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="ROOM_CLOSED_SLOT",
                        message=f"{r_spec.name} bu saatte kapalıdır.",
                        entity_type="room",
                        entity_id=m.room_id,
                    )
                )

    # Mevcut diğer slotlarla çakışma
    teacher_days: dict[int, set[int]] = defaultdict(set)
    for slot in current_slots:
        if (
            slot.assignment_id == moving_assignment_id
            and slot.day == from_day
            and slot.period == from_period
        ):
            continue
        other_a = assign_map.get(slot.assignment_id)
        if not other_a:
            continue
        for om in other_a.members:
            teacher_days[om.teacher_id].add(slot.day)

        if slot.day != to_day or slot.period != to_period:
            continue

        if other_a.class_id == assign.class_id:
            issues.append(
                PreflightIssue(
                    level="error",
                    code="CLASS_CONFLICT",
                    message=f"{cls.name if cls else 'Sınıf'} bu saatte zaten '{other_a.subject_name}' dersine sahip.",
                    entity_type="class",
                    entity_id=assign.class_id,
                )
            )

        for om in other_a.members:
            if om.teacher_id in moving_teachers:
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="TEACHER_CONFLICT",
                        message=f"{om.teacher_name} bu saatte başka bir derste görevli.",
                        entity_type="teacher",
                        entity_id=om.teacher_id,
                    )
                )
            if om.room_id is not None and om.room_id in moving_rooms:
                issues.append(
                    PreflightIssue(
                        level="error",
                        code="ROOM_CONFLICT",
                        message=f"{om.room_name} atölyesi/dersliği bu saatte dolu.",
                        entity_type="room",
                        entity_id=om.room_id,
                    )
                )

    # Uyarı: Öğretmenin boş günü bozuluyor mu?
    for m in assign.members:
        t_days = teacher_days.get(m.teacher_id, set())
        if len(t_days) > 0 and to_day not in t_days:
            issues.append(
                PreflightIssue(
                    level="warning",
                    code="TEACHER_FREE_DAY_BROKEN",
                    message=f"{m.teacher_name} öğretmeninin {DAY_NAMES[to_day]} boş günü bozuluyor.",
                    entity_type="teacher",
                    entity_id=m.teacher_id,
                )
            )

    return issues
