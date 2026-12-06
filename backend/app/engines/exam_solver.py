from collections import defaultdict, deque
from dataclasses import dataclass


@dataclass(frozen=True)
class ExamStudentSpec:
    id: int
    student_no: str
    full_name: str
    class_name: str
    grade_level: int


@dataclass(frozen=True)
class ExamRoomSpec:
    id: int
    room_name: str
    rows: int
    cols: int
    capacity: int


@dataclass(frozen=True)
class SeatPlacement:
    exam_room_id: int
    student_id: int
    seat_row: int
    seat_col: int
    seat_no: int


@dataclass(frozen=True)
class ButterflyResult:
    placements: list[SeatPlacement]
    unplaced_count: int
    same_grade_adjacent_count: int


@dataclass(frozen=True)
class ProctorCandidate:
    teacher_id: int
    full_name: str
    is_busy_at_period: bool
    past_proctor_count: int = 0


@dataclass(frozen=True)
class ProctorAssignment:
    exam_room_id: int
    teacher_id: int
    role: str


def generate_butterfly_seating(
    students: list[ExamStudentSpec],
    rooms: list[ExamRoomSpec],
) -> ButterflyResult:
    """Farklı sınıf seviyelerini yan yana/arka arkaya getirmemeye çalışarak Kelebek oturma planı üretir."""
    buckets: dict[int, deque[ExamStudentSpec]] = defaultdict(deque)
    for st in sorted(students, key=lambda s: (s.grade_level, s.class_name, s.student_no)):
        buckets[st.grade_level].append(st)

    placements: list[SeatPlacement] = []
    same_grade_adjacent = 0

    for room in rooms:
        grid: dict[tuple[int, int], ExamStudentSpec] = {}
        seat_no = 1
        max_seats = min(room.capacity, room.rows * room.cols)

        for r in range(room.rows):
            for c in range(room.cols):
                if seat_no > max_seats:
                    break
                available_grades = [g for g, q in buckets.items() if len(q) > 0]
                if not available_grades:
                    break

                forbidden_grades: set[int] = set()
                left = grid.get((r, c - 1))
                front = grid.get((r - 1, c))
                if left:
                    forbidden_grades.add(left.grade_level)
                if front:
                    forbidden_grades.add(front.grade_level)

                # Önce komşularla farklı sınıf seviyesinden en kalabalık grubu seç
                preferred = [g for g in available_grades if g not in forbidden_grades]
                if preferred:
                    chosen_grade = max(preferred, key=lambda g: len(buckets[g]))
                else:
                    chosen_grade = max(available_grades, key=lambda g: len(buckets[g]))
                    if left and left.grade_level == chosen_grade:
                        same_grade_adjacent += 1
                    if front and front.grade_level == chosen_grade:
                        same_grade_adjacent += 1

                student = buckets[chosen_grade].popleft()
                grid[(r, c)] = student
                placements.append(
                    SeatPlacement(
                        exam_room_id=room.id,
                        student_id=student.id,
                        seat_row=r,
                        seat_col=c,
                        seat_no=seat_no,
                    )
                )
                seat_no += 1

    remaining = sum(len(q) for q in buckets.values())
    return ButterflyResult(
        placements=placements,
        unplaced_count=remaining,
        same_grade_adjacent_count=same_grade_adjacent,
    )


def assign_exam_proctors(
    rooms: list[ExamRoomSpec],
    candidates: list[ProctorCandidate],
    proctors_per_room: int = 1,
) -> list[ProctorAssignment]:
    """Sınav saatinde boşta olan ve daha az gözetmenlik yapmış öğretmenlere öncelik verir."""
    ordered = sorted(
        candidates,
        key=lambda c: (c.is_busy_at_period, c.past_proctor_count, c.full_name),
    )
    used_teachers: set[int] = set()
    assignments: list[ProctorAssignment] = []

    for room in rooms:
        assigned_here = 0
        for cand in ordered:
            if cand.teacher_id in used_teachers:
                continue
            role = "Salon Başkanı" if assigned_here == 0 else "Gözetmen"
            assignments.append(
                ProctorAssignment(
                    exam_room_id=room.id,
                    teacher_id=cand.teacher_id,
                    role=role,
                )
            )
            used_teachers.add(cand.teacher_id)
            assigned_here += 1
            if assigned_here >= proctors_per_room:
                break

    return assignments
