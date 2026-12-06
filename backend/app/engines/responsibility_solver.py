"""Saf OR-Tools CP-SAT Sorumluluk Sınavı Programlama Motoru.

Bu modül tamamen saf iş mantığı içerir; HTTP veya FastAPI bağımlılığı yoktur.
Kurallar:
- Ortak öğrencisi olan iki sorumluluk sınavı aynı tarih/saat dilimine konulamaz.
- Ortak komisyon öğretmeni olan iki sınav aynı tarih/saat dilimine konulamaz.
- Aynı tarih/saat dilimindeki toplam sınav sayısı mevcut derslik sayısını aşamaz.
- Her atanan sınava o dilimde çakışmasız bir derslik atanır.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta

from ortools.sat.python import cp_model


@dataclass
class ResponsibilityExamInput:
    exam_id: int
    course_name: str
    grade_level: int = 9
    student_names: list[str] = field(default_factory=list)
    commission_teacher_ids: list[int] = field(default_factory=list)


@dataclass
class ResponsibilitySlotInput:
    slot_index: int
    date: str  # YYYY-MM-DD
    time: str  # HH:MM


@dataclass
class ResponsibilityAssignment:
    exam_id: int
    slot_index: int
    date: str
    time: str
    room_name: str


@dataclass
class ResponsibilitySolveResult:
    status: str  # "OPTIMAL" | "FEASIBLE" | "PARTIAL" | "INFEASIBLE"
    assignments: list[ResponsibilityAssignment]
    unplaced_exam_ids: list[int]
    message: str


def generate_session_slots(
    start_date: str,
    end_date: str,
    daily_slots: list[str],
    skip_weekends: bool = True,
) -> list[ResponsibilitySlotInput]:
    """Başlangıç ve bitiş tarihleri arasında günlük sınav oturum slotları üretir."""
    start = date.fromisoformat(start_date)
    end = date.fromisoformat(end_date)
    if end < start or not daily_slots:
        return []

    slots: list[ResponsibilitySlotInput] = []
    cur = start
    idx = 0
    while cur <= end:
        if not skip_weekends or cur.weekday() < 5:
            iso = cur.isoformat()
            for t in daily_slots:
                t_clean = t.strip()
                if t_clean:
                    slots.append(ResponsibilitySlotInput(slot_index=idx, date=iso, time=t_clean))
                    idx += 1
        cur += timedelta(days=1)

    # Eğer hafta sonu atlanınca hiç slot kalmadıysa (ör. sadece Cumartesi-Pazar seçilmişse) hafta sonunu dahil et
    if not slots and skip_weekends:
        return generate_session_slots(start_date, end_date, daily_slots, skip_weekends=False)

    return slots


def solve_responsibility_schedule(
    exams: list[ResponsibilityExamInput],
    slots: list[ResponsibilitySlotInput],
    room_names: list[str] | None = None,
    time_limit_seconds: float = 10.0,
) -> ResponsibilitySolveResult:
    """Sorumluluk sınavlarını öğrenci, komisyon öğretmeni ve derslik çakışması olmadan yerleştirir."""
    if not exams:
        return ResponsibilitySolveResult(
            status="OPTIMAL",
            assignments=[],
            unplaced_exam_ids=[],
            message="Yerleştirilecek sınav bulunmuyor.",
        )

    if not slots:
        return ResponsibilitySolveResult(
            status="INFEASIBLE",
            assignments=[],
            unplaced_exam_ids=[e.exam_id for e in exams],
            message="Geçerli sınav oturum dilimi bulunamadı.",
        )

    rooms = [r.strip() for r in (room_names or []) if r and r.strip()]
    if not rooms:
        rooms = [f"Derslik {i + 1}" for i in range(max(4, min(len(exams), 8)))]

    num_exams = len(exams)
    num_slots = len(slots)
    max_per_slot = len(rooms)

    model = cp_model.CpModel()

    # x[e, s] = 1 <=> e sınavı s slotuna atanır
    x: dict[tuple[int, int], cp_model.IntVar] = {}
    for e_idx in range(num_exams):
        for s_idx in range(num_slots):
            x[(e_idx, s_idx)] = model.NewBoolVar(f"x_{e_idx}_{s_idx}")

    # 1. Her sınav en fazla 1 slota atanabilir
    placed: list[cp_model.IntVar] = []
    for e_idx in range(num_exams):
        p = model.NewBoolVar(f"placed_{e_idx}")
        model.Add(sum(x[(e_idx, s_idx)] for s_idx in range(num_slots)) == p)
        placed.append(p)

    # 2. Ortak öğrencisi olan sınavlar aynı slotta olamaz
    student_to_exams: dict[str, list[int]] = defaultdict(list)
    for e_idx, exam in enumerate(exams):
        seen_students: set[str] = set()
        for stu in exam.student_names:
            norm = " ".join(stu.strip().lower().split())
            if norm and norm not in seen_students:
                seen_students.add(norm)
                student_to_exams[norm].append(e_idx)

    for stu_exams in student_to_exams.values():
        if len(stu_exams) > 1:
            for s_idx in range(num_slots):
                model.Add(sum(x[(e_idx, s_idx)] for e_idx in stu_exams) <= 1)

    # 3. Ortak komisyon öğretmeni olan sınavlar aynı slotta olamaz
    teacher_to_exams: dict[int, list[int]] = defaultdict(list)
    for e_idx, exam in enumerate(exams):
        for tid in set(exam.commission_teacher_ids):
            teacher_to_exams[tid].append(e_idx)

    for t_exams in teacher_to_exams.values():
        if len(t_exams) > 1:
            for s_idx in range(num_slots):
                model.Add(sum(x[(e_idx, s_idx)] for e_idx in t_exams) <= 1)

    # 4. Her slotta en fazla derslik sayısı kadar sınav yapılabilir
    for s_idx in range(num_slots):
        model.Add(sum(x[(e_idx, s_idx)] for e_idx in range(num_exams)) <= max_per_slot)

    # Amaç: Mümkün olan en fazla sınavı yerleştir, erken slotları tercih et
    placed_weight = num_slots * 10 + 100
    objective_terms = [placed_weight * placed[e_idx] for e_idx in range(num_exams)]
    for e_idx in range(num_exams):
        for s_idx in range(num_slots):
            objective_terms.append(-s_idx * x[(e_idx, s_idx)])
    model.Maximize(sum(objective_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_seconds
    solve_status = solver.Solve(model)

    if solve_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return ResponsibilitySolveResult(
            status="INFEASIBLE",
            assignments=[],
            unplaced_exam_ids=[e.exam_id for e in exams],
            message="Sınavlar mevcut slot ve derslik kısıtlarıyla çözülemedi.",
        )

    assignments: list[ResponsibilityAssignment] = []
    unplaced_ids: list[int] = []
    slot_room_counter: dict[int, int] = defaultdict(int)

    for e_idx, exam in enumerate(exams):
        assigned_slot_idx: int | None = None
        for s_idx in range(num_slots):
            if solver.Value(x[(e_idx, s_idx)]) == 1:
                assigned_slot_idx = s_idx
                break

        if assigned_slot_idx is None:
            unplaced_ids.append(exam.exam_id)
            continue

        room_idx = slot_room_counter[assigned_slot_idx]
        slot_room_counter[assigned_slot_idx] += 1
        slot = slots[assigned_slot_idx]
        assignments.append(
            ResponsibilityAssignment(
                exam_id=exam.exam_id,
                slot_index=assigned_slot_idx,
                date=slot.date,
                time=slot.time,
                room_name=rooms[room_idx],
            )
        )

    if unplaced_ids:
        status_str = "PARTIAL"
        msg = f"{len(assignments)} sınav yerleştirildi, {len(unplaced_ids)} sınav çakışma/kapasite nedeniyle yerleştirilemedi."
    else:
        status_str = "OPTIMAL" if solve_status == cp_model.OPTIMAL else "FEASIBLE"
        msg = f"Tüm {len(assignments)} sorumluluk sınavı çakışmasız olarak yerleştirildi."

    return ResponsibilitySolveResult(
        status=status_str,
        assignments=assignments,
        unplaced_exam_ids=unplaced_ids,
        message=msg,
    )
