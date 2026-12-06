"""Türkiye Resmi ve Dini Tatil Günleri Otomatik Oluşturucu."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import AcademicTerm, CalendarEvent

FIXED_TR_HOLIDAYS: list[tuple[str, str, str]] = [
    ("Yılbaşı", "01-01", "01-01"),
    ("Ulusal Egemenlik ve Çocuk Bayramı", "04-23", "04-23"),
    ("Emek ve Dayanışma Günü", "05-01", "05-01"),
    ("Atatürk'ü Anma, Gençlik ve Spor Bayramı", "05-19", "05-19"),
    ("Demokrasi ve Millî Birlik Günü", "07-15", "07-15"),
    ("Zafer Bayramı", "08-30", "08-30"),
    ("Cumhuriyet Bayramı", "10-29", "10-29"),
]

RELIGIOUS_TR_HOLIDAYS: list[tuple[str, str, str]] = [
    ("Ramazan Bayramı", "2025-03-30", "2025-04-01"),
    ("Kurban Bayramı", "2025-06-06", "2025-06-09"),
    ("Ramazan Bayramı", "2026-03-20", "2026-03-22"),
    ("Kurban Bayramı", "2026-05-27", "2026-05-30"),
    ("Ramazan Bayramı", "2027-03-09", "2027-03-11"),
    ("Kurban Bayramı", "2027-05-16", "2027-05-19"),
    ("Ramazan Bayramı", "2028-02-26", "2028-02-28"),
    ("Kurban Bayramı", "2028-05-05", "2028-05-08"),
]


def get_tr_holidays_for_range(start_date: str, end_date: str) -> list[dict[str, str]]:
    """Verilen ISO tarih aralığıyla kesişen Türkiye resmi ve dini tatillerini döner."""
    try:
        start_year = int(start_date[:4])
        end_year = int(end_date[:4])
    except (TypeError, ValueError):
        return []

    candidates: list[dict[str, str]] = []
    for year in range(start_year, end_year + 1):
        for title, mmdd_s, mmdd_e in FIXED_TR_HOLIDAYS:
            ev_s = f"{year}-{mmdd_s}"
            ev_e = f"{year}-{mmdd_e}"
            if ev_e >= start_date and ev_s <= end_date:
                candidates.append(
                    {
                        "title": title,
                        "event_type": "Resmi Tatil",
                        "start_date": ev_s,
                        "end_date": ev_e,
                        "ekders_effect": "kesilir",
                    }
                )

    for title, ev_s, ev_e in RELIGIOUS_TR_HOLIDAYS:
        if ev_e >= start_date and ev_s <= end_date:
            candidates.append(
                {
                    "title": title,
                    "event_type": "Resmi Tatil",
                    "start_date": ev_s,
                    "end_date": ev_e,
                    "ekders_effect": "kesilir",
                }
            )

    candidates.sort(key=lambda x: (x["start_date"], x["title"]))
    return candidates


def seed_tr_holidays_for_term(db: Session, term: AcademicTerm) -> list[CalendarEvent]:
    """Dönem tarih aralığındaki eksik Türkiye resmi tatillerini idempotent olarak ekler."""
    existing_keys = {
        (ev.title, ev.start_date)
        for ev in db.execute(
            select(CalendarEvent).where(CalendarEvent.term_id == term.id)
        )
        .scalars()
        .all()
    }

    for item in get_tr_holidays_for_range(term.start_date, term.end_date):
        key = (item["title"], item["start_date"])
        if key in existing_keys:
            continue
        db.add(
            CalendarEvent(
                term_id=term.id,
                title=item["title"],
                event_type=item["event_type"],
                start_date=item["start_date"],
                end_date=item["end_date"],
                ekders_effect=item["ekders_effect"],
            )
        )
        existing_keys.add(key)

    db.flush()
    return list(
        db.execute(
            select(CalendarEvent)
            .where(CalendarEvent.term_id == term.id)
            .order_by(CalendarEvent.start_date.asc())
        )
        .scalars()
        .all()
    )
