"""Saf iş mantığı: Okul Zil & Anons Sistemi motoru.

HTTP/FastAPI bağımlılığı içermez; doğrudan birim testlerle doğrulanabilir.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path
import shutil
import subprocess
from typing import Any


BUILTIN_SOUNDS: list[dict[str, str]] = [
    {
        "key": "builtin:westminster",
        "name": "Westminster Çanı",
        "category": "zil",
        "description": "4 notalı klasik Westminster öğrenci toplanma melodisi.",
    },
    {
        "key": "builtin:classic_chime",
        "name": "Klasik Okul Zili (3 Nota)",
        "category": "zil",
        "description": "Net ve yumuşak üçlü armonik öğretmen giriş zili.",
    },
    {
        "key": "builtin:soft_bell",
        "name": "Yumuşak Teneffüs Zili",
        "category": "zil",
        "description": "Çift tonlu dinlendirici ders bitiş / teneffüs zili.",
    },
    {
        "key": "builtin:melody_bright",
        "name": "Neşeli Öğle Arası Melodisi",
        "category": "zil",
        "description": "Öğle arası başlangıcı için yükselen 5 notalı melodi.",
    },
    {
        "key": "builtin:exam_tone",
        "name": "Sınav Gong Sesi",
        "category": "sinav",
        "description": "Ortak sınav / sorumluluk sınavı başlangıç ve bitiş gongu.",
    },
    {
        "key": "builtin:anthem_fanfare",
        "name": "Tören / İstiklal Marşı Girişi",
        "category": "toren",
        "description": "Bayrak töreni ve İstiklal Marşı öncesi dikkat çağrı sesi.",
    },
    {
        "key": "builtin:silence_minute",
        "name": "Saygı Duruşu Sireni",
        "category": "toren",
        "description": "Anma günleri ve 10 Kasım için sürekli siren tonu.",
    },
    {
        "key": "builtin:emergency_siren",
        "name": "Acil Durum / Yangın-Deprem Sireni",
        "category": "acil",
        "description": "Tahliye tatbikatı ve acil durumlar için yüksek uyarı sireni.",
    },
]

_EVENT_PRIORITY: dict[str, int] = {
    "announcement": 0,
    "student": 1,
    "teacher": 2,
    "exit": 3,
    "lunch": 4,
}


def _hhmm_to_min(hhmm: str) -> int:
    parts = hhmm.strip().split(":")
    h = int(parts[0])
    m = int(parts[1])
    return h * 60 + m


def _min_to_hhmm(total_min: int) -> str:
    wrapped = total_min % (24 * 60)
    return f"{wrapped // 60:02d}:{wrapped % 60:02d}"


def _hhmmss_to_sec(hhmmss: str) -> int:
    parts = hhmmss.strip().split(":")
    h = int(parts[0])
    m = int(parts[1])
    s = int(parts[2]) if len(parts) > 2 else 0
    return h * 3600 + m * 60 + s


def generate_bell_slots(
    start_hhmm: str,
    period_count: int,
    lesson_min: int,
    break_min: int,
    lunch_after_period: int | None = None,
    lunch_min: int = 45,
) -> list[dict[str, Any]]:
    """Verilen parametrelerden ardışık ders ve öğle arası zil slotları üretir."""
    cur = _hhmm_to_min(start_hhmm)
    slots: list[dict[str, Any]] = []
    for period in range(1, max(1, period_count) + 1):
        start_str = _min_to_hhmm(cur)
        end_min = cur + max(1, lesson_min)
        end_str = _min_to_hhmm(end_min)
        is_lunch = lunch_after_period is not None and period == lunch_after_period
        slots.append(
            {
                "period": period,
                "label": f"{period}. Ders",
                "start": start_str,
                "end": end_str,
                "student_bell": True,
                "teacher_bell": True,
                "exit_bell": True,
                "is_lunch_after": is_lunch,
            }
        )
        gap = max(0, lunch_min) if is_lunch else max(0, break_min)
        cur = end_min + gap
    return slots


def shift_bell_slots(
    slots: list[dict[str, Any]],
    delta_minutes: int,
) -> list[dict[str, Any]]:
    """Tüm ders slotlarının başlangıç ve bitiş saatlerini verilen dakika kadar kaydırır."""
    shifted: list[dict[str, Any]] = []
    for sl in slots:
        s_min = max(0, min(23 * 60 + 59, _hhmm_to_min(str(sl.get("start", "08:30"))) + delta_minutes))
        e_min = max(0, min(23 * 60 + 59, _hhmm_to_min(str(sl.get("end", "09:10"))) + delta_minutes))
        shifted.append(
            {
                **sl,
                "start": _min_to_hhmm(s_min),
                "end": _min_to_hhmm(e_min),
            }
        )
    return shifted


def resolve_daily_profile(
    profiles: list[dict[str, Any]],
    settings_dict: dict[str, Any],
    target_date: str,
    holiday_dates: set[str],
    day_schedules: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Hedef tarih için geçerli zil profilini/günlük programı ve sessiz gün durumunu belirler."""
    weekday = date.fromisoformat(target_date).weekday()
    override_id = settings_dict.get("active_override_profile_id")
    override_date = settings_dict.get("override_date")

    override_matches = override_id is not None and (
        override_date is None or override_date == "" or override_date == target_date
    )

    if override_matches:
        for prof in profiles:
            if prof.get("id") == override_id:
                return {
                    "profile": prof,
                    "is_silent_day": False,
                    "silent_reason": None,
                    "is_override": True,
                }

    if settings_dict.get("skip_holidays", True) and target_date in holiday_dates:
        return {
            "profile": None,
            "is_silent_day": True,
            "silent_reason": "Resmi / Okul Tatili",
            "is_override": False,
        }

    if day_schedules is not None:
        day_entry = next(
            (d for d in day_schedules if int(d.get("weekday", -1)) == weekday),
            None,
        )
        if day_entry is not None:
            if not day_entry.get("is_enabled", True):
                return {
                    "profile": None,
                    "is_silent_day": True,
                    "silent_reason": (
                        "Hafta Sonu (Zil Kapalı)"
                        if weekday >= 5
                        else "Bu Gün İçin Zil Kapalı"
                    ),
                    "is_override": False,
                }
            return {
                "profile": day_entry,
                "is_silent_day": False,
                "silent_reason": None,
                "is_override": False,
            }

    if settings_dict.get("skip_weekends", True) and weekday >= 5:
        return {
            "profile": None,
            "is_silent_day": True,
            "silent_reason": "Hafta Sonu",
            "is_override": False,
        }

    for prof in profiles:
        if prof.get("is_active", True) and weekday in (prof.get("weekdays") or []):
            return {
                "profile": prof,
                "is_silent_day": False,
                "silent_reason": None,
                "is_override": False,
            }

    return {
        "profile": None,
        "is_silent_day": False,
        "silent_reason": None,
        "is_override": False,
    }


def expand_daily_events(
    profile: dict[str, Any] | None,
    settings_dict: dict[str, Any],
    announcements: list[dict[str, Any]],
    target_date: str,
) -> list[dict[str, Any]]:
    """Profil slotlarını ve aktif anonsları kronolojik zil olaylarına dönüştürür."""
    weekday = date.fromisoformat(target_date).weekday()
    events: list[dict[str, Any]] = []

    if profile:
        offset = int(profile.get("student_bell_offset_min", 0) or 0)
        for slot in profile.get("slots") or []:
            period = int(slot.get("period", 0))
            label_base = str(slot.get("label") or f"{period}. Ders")
            start_hhmm = str(slot.get("start") or "")
            end_hhmm = str(slot.get("end") or "")

            if slot.get("student_bell", True) and offset > 0 and start_hhmm:
                student_time = _min_to_hhmm(max(0, _hhmm_to_min(start_hhmm) - offset))
                events.append(
                    {
                        "time": student_time,
                        "event_type": "student",
                        "period": period,
                        "label": f"{label_base} — Öğrenci Toplanma Zili",
                        "sound_key": settings_dict.get("student_sound", "builtin:westminster"),
                        "tts_text": "",
                    }
                )

            if slot.get("teacher_bell", True) and start_hhmm:
                events.append(
                    {
                        "time": start_hhmm,
                        "event_type": "teacher",
                        "period": period,
                        "label": f"{label_base} — Öğretmen / Ders Başlangıç Zili",
                        "sound_key": settings_dict.get("teacher_sound", "builtin:classic_chime"),
                        "tts_text": "",
                    }
                )

            if slot.get("exit_bell", True) and end_hhmm:
                is_lunch = bool(slot.get("is_lunch_after", False))
                events.append(
                    {
                        "time": end_hhmm,
                        "event_type": "lunch" if is_lunch else "exit",
                        "period": period,
                        "label": (
                            f"{label_base} — Öğle Arası Çıkış Zili"
                            if is_lunch
                            else f"{label_base} — Teneffüs / Çıkış Zili"
                        ),
                        "sound_key": settings_dict.get(
                            "lunch_sound" if is_lunch else "exit_sound",
                            "builtin:melody_bright" if is_lunch else "builtin:soft_bell",
                        ),
                        "tts_text": "",
                    }
                )

    for ann in announcements:
        if not ann.get("is_active", True):
            continue
        spec_date = ann.get("specific_date")
        ann_weekdays = ann.get("weekdays") or []
        if spec_date:
            if spec_date != target_date:
                continue
        elif weekday not in ann_weekdays:
            continue

        events.append(
            {
                "time": str(ann.get("time_hhmm") or "08:00"),
                "event_type": "announcement",
                "period": None,
                "label": str(ann.get("title") or "Zamanlanmış Anons"),
                "sound_key": ann.get("sound_key") or "builtin:anthem_fanfare",
                "tts_text": str(ann.get("tts_text") or ""),
            }
        )

    events.sort(key=lambda e: (_hhmm_to_min(e["time"]), _EVENT_PRIORITY.get(e["event_type"], 99)))
    return events


def compute_live_status(
    events: list[dict[str, Any]],
    slots: list[dict[str, Any]],
    now_hhmmss: str,
    is_silent_day: bool,
    silent_reason: str | None,
    is_muted: bool,
) -> dict[str, Any]:
    """Günün olayları ve ders slotlarına göre canlı okul zil durumunu hesaplar."""
    now_sec = _hhmmss_to_sec(now_hhmmss)

    if is_silent_day:
        return {
            "phase": "holiday",
            "current_label": silent_reason or "Tatil / Zil Kapalı",
            "current_period": None,
            "progress_pct": 0,
            "next_event": None,
            "prev_event": None,
        }

    if is_muted:
        return {
            "phase": "muted",
            "current_label": "Zil Sistemi Geçici Olarak Susturuldu",
            "current_period": None,
            "progress_pct": 0,
            "next_event": None,
            "prev_event": None,
        }

    prev_ev: dict[str, Any] | None = None
    next_ev: dict[str, Any] | None = None
    for ev in events:
        ev_sec = _hhmmss_to_sec(f"{ev['time']}:00")
        if ev_sec <= now_sec:
            prev_ev = ev
        elif next_ev is None:
            next_ev = {
                **ev,
                "seconds_remaining": max(0, ev_sec - now_sec),
            }

    phase = "before_school"
    current_label = "Okul Başlangıcı Bekleniyor"
    current_period: int | None = None
    progress_pct = 0

    if slots:
        ordered = sorted(slots, key=lambda s: int(s.get("period", 0)))
        first_start = _hhmmss_to_sec(f"{ordered[0]['start']}:00")
        last_end = _hhmmss_to_sec(f"{ordered[-1]['end']}:00")

        if now_sec < first_start:
            phase = "before_school"
            current_label = "Ders Öncesi Hazırlık"
        elif now_sec >= last_end:
            phase = "after_school"
            current_label = "Günlük Ders Programı Tamamlandı"
            progress_pct = 100
        else:
            matched_lesson = False
            for idx, sl in enumerate(ordered):
                s_sec = _hhmmss_to_sec(f"{sl['start']}:00")
                e_sec = _hhmmss_to_sec(f"{sl['end']}:00")
                if s_sec <= now_sec < e_sec:
                    phase = "in_lesson"
                    current_period = int(sl.get("period", idx + 1))
                    current_label = f"{sl.get('label') or f'{current_period}. Ders'} İşleniyor"
                    span = max(1, e_sec - s_sec)
                    progress_pct = min(100, max(0, int(((now_sec - s_sec) / span) * 100)))
                    matched_lesson = True
                    break

                if idx + 1 < len(ordered):
                    next_sl = ordered[idx + 1]
                    next_s_sec = _hhmmss_to_sec(f"{next_sl['start']}:00")
                    if e_sec <= now_sec < next_s_sec:
                        is_lunch = bool(sl.get("is_lunch_after", False))
                        phase = "in_lunch" if is_lunch else "in_break"
                        current_period = int(sl.get("period", idx + 1))
                        current_label = (
                            "Öğle Arası"
                            if is_lunch
                            else f"{current_period}. Teneffüs"
                        )
                        span = max(1, next_s_sec - e_sec)
                        progress_pct = min(100, max(0, int(((now_sec - e_sec) / span) * 100)))
                        break

            if not matched_lesson and phase == "before_school":
                phase = "in_break"
                current_label = "Teneffüs"

    return {
        "phase": phase,
        "current_label": current_label,
        "current_period": current_period,
        "progress_pct": progress_pct,
        "next_event": next_ev,
        "prev_event": prev_ev,
    }


def try_play_server_audio(file_path: Path, volume_pct: int) -> bool:
    """Pardus / Linux sunucusunun yerel ses çıkışı üzerinden ses çalmayı dener.

    Ses aygıtı veya oynatıcı yoksa asla hata fırlatmaz; False döner.
    """
    if not file_path.exists() or not file_path.is_file():
        return False

    vol = max(0, min(100, int(volume_pct)))
    try:
        if shutil.which("ffplay"):
            subprocess.Popen(
                [
                    "ffplay",
                    "-nodisp",
                    "-autoexit",
                    "-loglevel",
                    "quiet",
                    "-volume",
                    str(vol),
                    str(file_path),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True
        if shutil.which("paplay"):
            pa_vol = str(int((vol / 100.0) * 65536))
            subprocess.Popen(
                ["paplay", f"--volume={pa_vol}", str(file_path)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True
        if shutil.which("aplay") and file_path.suffix.lower() == ".wav":
            subprocess.Popen(
                ["aplay", "-q", str(file_path)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True
        if shutil.which("mpg123") and file_path.suffix.lower() == ".mp3":
            subprocess.Popen(
                ["mpg123", "-q", str(file_path)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return True
    except Exception:
        return False
    return False
