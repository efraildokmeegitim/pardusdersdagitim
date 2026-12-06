"""Bilsa / Progmatic PDF Çıktılarından POYS Veritabanına İçe Aktarım Modülü.

Desteklenen belgeler (pdftotext -layout ile):
1. OgretmenSinifListesi.pdf  -> Öğretmenler, branş kodları, sınıf rehberlikleri
2. OgretmenElProgrami.pdf    -> Eksik öğretmen tamamlama
3. SinifElProgrami (1).pdf   -> Şubeler, alan/bina eşlemesi, dersler, atamalar, haftalık ders programı
4. OgretmenNobetListesi.pdf  -> Nöbet yerleri (bina bazlı) ve günlük nöbet atamaları
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import re
import subprocess
import sys
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal, init_db
from app.models.core import (
    AcademicTerm,
    Assignment,
    AssignmentTeacher,
    Building,
    ClassRoom,
    Department,
    DutyAssignment,
    DutyLocation,
    ProgramVersion,
    Room,
    SchoolSettings,
    Subject,
    Teacher,
    TimetableSlot,
)

TERM_NAME = "2026-2027 1. Dönem (Bilsa İçe Aktarım)"
SCHOOL_NAME = "Örnek Mesleki ve Teknik Anadolu Lisesi"

BELL_SCHEDULE_11 = [
    {"period": 1, "start": "08:30", "end": "09:10"},
    {"period": 2, "start": "09:10", "end": "09:50"},
    {"period": 3, "start": "10:05", "end": "10:45"},
    {"period": 4, "start": "10:45", "end": "11:25"},
    {"period": 5, "start": "11:35", "end": "12:15"},
    {"period": 6, "start": "12:15", "end": "12:55"},
    {"period": 7, "start": "13:40", "end": "14:20"},
    {"period": 8, "start": "14:20", "end": "15:00"},
    {"period": 9, "start": "15:10", "end": "15:50"},
    {"period": 10, "start": "15:50", "end": "16:30"},
    {"period": 11, "start": "16:40", "end": "17:20"},
]

BRANCH_MAP = {
    "ELK": ("Elektrik-Elektronik Teknolojisi", "Atölye/Lab", 20, 24),
    "İNŞ": ("İnşaat Teknolojisi", "Atölye/Lab", 20, 24),
    "MAK": ("Makine ve Tasarım Teknolojisi", "Atölye/Lab", 20, 24),
    "MUH": ("Muhasebe ve Finansman", "Atölye/Lab", 20, 24),
    "ÖZEL": ("Özel Eğitim", "Sınıf", 18, 15),
    "MAT": ("Matematik", "Genel Bilgi", 15, 15),
    "FİZ": ("Fizik", "Genel Bilgi", 15, 15),
    "KİM": ("Kimya", "Genel Bilgi", 15, 15),
    "BİY": ("Biyoloji", "Genel Bilgi", 15, 15),
    "TDE": ("Türk Dili ve Edebiyatı", "Genel Bilgi", 15, 15),
    "TAR": ("Tarih", "Genel Bilgi", 15, 15),
    "COĞ": ("Coğrafya", "Genel Bilgi", 15, 15),
    "DKAB": ("Din Kültürü ve Ahlak Bilgisi", "Genel Bilgi", 15, 15),
    "FEL": ("Felsefe", "Genel Bilgi", 15, 15),
    "YAB": ("İngilizce", "Genel Bilgi", 15, 15),
    "ARP": ("Arapça", "Genel Bilgi", 15, 15),
    "BED": ("Beden Eğitimi", "Genel Bilgi", 15, 15),
    "MÜZ": ("Müzik", "Genel Bilgi", 15, 15),
}

DEPT_DEFS = [
    ("ELEK", "Elektrik-Elektronik Teknolojisi", "Elektrik Bloğu"),
    ("İNŞ", "İnşaat Teknolojisi", "İnşaat Bloğu"),
    ("MAK", "Makine ve Tasarım Teknolojisi", "Makine Bloğu"),
    ("MUH", "Muhasebe ve Finansman", "Ana Bina"),
    ("ÖZEL", "Özel Eğitim", "Ana Bina"),
]

DAY_KEYWORDS = [
    (0, "Pazartesi"),
    (1, "Salı"),
    (2, "Çarşamba"),
    (3, "Perşembe"),
    (4, "Cuma"),
]


def _norm(text: str) -> str:
    return " ".join(text.strip().split())


def _extract_pdf_text(pdf_path: Path) -> str:
    res = subprocess.run(
        ["pdftotext", "-layout", str(pdf_path), "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    return res.stdout


def _parse_teachers(
    sinif_list_text: str, ogretmen_prog_text: str
) -> list[dict[str, object]]:
    """OgretmenSinifListesi.pdf ve OgretmenElProgrami.pdf'ten öğretmenleri çıkarır."""
    teachers: dict[str, dict[str, object]] = {}

    for line in sinif_list_text.splitlines():
        if "Adı" in line and "Soyadı" in line and "Branş Kodu" in line:
            continue

        m = re.match(r"^\s*(\d+)\s+(.+)$", line)
        if not m:
            continue

        cols = [c.strip() for c in re.split(r"\s{2,}", m.group(2).strip()) if c.strip()]
        if len(cols) < 2:
            continue

        first = _norm(cols[0])
        last = _norm(cols[1])
        branch_code = ""
        homeroom_class = ""
        if len(cols) >= 4:
            branch_code = cols[2]
            homeroom_class = cols[3]
        elif len(cols) == 3:
            if re.match(r"^(9|10|11|12)[A-Z]$", cols[2]):
                homeroom_class = cols[2]
            else:
                branch_code = cols[2]

        full_name = _norm(f"{first} {last}")
        if not full_name:
            continue

        teachers[full_name] = {
            "full_name": full_name,
            "branch_code": branch_code,
            "homeroom_class": homeroom_class,
        }

    # OgretmenElProgrami.pdf içinde olup listede olmayan öğretmenleri ekle
    for line in ogretmen_prog_text.splitlines():
        m = re.search(r"Adı Soyadı\.\s*:\s*(.+?)(?:\s{2,}|Öğrenci Kulübü|$)", line)
        if m:
            name = _norm(m.group(1))
            if name and name not in teachers:
                teachers[name] = {
                    "full_name": name,
                    "branch_code": "",
                    "homeroom_class": "",
                }

    return list(teachers.values())


def _split_day_columns(header_line: str) -> list[tuple[int, int, int]]:
    """Pazartesi..Cuma başlıklarının metin içi sütun sınırlarını (day_idx, start, end) döner."""
    centers: list[tuple[int, int]] = []
    for d_idx, d_name in DAY_KEYWORDS:
        pos = header_line.find(d_name)
        if pos >= 0:
            centers.append((d_idx, pos + len(d_name) // 2))
    centers.sort(key=lambda x: x[1])
    if len(centers) != 5:
        return []

    bounds: list[tuple[int, int, int]] = []
    for i, (d_idx, center) in enumerate(centers):
        start = 0 if i == 0 else (centers[i - 1][1] + center) // 2
        end = 999 if i == 4 else (center + centers[i + 1][1]) // 2
        bounds.append((d_idx, start, end))
    return bounds


def _grade_from_class_name(cls_name: str) -> int:
    m = re.match(r"^(\d+)", cls_name)
    if m:
        g = int(m.group(1))
        if 1 <= g <= 12:
            return g
    return 9


def _parse_class_pages(sinif_prog_text: str) -> tuple[dict[str, str], list[dict[str, object]]]:
    """SinifElProgrami (1).pdf sayfalarını ayrıştırır."""
    class_dept_map: dict[str, str] = {}
    pages_data: list[dict[str, object]] = []

    for page in sinif_prog_text.split("\x0c"):
        lines = page.splitlines()
        cls_header = ""
        homeroom_teacher = ""
        for line in lines:
            if line.lstrip().startswith("Sınıf :"):
                m = re.match(r"^\s*Sınıf\s*:\s*(.+?)(?:\s{2,}Sınıf Öğretmeni|$)", line)
                if m:
                    cls_header = _norm(m.group(1))
                tm = re.search(r"Sınıf Öğretmeni\s*:\s*(.+)$", line)
                if tm:
                    ht = _norm(tm.group(1))
                    if ht and not ht.startswith("."):
                        homeroom_teacher = ht
                break

        if not cls_header:
            continue

        # "9D - İNŞ - İNŞAAT TEK." gibi alan sayfalarından alan kodunu al, sınıfı tekrar ekleme
        if " - " in cls_header:
            parts = [p.strip() for p in cls_header.split(" - ")]
            base_cls = parts[0]
            if len(parts) >= 2 and parts[1]:
                class_dept_map[base_cls] = parts[1]
            continue

        # Gün sütun sınırlarını bul
        day_bounds: list[tuple[int, int, int]] = []
        for line in lines:
            if "Pazartesi" in line and "Cuma" in line:
                day_bounds = _split_day_columns(line)
                break

        # Alt özet tablosunu bul (Sr Ders Kodu Ders Adı ... Öğretmen)
        sr_idx = -1
        teacher_col_start = 80
        for idx, line in enumerate(lines):
            if line.lstrip().startswith("Sr") and "Ders Kodu" in line and "Öğretmen" in line:
                sr_idx = idx
                teacher_col_start = max(60, line.find("Öğretmen") - 8)
                break

        # Ders satırlarını ayrıştır (satır kaymalarını destekle)
        summary_rows: list[dict[str, object]] = []
        if sr_idx >= 0:
            for line in lines[sr_idx + 1 :]:
                if not line.strip():
                    continue
                m = re.match(r"^\s*(\d+)\s+(\S+)\s+(.+)$", line)
                if m:
                    code = m.group(2).strip()
                    rest = line[m.start(3) :]
                    # Süre sayısını bul (Öğretmen sütunundan önceki tamsayı)
                    # Genellikle satırda "  2   ÖĞRETMEN" biçimindedir
                    sm = re.search(r"\s+(\d{1,2})\s{2,}(.+)$", rest)
                    if sm:
                        subj_name = _norm(rest[: sm.start()])
                        hours = int(sm.group(1))
                        teachers_raw = _norm(sm.group(2))
                    else:
                        # Öğretmensiz veya farklı hizalı satır
                        sm2 = re.search(r"\s+(\d{1,2})\s*$", rest)
                        if sm2:
                            subj_name = _norm(rest[: sm2.start()])
                            hours = int(sm2.group(1))
                            teachers_raw = ""
                        else:
                            subj_name = _norm(rest)
                            hours = 2
                            teachers_raw = ""
                    summary_rows.append(
                        {
                            "code": code,
                            "name": subj_name,
                            "hours": hours,
                            "teachers_raw": teachers_raw,
                        }
                    )
                elif summary_rows:
                    # Önceki satırın devamı (öğretmen veya ders adı)
                    cont = _norm(line)
                    if cont:
                        summary_rows[-1]["teachers_raw"] = f"{summary_rows[-1]['teachers_raw']} {cont}".strip()

        # Öğretmen listesini ayır (gerçek öğretmen eşleştirmesi import_ornekbelgeler içinde yapılacak)
        for row in summary_rows:
            row["teachers_raw"] = _norm(str(row["teachers_raw"]))

        # Haftalık ders gridini ayrıştır: (day, period) -> matched_codes
        grid_end = sr_idx if sr_idx >= 0 else len(lines)
        period_blocks: dict[int, list[str]] = defaultdict(list)
        cur_period: int | None = None
        for line in lines[:grid_end]:
            pm = re.match(r"^\s*\((\d{1,2})\)\s*(.*)$", line)
            if pm:
                cur_period = int(pm.group(1))
                period_blocks[cur_period].append(line)
            elif cur_period is not None:
                period_blocks[cur_period].append(line)

        valid_codes = {str(r["code"]) for r in summary_rows}
        slots: list[tuple[int, int, str]] = []  # (day, period, code)
        if day_bounds:
            for period, blk_lines in period_blocks.items():
                if not (1 <= period <= 11):
                    continue
                for d_idx, c_start, c_end in day_bounds:
                    cell_tokens: list[str] = []
                    for bl in blk_lines:
                        seg = bl[c_start:c_end] if c_start < len(bl) else ""
                        cell_tokens.extend(seg.strip().split())
                    for tok in cell_tokens:
                        if tok in valid_codes:
                            slots.append((d_idx, period, tok))
                            break

        pages_data.append(
            {
                "class_name": cls_header,
                "homeroom_teacher": homeroom_teacher,
                "summary_rows": summary_rows,
                "slots": slots,
            }
        )

    return class_dept_map, pages_data


def _parse_duty_schedule(
    nobet_text: str, known_teachers: list[str]
) -> tuple[list[dict[str, object]], list[tuple[int, str, str]]]:
    """OgretmenNobetListesi.pdf dosyasından nöbet yerlerini ve atamalarını çıkarır."""
    location_defs = [
        ("KAT1", "Ana Bina", "KAT1"),
        ("KAT2", "Ana Bina", "KAT2"),
        ("KAT3", "Ana Bina", "KAT3"),
        ("ANA BİNA BAHÇE", "Ana Bina", "ANA BİNA"),
        ("BAHÇE2", "Ana Bina", "BAHÇE2"),
        ("ELEKTRİK KAT 1-2", "Elektrik Bloğu", "ELEKTRİK"),
        ("İNŞAAT ELEKTRİK BAHÇE", "İnşaat Bloğu", "İNŞAAT"),
        ("MAKİNE BAHÇE", "Makine Bloğu", "MAKİNE"),
        ("ZEMİN KAT", "Ana Bina", "ZEMİN KAT"),
    ]

    lines = nobet_text.splitlines()
    col_centers: list[tuple[str, float]] = []
    for line in lines:
        if "KAT1" in line and "KAT2" in line and "ZEMİN KAT" in line:
            for loc_name, _bldg, key in location_defs:
                pos = line.find(key)
                if pos >= 0:
                    col_centers.append((loc_name, pos + len(key) / 2.0))
            break

    # Öğretmen isimlerini uzundan kısaya sırala (alt string çakışmasını önlemek için)
    sorted_teachers = sorted(known_teachers, key=len, reverse=True)

    # Gün bloklarını yakala
    assignments: list[tuple[int, str, str]] = []  # (day, loc_name, teacher_name)
    seen: set[tuple[int, str, str]] = set()
    cur_day: int | None = None

    for line in lines:
        if "NÖBETÇİ ÖĞRETMENİN GÖREVLERİ" in line:
            break
        for d_idx, d_name in DAY_KEYWORDS:
            if re.search(rf"\b{d_name}\b", line):
                cur_day = d_idx
                break
        if cur_day is None or not col_centers:
            continue

        # Satırdaki öğretmen isimlerini bul
        occupied_spans: list[tuple[int, int]] = []
        for t_name in sorted_teachers:
            start = 0
            while True:
                idx = line.find(t_name, start)
                if idx < 0:
                    break
                end = idx + len(t_name)
                start = end
                if any(not (end <= s or idx >= e) for s, e in occupied_spans):
                    continue
                occupied_spans.append((idx, end))
                center_x = (idx + end) / 2.0
                closest_loc = min(col_centers, key=lambda c: abs(c[1] - center_x))[0]
                key = (cur_day, closest_loc, t_name)
                if key not in seen:
                    seen.add(key)
                    assignments.append(key)

    locations_out = [
        {"name": name, "building": bldg} for name, bldg, _ in location_defs
    ]
    return locations_out, assignments


def import_bilsa_pdfs(
    db: Session,
    *,
    term_name: str = TERM_NAME,
    school_name: str = SCHOOL_NAME,
    sinif_list_pdf: Path | None = None,
    ogretmen_prog_pdf: Path | None = None,
    sinif_prog_pdf: Path | None = None,
    nobet_pdf: Path | None = None,
) -> dict[str, Any]:
    """Verilen Bilsa/Progmatic PDF belgelerini (kısmi yükleme dahil) okuyup PARS veritabanına aktarır."""
    provided = [p for p in (sinif_list_pdf, ogretmen_prog_pdf, sinif_prog_pdf, nobet_pdf) if p is not None]
    if not provided:
        raise ValueError("En az bir Bilsa/Progmatic PDF belgesi seçilmelidir.")

    warnings: list[str] = []

    def _read_opt(pdf_path: Path | None, label: str) -> str:
        if pdf_path is None:
            warnings.append(f"{label} yüklenmedi; ilgili bölüm atlandı.")
            return ""
        if not pdf_path.exists():
            warnings.append(f"{label} dosyası bulunamadı; ilgili bölüm atlandı.")
            return ""
        return _extract_pdf_text(pdf_path)

    sinif_list_text = _read_opt(sinif_list_pdf, "OgretmenSinifListesi.pdf")
    ogretmen_prog_text = _read_opt(ogretmen_prog_pdf, "OgretmenElProgrami.pdf")
    sinif_prog_text = _read_opt(sinif_prog_pdf, "SinifElProgrami.pdf")
    nobet_text = _read_opt(nobet_pdf, "OgretmenNobetListesi.pdf")

    # İdempotentlik: Aynı isimdeki dönem varsa temizle
    existing = db.execute(
        select(AcademicTerm).where(AcademicTerm.name == term_name)
    ).scalar_one_or_none()
    if existing:
        db.delete(existing)
        db.flush()

    for t in db.execute(select(AcademicTerm)).scalars().all():
        t.is_active = False

    term = AcademicTerm(
        name=term_name,
        start_date="2026-09-07",
        end_date="2027-01-22",
        is_active=True,
        is_readonly=False,
    )
    db.add(term)
    db.flush()

    db.add(
        SchoolSettings(
            term_id=term.id,
            school_name=school_name,
            school_type="MTAL",
            shift_mode="Normal",
            max_daily_periods=11,
            night_shift_start_period=9,
            bell_schedule_mon_thu=BELL_SCHEDULE_11,
            bell_schedule_fri=BELL_SCHEDULE_11,
        )
    )

    version = ProgramVersion(
        term_id=term.id,
        name="Bilsa PDF İçe Aktarım Programı",
        effective_from="2026-09-07",
        status="active",
        notes="Bilsa/Progmatic PDF çıktılarından içe aktarıldı.",
    )
    db.add(version)
    db.flush()

    # Binalar
    buildings = [
        Building(term_id=term.id, name="Ana Bina", code="ANA", description="Kültür derslikleri ve yönetim"),
        Building(term_id=term.id, name="Elektrik Bloğu", code="ELK", description="Elektrik-Elektronik atölyeleri"),
        Building(term_id=term.id, name="İnşaat Bloğu", code="İNŞ", description="İnşaat Teknolojisi atölyeleri"),
        Building(term_id=term.id, name="Makine Bloğu", code="MAK", description="Makine ve Tasarım atölyeleri"),
    ]
    db.add_all(buildings)

    # Alanlar & Odalar
    dept_by_code: dict[str, Department] = {}
    dept_bldg_by_code: dict[str, str] = {}
    for code, name, bldg in DEPT_DEFS:
        d = Department(term_id=term.id, name=name, code=code)
        db.add(d)
        db.flush()
        dept_by_code[code] = d
        dept_bldg_by_code[code] = bldg

    rooms = [
        Room(term_id=term.id, name="Ana Bina Derslik 1", building="Ana Bina", room_type="Normal", capacity=34),
        Room(term_id=term.id, name="Ana Bina Derslik 2", building="Ana Bina", room_type="Normal", capacity=34),
        Room(term_id=term.id, name="Muhasebe Lab", building="Ana Bina", room_type="Laboratuvar", capacity=24, department_id=dept_by_code["MUH"].id),
        Room(term_id=term.id, name="Elektrik Atölyesi 1", building="Elektrik Bloğu", room_type="Atölye", capacity=24, department_id=dept_by_code["ELEK"].id),
        Room(term_id=term.id, name="İnşaat Atölyesi 1", building="İnşaat Bloğu", room_type="Atölye", capacity=24, department_id=dept_by_code["İNŞ"].id),
        Room(term_id=term.id, name="Makine Atölyesi 1", building="Makine Bloğu", room_type="Atölye", capacity=24, department_id=dept_by_code["MAK"].id),
    ]
    db.add_all(rooms)
    db.flush()

    # Öğretmenler
    parsed_teachers = _parse_teachers(sinif_list_text, ogretmen_prog_text)
    teacher_by_name: dict[str, Teacher] = {}
    homeroom_by_class: dict[str, int] = {}

    for t_info in parsed_teachers:
        b_code = str(t_info["branch_code"])
        b_name, cadre, sal_h, max_ek = BRANCH_MAP.get(
            b_code, (b_code or "Genel", "Genel Bilgi", 15, 15)
        )
        hr_cls = str(t_info["homeroom_class"])
        t_obj = Teacher(
            term_id=term.id,
            full_name=str(t_info["full_name"]),
            branch=b_name,
            cadre_type=cadre,
            salary_hours=sal_h,
            max_ekders=max_ek,
            has_class_guidance=bool(hr_cls),
            start_date="2026-09-07",
            is_active=True,
        )
        db.add(t_obj)
        db.flush()
        teacher_by_name[t_obj.full_name] = t_obj
        if hr_cls:
            homeroom_by_class[hr_cls] = t_obj.id

    # Sınıflar, Dersler, Atamalar ve Ders Programı
    class_dept_map, class_pages = _parse_class_pages(sinif_prog_text)
    sorted_teacher_names = sorted(teacher_by_name.keys(), key=len, reverse=True)
    subject_by_code: dict[str, Subject] = {}
    seen_classes: set[str] = set()
    class_count = 0
    assignment_count = 0
    slot_count = 0

    for page_info in class_pages:
        cls_name = str(page_info["class_name"])
        if cls_name in seen_classes:
            continue
        seen_classes.add(cls_name)

        dept_code = class_dept_map.get(cls_name, "")
        if not dept_code and (cls_name == "OTİZM" or cls_name.startswith("ÖZEL")):
            dept_code = "ÖZEL"
        dept_obj = dept_by_code.get(dept_code)
        bldg_name = dept_bldg_by_code.get(dept_code, "Ana Bina")

        hr_id = homeroom_by_class.get(cls_name)
        if not hr_id and page_info["homeroom_teacher"]:
            ht_obj = teacher_by_name.get(str(page_info["homeroom_teacher"]))
            if ht_obj:
                hr_id = ht_obj.id
                ht_obj.has_class_guidance = True

        grade = _grade_from_class_name(cls_name)
        slots_raw: list[tuple[int, int, str]] = page_info["slots"]  # type: ignore[assignment]
        occupied_by_day: dict[int, set[int]] = defaultdict(set)
        for d_idx, p_num, _code in slots_raw:
            occupied_by_day[d_idx].add(p_num)

        daily_matrix = {
            str(d): (max(occupied_by_day[d]) if occupied_by_day[d] else 0)
            for d in range(5)
        }
        ibe_days = [d for d in range(5) if grade == 12 and not occupied_by_day[d]]

        cls_obj = ClassRoom(
            term_id=term.id,
            name=cls_name,
            building=bldg_name,
            grade_level=grade,
            shift="Tam Gün",
            department_id=dept_obj.id if dept_obj else None,
            homeroom_teacher_id=hr_id,
            daily_hours_matrix=daily_matrix,
            ibe_days=ibe_days,
        )
        db.add(cls_obj)
        db.flush()
        class_count += 1

        assign_by_code: dict[str, Assignment] = {}
        for row in page_info["summary_rows"]:  # type: ignore[attr-defined]
            s_code = str(row["code"])
            s_name = str(row["name"]) or s_code
            hours = int(row["hours"])
            t_raw = str(row.get("teachers_raw", ""))
            t_names: list[str] = []
            for cand_name in sorted_teacher_names:
                if cand_name in t_raw:
                    t_names.append(cand_name)
                    t_raw = t_raw.replace(cand_name, " ")

            if s_code not in subject_by_code:
                subj = Subject(
                    term_id=term.id,
                    name=s_name,
                    short_code=s_code[:20],
                    weekly_hours=max(1, min(30, hours)),
                    default_block_pattern=str(max(1, hours)),
                    is_workshop_group=len(t_names) > 1,
                    required_room_type="Atölye" if len(t_names) > 1 else "Normal",
                )
                db.add(subj)
                db.flush()
                subject_by_code[s_code] = subj
            else:
                subj = subject_by_code[s_code]
                if len(t_names) > 1:
                    subj.is_workshop_group = True

            assign = Assignment(
                term_id=term.id,
                program_version_id=version.id,
                class_id=cls_obj.id,
                subject_id=subj.id,
                weekly_hours=max(1, hours),
                block_pattern=str(max(1, hours)),
                group_count=max(1, len(t_names)),
            )
            db.add(assign)
            db.flush()
            assignment_count += 1
            assign_by_code[s_code] = assign

            for g_idx, t_name in enumerate(t_names, start=1):
                t_obj = teacher_by_name.get(t_name)
                if not t_obj:
                    t_obj = Teacher(
                        term_id=term.id,
                        full_name=t_name,
                        branch="Genel",
                        cadre_type="Genel Bilgi",
                        start_date="2026-09-07",
                        is_active=True,
                    )
                    db.add(t_obj)
                    db.flush()
                    teacher_by_name[t_name] = t_obj
                db.add(
                    AssignmentTeacher(
                        assignment_id=assign.id,
                        teacher_id=t_obj.id,
                        room_id=None,
                        group_label=f"Grup {g_idx}",
                    )
                )

        seen_slots: set[tuple[int, int, int]] = set()
        for d_idx, p_num, s_code in slots_raw:
            assign = assign_by_code.get(s_code)
            if not assign:
                continue
            s_key = (assign.id, d_idx, p_num)
            if s_key in seen_slots:
                continue
            seen_slots.add(s_key)
            db.add(
                TimetableSlot(
                    term_id=term.id,
                    program_version_id=version.id,
                    assignment_id=assign.id,
                    day=d_idx,
                    period=p_num,
                    is_locked=False,
                    is_night_shift=p_num >= 9,
                )
            )
            slot_count += 1

    # Nöbet Yerleri ve Nöbet Atamaları
    if nobet_text.strip():
        loc_defs, duty_rows = _parse_duty_schedule(nobet_text, list(teacher_by_name.keys()))
    else:
        loc_defs, duty_rows = [], []
    max_per_loc: dict[str, int] = defaultdict(lambda: 1)
    day_loc_counts: dict[tuple[int, str], int] = defaultdict(int)
    for d_idx, loc_name, _t_name in duty_rows:
        day_loc_counts[(d_idx, loc_name)] += 1
        if day_loc_counts[(d_idx, loc_name)] > max_per_loc[loc_name]:
            max_per_loc[loc_name] = day_loc_counts[(d_idx, loc_name)]

    loc_by_name: dict[str, DutyLocation] = {}
    for ld in loc_defs:
        l_name = str(ld["name"])
        loc = DutyLocation(
            term_id=term.id,
            name=l_name,
            building=str(ld["building"]),
            shift="Tam Gün",
            required_teachers=max_per_loc[l_name],
            is_active=True,
        )
        db.add(loc)
        db.flush()
        loc_by_name[l_name] = loc

    duty_count = 0
    for d_idx, loc_name, t_name in duty_rows:
        loc_obj = loc_by_name.get(loc_name)
        t_obj = teacher_by_name.get(t_name)
        if not loc_obj or not t_obj:
            continue
        db.add(
            DutyAssignment(
                term_id=term.id,
                program_version_id=version.id,
                rotation_index=0,
                day=d_idx,
                location_id=loc_obj.id,
                teacher_id=t_obj.id,
                is_locked=True,
            )
        )
        duty_count += 1

    db.commit()
    return {
        "term_id": term.id,
        "version_id": version.id,
        "buildings": len(buildings),
        "departments": len(dept_by_code),
        "rooms": len(rooms),
        "teachers": len(teacher_by_name),
        "classes": class_count,
        "subjects": len(subject_by_code),
        "assignments": assignment_count,
        "timetable_slots": slot_count,
        "duty_locations": len(loc_by_name),
        "duty_assignments": duty_count,
        "warnings": warnings,
    }


def import_ornekbelgeler(db: Session, folder: Path) -> dict[str, Any]:
    """Klasördeki 4 Bilsa PDF belgesini okuyup PARS veritabanına aktarır."""
    return import_bilsa_pdfs(
        db,
        term_name=TERM_NAME,
        school_name=SCHOOL_NAME,
        sinif_list_pdf=folder / "OgretmenSinifListesi.pdf",
        ogretmen_prog_pdf=folder / "OgretmenElProgrami.pdf",
        sinif_prog_pdf=folder / "SinifElProgrami (1).pdf",
        nobet_pdf=folder / "OgretmenNobetListesi.pdf",
    )


def main() -> None:
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("../ornekbelgeler")
    init_db()
    with SessionLocal() as db:
        summary = import_ornekbelgeler(db, folder.resolve())
    print("İçe aktarım tamamlandı:", summary)


if __name__ == "__main__":
    main()
