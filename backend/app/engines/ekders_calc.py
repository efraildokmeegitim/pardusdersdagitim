import calendar
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
import math
from typing import Any


@dataclass(frozen=True)
class LegislationParams:
    salary_hours_general: int = 15
    salary_hours_workshop: int = 20
    salary_hours_primary: int = 18
    max_ekders_general: int = 15
    max_ekders_workshop: int = 24
    chief_hours_department: int = 10
    chief_hours_workshop: int = 6
    max_duty_hours: int = 3
    prep_divisor: int = 10
    btr_fixed_hours: int = 18
    yl_bonus_pct: int = 7
    dr_bonus_pct: int = 20
    guidance_club_hours: int = 2
    max_exercise_hours: int = 6
    seminar_daily_hours: int = 3

    @classmethod
    def from_dict(cls, raw: dict[str, Any] | None) -> "LegislationParams":
        if not raw:
            return cls()
        return cls(
            salary_hours_general=int(raw.get("salary_hours_general", 15)),
            salary_hours_workshop=int(raw.get("salary_hours_workshop", 20)),
            salary_hours_primary=int(raw.get("salary_hours_primary", 18)),
            max_ekders_general=int(raw.get("max_ekders_general", 15)),
            max_ekders_workshop=int(raw.get("max_ekders_workshop", 24)),
            chief_hours_department=int(raw.get("chief_hours_department", 10)),
            chief_hours_workshop=int(raw.get("chief_hours_workshop", 6)),
            max_duty_hours=int(raw.get("max_duty_hours", 3)),
            prep_divisor=max(1, int(raw.get("prep_divisor", 10))),
            btr_fixed_hours=int(raw.get("btr_fixed_hours", 18)),
            yl_bonus_pct=int(raw.get("yl_bonus_pct", 7)),
            dr_bonus_pct=int(raw.get("dr_bonus_pct", 20)),
            guidance_club_hours=int(raw.get("guidance_club_hours", 2)),
            max_exercise_hours=int(raw.get("max_exercise_hours", 6)),
            seminar_daily_hours=max(0, int(raw.get("seminar_daily_hours", 3))),
        )


@dataclass(frozen=True)
class DailySlotEntry:
    period: int
    is_night_shift: bool = False


@dataclass(frozen=True)
class LeaveEntry:
    start_date: str
    end_date: str
    start_period: int | None = None
    end_period: int | None = None


@dataclass(frozen=True)
class CalendarEventEntry:
    start_date: str
    end_date: str
    ekders_effect: str  # "kesilir" | "odenecek" | "sadece_gorev"


@dataclass(frozen=True)
class CommissionEntry:
    exam_date: str
    hours: int = 5


@dataclass
class TeacherEkDersInput:
    teacher_id: int
    full_name: str
    cadre_type: str
    education_level: str
    salary_hours: int
    max_ekders: int
    chief_type: str
    coordinator_hours: int
    coordinator_days: set[int]
    has_class_guidance: bool
    has_club: bool
    dyk_hours: int
    exercise_hours: int
    start_date: str | None = None
    end_date: str | None = None
    slots_by_date: dict[str, list[DailySlotEntry]] = field(default_factory=dict)
    duty_dates: set[str] = field(default_factory=set)
    substitutions_by_date: dict[str, int] = field(default_factory=dict)
    dyk_hours_by_date: dict[str, int] = field(default_factory=dict)
    maol_hours_by_date: dict[str, int] = field(default_factory=dict)
    exercise_hours_by_date: dict[str, int] = field(default_factory=dict)
    leaves: list[LeaveEntry] = field(default_factory=list)
    commissions: list[CommissionEntry] = field(default_factory=list)


@dataclass
class TeacherMonthlyResult:
    teacher_id: int
    daily_hours: dict[str, int] = field(default_factory=dict)
    gunduz_101: int = 0
    gece_102: int = 0
    hazirlik_planlama: int = 0
    seflik: int = 0
    koordinatorluk: int = 0
    nobet: int = 0
    ikame: int = 0
    rehberlik_kulup: int = 0
    dyk: int = 0
    egzersiz: int = 0
    sinav_gorevi: int = 0
    btr_rehber_sabit: int = 0
    yl_dr_esas_saat: int = 0
    yl_dr_bonus_pct: int = 0
    sgk_days: int = 0
    total_hours: int = 0


SUMMED_FIELDS = (
    "gunduz_101",
    "gece_102",
    "hazirlik_planlama",
    "seflik",
    "koordinatorluk",
    "nobet",
    "ikame",
    "rehberlik_kulup",
    "dyk",
    "egzersiz",
    "sinav_gorevi",
    "btr_rehber_sabit",
)


def _compute_totals(res: TeacherMonthlyResult, cadre_type: str) -> None:
    res.total_hours = sum(getattr(res, f) for f in SUMMED_FIELDS)
    if cadre_type == "Ücretli" and res.total_hours > 0:
        res.sgk_days = math.ceil(res.total_hours / 7.5)
    else:
        res.sgk_days = 0


def apply_manual_overrides(
    res: TeacherMonthlyResult,
    overrides: dict[str, int],
    cadre_type: str,
) -> TeacherMonthlyResult:
    for field_name, val in overrides.items():
        if field_name in SUMMED_FIELDS or field_name == "yl_dr_esas_saat":
            setattr(res, field_name, max(0, int(val)))
    _compute_totals(res, cadre_type)
    return res


def _date_in_range(d_str: str, start: str | None, end: str | None) -> bool:
    if start and d_str < start:
        return False
    if end and d_str > end:
        return False
    return True


def calculate_teacher_monthly_ekders(
    teacher: TeacherEkDersInput,
    year: int,
    month: int,
    params: LegislationParams,
    calendar_events: list[CalendarEventEntry] | None = None,
) -> TeacherMonthlyResult:
    """MEB ve MTAL mevzuatına tam uyumlu aylık ek ders puantajı hesaplar."""
    cal_events = calendar_events or []
    _, num_days = calendar.monthrange(year, month)

    res = TeacherMonthlyResult(teacher_id=teacher.teacher_id)
    if teacher.education_level == "Yüksek Lisans":
        res.yl_dr_bonus_pct = params.yl_bonus_pct
    elif teacher.education_level == "Doktora":
        res.yl_dr_bonus_pct = params.dr_bonus_pct

    # Ayın günlerini ISO hafta numarasına göre grupla (Pzt=0 .. Paz=6)
    weeks: dict[tuple[int, int], list[date]] = defaultdict(list)
    for day_num in range(1, num_days + 1):
        d = date(year, month, day_num)
        iso = d.isocalendar()
        weeks[(iso.year, iso.week)].append(d)

    # BTR / Rehber Öğretmen günlük sabit dağıtım (18 -> 4,3,4,3,4)
    btr_daily_weights = {0: 4, 1: 3, 2: 4, 3: 3, 4: 4}
    if params.btr_fixed_hours != 18:
        base = params.btr_fixed_hours // 5
        rem = params.btr_fixed_hours % 5
        btr_daily_weights = {i: base + (1 if i < rem else 0) for i in range(5)}

    is_btr_or_counselor = teacher.cadre_type in ("BTR", "Rehber Öğretmen")

    for _week_key, week_dates in sorted(weeks.items()):
        week_day_actual = 0
        week_night_actual = 0
        week_worked_weekdays = 0
        week_has_duty = False
        week_coord_days_worked = 0
        week_ikame = 0
        week_exercise = 0

        for d in week_dates:
            wd = d.weekday()
            d_str = d.isoformat()
            if not _date_in_range(d_str, teacher.start_date, teacher.end_date):
                if wd <= 4:
                    res.daily_hours[str(d.day)] = 0
                continue

            # Resmi tatil / kar tatili kontrolü
            cal_effect: str | None = None
            for ev in cal_events:
                if ev.start_date <= d_str <= ev.end_date:
                    cal_effect = ev.ekders_effect
                    break

            # İzin kontrolü
            day_leaves = [
                lv for lv in teacher.leaves if lv.start_date <= d_str <= lv.end_date
            ]
            full_day_leave = any(
                lv.start_period is None or lv.end_period is None for lv in day_leaves
            )

            if cal_effect == "kesilir" or full_day_leave:
                if wd <= 4:
                    res.daily_hours[str(d.day)] = 0
                continue

            day_dyk = teacher.dyk_hours_by_date.get(d_str, 0)
            day_maol = teacher.maol_hours_by_date.get(d_str, 0)
            day_ex = teacher.exercise_hours_by_date.get(d_str, 0)

            # Hafta sonu (Cumartesi=5, Pazar=6): yalnızca DYK, Açık Lise / MAÖL ve Egzersiz
            if wd > 4:
                if cal_effect != "sadece_gorev":
                    res.dyk += day_dyk
                    week_night_actual += day_maol
                    week_exercise += day_ex
                    if day_dyk + day_maol + day_ex > 0:
                        res.daily_hours[str(d.day)] = day_dyk + day_maol + day_ex
                continue

            # Seminer Dönemi: hafta içi günde 3 saat (haftada 15 saat) 101 Gündüz ek ders
            # Ücretli öğretmenlere ödenmez; hazırlık/nöbet/şeflik/YL artışı eklenmez
            if cal_effect == "seminer_15":
                if teacher.cadre_type == "Ücretli":
                    res.daily_hours[str(d.day)] = 0
                else:
                    sem_h = max(0, params.seminar_daily_hours)
                    res.gunduz_101 += sem_h
                    res.daily_hours[str(d.day)] = sem_h
                continue

            week_worked_weekdays += 1

            # BTR / Rehber Öğretmen: ders programından bağımsız sabit 18 saat
            if is_btr_or_counselor:
                day_btr = btr_daily_weights.get(wd, 0)
                res.btr_rehber_sabit += day_btr
                res.dyk += day_dyk
                week_exercise += day_ex
                res.daily_hours[str(d.day)] = day_btr + day_dyk + day_ex
                continue

            # Fiilen girilen ders saatleri (saatlik sevk düşülerek)
            day_slots = teacher.slots_by_date.get(d_str, [])
            day_daytime = 0
            day_night = 0
            if cal_effect != "sadece_gorev":
                for slot in day_slots:
                    if any(
                        lv.start_period is not None
                        and lv.end_period is not None
                        and lv.start_period <= slot.period <= lv.end_period
                        for lv in day_leaves
                    ):
                        continue
                    if slot.is_night_shift:
                        day_night += 1
                    else:
                        day_daytime += 1
                day_night += day_maol
                res.dyk += day_dyk
                week_exercise += day_ex

            week_day_actual += day_daytime
            week_night_actual += day_night

            # Nöbet
            if d_str in teacher.duty_dates:
                week_has_duty = True

            # Koordinatörlük
            if wd in teacher.coordinator_days:
                week_coord_days_worked += 1

            # İkame
            day_ikame = teacher.substitutions_by_date.get(d_str, 0)
            week_ikame += day_ikame

            res.daily_hours[str(d.day)] = day_daytime + day_night + day_ikame + day_dyk + day_ex

        if is_btr_or_counselor:
            if teacher.exercise_hours_by_date:
                res.egzersiz += min(week_exercise, params.max_exercise_hours)
            continue

        # Haftalık maaş karşılığı & 101 / 102 ayrımı
        salary_req = 0 if teacher.cadre_type == "Ücretli" else teacher.salary_hours
        rem_salary = salary_req

        excess_day = max(0, week_day_actual - rem_salary)
        rem_salary = max(0, rem_salary - week_day_actual)
        excess_night = max(0, week_night_actual - rem_salary)

        cap = teacher.max_ekders
        w_101 = min(excess_day, cap)
        w_102 = min(excess_night, max(0, cap - w_101))

        res.gunduz_101 += w_101
        res.gece_102 += w_102
        res.ikame += week_ikame

        # Hazırlık ve Planlama (10'a 1): Yalnızca fiilen okutulan ders saatlerinden (şeflik/koordinatörlük hariç)
        total_actual_taught = week_day_actual + week_night_actual
        res.hazirlik_planlama += total_actual_taught // params.prep_divisor

        # Şeflik (Alan Şefi: 10s, Atölye Şefi: 6s)
        if week_worked_weekdays > 0:
            if teacher.chief_type == "Alan Şefi":
                res.seflik += round(params.chief_hours_department * (week_worked_weekdays / 5))
            elif teacher.chief_type == "Atölye Şefi":
                res.seflik += round(params.chief_hours_workshop * (week_worked_weekdays / 5))

        # Koordinatörlük
        if teacher.coordinator_hours > 0 and week_worked_weekdays > 0:
            total_coord_days = max(1, len(teacher.coordinator_days)) if teacher.coordinator_days else 5
            worked_ratio = (
                week_coord_days_worked / total_coord_days
                if teacher.coordinator_days
                else week_worked_weekdays / 5
            )
            res.koordinatorluk += round(teacher.coordinator_hours * min(1.0, worked_ratio))

        # Nöbet (max 3 saat)
        if week_has_duty:
            res.nobet += params.max_duty_hours

        # Rehberlik / Kulüp Çakışma Kuralı: ikisi birden olsa da toplam max 2 saat
        if (teacher.has_class_guidance or teacher.has_club) and week_worked_weekdays > 0:
            res.rehberlik_kulup += params.guidance_club_hours

        # DYK ve Egzersiz (oturum bazlı girilmişse haftalık max 6 saat tavanıyla)
        if teacher.exercise_hours_by_date:
            res.egzersiz += min(week_exercise, params.max_exercise_hours)
        if week_worked_weekdays == 5:
            if not teacher.dyk_hours_by_date:
                res.dyk += teacher.dyk_hours
            if not teacher.exercise_hours_by_date:
                res.egzersiz += teacher.exercise_hours

    # Sorumluluk / Beceri Sınavı komisyonları
    month_prefix = f"{year:04d}-{month:02d}-"
    for comm in teacher.commissions:
        if comm.exam_date.startswith(month_prefix) and _date_in_range(
            comm.exam_date, teacher.start_date, teacher.end_date
        ):
            res.sinav_gorevi += comm.hours

    # YL (%7) / Doktora (%20) artırımı: Yalnızca fiilen girilen ek ders saatlerine uygulanır
    if res.yl_dr_bonus_pct > 0:
        res.yl_dr_esas_saat = res.gunduz_101 + res.gece_102 + res.ikame

    _compute_totals(res, teacher.cadre_type)
    return res
