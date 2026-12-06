"""Excel (.xlsx), CSV/TSV, e-Okul ve MEBBİS (.xls HTML / kopyala-yapıştır) akıllı içe aktarım motoru."""

from __future__ import annotations

import csv
from html.parser import HTMLParser
from io import BytesIO, StringIO
import re
from typing import Any, Literal
import unicodedata

from openpyxl import load_workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import ClassRoom, Department, Exam, ExamStudent, Subject, Teacher

ImportEntity = Literal["teachers", "classes", "subjects", "exam_students"]
DuplicateMode = Literal["skip", "update"]

_WORKSHOP_BRANCH_KEYWORDS = (
    "bilişim",
    "bilisim",
    "elektrik",
    "elektronik",
    "makine",
    "inşaat",
    "insaat",
    "motor",
    "metal",
    "mobilya",
    "muhasebe",
    "tekstil",
    "tesisat",
    "giyim",
    "yiyecek",
    "konaklama",
    "harita",
    "kimya teknoloj",
    "raylı",
    "uçak",
    "otomotiv",
    "endüstriyel",
    "kaynak",
    "matbaa",
    "güzellik",
    "çocuk gelişim",
    "sağlık",
    "hemşire",
)

_ENTITY_COLUMN_ALIASES: dict[ImportEntity, dict[str, tuple[str, ...]]] = {
    "teachers": {
        "full_name": ("ad soyad", "adı soyadı", "adi soyadi", "öğretmen", "ogretmen", "personel", "ad ve soyad", "isim"),
        "first_name": ("adı", "adi", "ad", "isim"),
        "last_name": ("soyadı", "soyadi", "soyad"),
        "branch": ("branş", "brans", "branşı", "bransi", "alan", "alanı", "alani", "görev alanı"),
        "cadre_type": ("kadro türü", "kadro", "görev türü", "gorev turu", "ünvan", "unvan", "statü", "statu"),
        "education_level": ("eğitim", "egitim", "öğrenim", "ogrenim", "mezuniyet"),
        "salary_hours": ("maaş karşılığı", "maas karsiligi", "maaş", "maas"),
        "max_ekders": ("max ek ders", "ek ders", "max ek"),
        "chief_type": ("şeflik", "seflik", "şef", "sef", "görevlendirme"),
        "duty_exempt": ("nöbet muaf", "nobet muaf", "muaf", "nöbet muafiyeti"),
        "tc_no": ("tc", "t.c.", "tc kimlik", "t.c. kimlik", "kimlik no", "tc no"),
    },
    "classes": {
        "name": ("şube adı", "sube adi", "sınıf/şube", "sinif/sube", "sınıf şube", "sınıfı", "sinifi", "şubesi", "subesi"),
        "grade": ("sınıf", "sinif", "sınıf düzeyi", "sinif duzeyi", "sınıf seviyesi", "seviye", "düzey"),
        "section": ("şube", "sube"),
        "building": ("bina", "blok", "bina adı"),
        "shift": ("devre", "öğretim", "ogretim", "öğretim şekli"),
        "department": ("alan", "alanı", "bölüm", "bolum"),
        "homeroom": ("rehber öğretmen", "sınıf rehber", "sınıf öğretmeni", "sinif ogretmeni"),
        "mon": ("pzt", "pazartesi"),
        "tue": ("sal", "salı", "sali"),
        "wed": ("çar", "car", "çarşamba", "carsamba"),
        "thu": ("per", "perşembe", "persembe"),
        "fri": ("cum", "cuma"),
        "ibe_days": ("staj", "ibe", "staj günleri"),
    },
    "subjects": {
        "name": ("ders adı", "ders adi", "ders", "dersin adı"),
        "short_code": ("kısa kod", "kisa kod", "ders kodu", "kod", "kodu"),
        "weekly_hours": ("haftalık saat", "haftalik saat", "ders saati", "saat", "saati"),
        "block_pattern": ("blok", "dağılım", "dagilim", "blok dağılım"),
        "is_workshop_group": ("atölye", "atolye", "grup", "bölünme", "bolunme", "grup bölünme"),
        "required_room_type": ("derslik türü", "derslik turu", "mekan", "oda türü", "oda turu"),
    },
    "exam_students": {
        "student_no": ("okul no", "öğrenci no", "ogrenci no", "numara", "no", "okul numarası"),
        "full_name": ("ad soyad", "adı soyadı", "adi soyadi", "öğrenci adı", "öğrenci", "ogrenci"),
        "first_name": ("adı", "adi", "ad"),
        "last_name": ("soyadı", "soyadi", "soyad"),
        "class_name": ("sınıf/şube", "sinif/sube", "sınıfı", "sinifi", "şube", "sube", "sınıf"),
        "grade_level": ("sınıf seviyesi", "seviye", "düzey", "duzey"),
    },
}


class _HtmlTableParser(HTMLParser):
    """MEBBİS ve e-Okul'un .xls/.html çıktılarındaki tabloları satır/hücre listesine çevirir."""

    def __init__(self) -> None:
        super().__init__()
        self.tables: list[list[list[str]]] = []
        self._in_table = False
        self._in_row = False
        self._in_cell = False
        self._cur_table: list[list[str]] = []
        self._cur_row: list[str] = []
        self._cur_cell: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "table":
            if not self._in_table:
                self._in_table = True
                self._cur_table = []
        elif t == "tr" and self._in_table:
            self._in_row = True
            self._cur_row = []
        elif t in {"td", "th"} and self._in_row:
            self._in_cell = True
            self._cur_cell = []
        elif t == "br" and self._in_cell:
            self._cur_cell.append(" ")

    def handle_data(self, data: str) -> None:
        if self._in_cell:
            self._cur_cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in {"td", "th"} and self._in_cell:
            text = re.sub(r"\s+", " ", "".join(self._cur_cell)).strip()
            self._cur_row.append(text)
            self._in_cell = False
        elif t == "tr" and self._in_row:
            if any(cell for cell in self._cur_row):
                self._cur_table.append(self._cur_row)
            self._in_row = False
        elif t == "table" and self._in_table:
            if self._cur_table:
                self.tables.append(self._cur_table)
            self._in_table = False


def _tr_lower(text: str) -> str:
    return (
        text.replace("İ", "i")
        .replace("I", "ı")
        .replace("Ğ", "ğ")
        .replace("Ü", "ü")
        .replace("Ş", "ş")
        .replace("Ö", "ö")
        .replace("Ç", "ç")
        .lower()
    )


def _normalize_header(text: str) -> str:
    cleaned = unicodedata.normalize("NFKC", text or "")
    cleaned = _tr_lower(cleaned)
    cleaned = re.sub(r"[^a-z0-9çğıöşü/.\s]+", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _decode_text(content: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1254", "iso-8859-9", "latin-1"):
        try:
            return content.decode(enc)
        except UnicodeDecodeError:
            continue
    return content.decode("utf-8", errors="replace")


def parse_tabular_input(
    *,
    content: bytes | None = None,
    filename: str | None = None,
    pasted_text: str | None = None,
) -> tuple[str, list[list[str]]]:
    """Excel (.xlsx), HTML (.xls/.html) veya CSV/TSV/yapıştırılmış metni satır matrisine dönüştürür."""
    if pasted_text and pasted_text.strip():
        raw_text = pasted_text.strip()
        if "<table" in raw_text.lower() or "<tr" in raw_text.lower():
            parser = _HtmlTableParser()
            parser.feed(raw_text)
            if not parser.tables:
                raise ValueError("Yapıştırılan HTML içeriğinde tablo bulunamadı.")
            best = max(parser.tables, key=lambda tbl: sum(len(r) for r in tbl))
            return "html_paste", best
        return "pasted_table", _parse_delimited_text(raw_text)

    if not content:
        raise ValueError("Dosya veya yapıştırılmış tablo verisi gönderilmedi.")

    fname = (filename or "").lower()
    head_bytes = content[:4096].lower()
    looks_html = (
        b"<table" in head_bytes
        or b"<html" in head_bytes
        or b"<tr" in head_bytes
        or fname.endswith((".html", ".htm"))
    )

    if fname.endswith(".xlsx") or content[:2] == b"PK":
        try:
            wb = load_workbook(filename=BytesIO(content), data_only=True)
        except Exception as exc:
            raise ValueError(f"Geçersiz Excel (.xlsx) dosyası: {exc}") from exc
        ws = wb.active
        if ws is None:
            raise ValueError("Excel dosyasında aktif çalışma sayfası bulunamadı.")
        rows: list[list[str]] = []
        for row in ws.iter_rows(values_only=True):
            str_row = ["" if v is None else str(v).strip() for v in row]
            if any(str_row):
                rows.append(str_row)
        return "xlsx", rows

    if looks_html:
        text = _decode_text(content)
        parser = _HtmlTableParser()
        parser.feed(text)
        if not parser.tables:
            raise ValueError("HTML/MEBBİS/e-Okul dosyasında tablo satırı bulunamadı.")
        best = max(parser.tables, key=lambda tbl: sum(len(r) for r in tbl))
        return "html_xls", best

    if fname.endswith(".xls"):
        raise ValueError(
            "Eski ikili .xls formatı doğrudan okunamadı. Dosyayı Excel/LibreOffice'te .xlsx veya .csv olarak kaydedip yükleyebilir ya da tabloyu kopyalayıp yapıştırabilirsiniz."
        )

    text = _decode_text(content)
    return "csv", _parse_delimited_text(text)


def _parse_delimited_text(raw_text: str) -> list[list[str]]:
    lines = [ln for ln in raw_text.splitlines() if ln.strip()]
    if not lines:
        return []
    sample = "\n".join(lines[:10])
    counts = {
        "\t": sample.count("\t"),
        ";": sample.count(";"),
        ",": sample.count(","),
    }
    delimiter = max(counts, key=lambda k: counts[k])
    if counts[delimiter] == 0:
        delimiter = "\t"
    reader = csv.reader(StringIO(raw_text), delimiter=delimiter)
    rows: list[list[str]] = []
    for row in reader:
        cleaned = [c.strip() for c in row]
        if any(cleaned):
            rows.append(cleaned)
    return rows


def _match_field_for_header(header_norm: str, entity: ImportEntity) -> str | None:
    if not header_norm:
        return None
    aliases = _ENTITY_COLUMN_ALIASES[entity]
    # Önce tam eşleşme, sonra kapsama eşleşmesi
    for field, keys in aliases.items():
        if header_norm in keys:
            return field
    for field, keys in aliases.items():
        for key in keys:
            if len(key) >= 3 and key in header_norm:
                return field
    return None


def _detect_header_row(
    rows: list[list[str]], entity: ImportEntity
) -> tuple[int, dict[str, int], list[str]]:
    best_idx = 0
    best_map: dict[str, int] = {}
    best_headers: list[str] = []
    limit = min(len(rows), 15)

    for idx in range(limit):
        row = rows[idx]
        col_map: dict[str, int] = {}
        matched_labels: list[str] = []
        for col_idx, cell in enumerate(row):
            norm = _normalize_header(cell)
            field = _match_field_for_header(norm, entity)
            if field and field not in col_map:
                col_map[field] = col_idx
                matched_labels.append(f"{cell.strip()} → {field}")
        if len(col_map) > len(best_map):
            best_idx = idx
            best_map = col_map
            best_headers = matched_labels

    return best_idx, best_map, best_headers


def _cell(row: list[str], col_map: dict[str, int], field: str) -> str:
    idx = col_map.get(field)
    if idx is None or idx >= len(row):
        return ""
    return row[idx].strip()


def _parse_int(val: str, default: int) -> int:
    m = re.search(r"-?\d+", val or "")
    if not m:
        return default
    return int(m.group(0))


def _infer_grade(class_name: str, fallback: int = 9) -> int:
    m = re.search(r"\b(9|10|11|12)\b", class_name or "")
    if m:
        return int(m.group(1))
    m2 = re.match(r"^\s*(9|10|11|12)", class_name or "")
    if m2:
        return int(m2.group(1))
    return fallback


def _infer_cadre_and_limits(branch: str, cadre_raw: str) -> tuple[str, int, int]:
    c_low = _tr_lower(cadre_raw)
    if "atölye" in c_low or "atolye" in c_low or "meslek" in c_low or "lab" in c_low:
        return "Atölye/Lab", 20, 24
    if "idare" in c_low or "müdür" in c_low or "mudur" in c_low:
        return "İdareci", 6, 15
    if "btr" in c_low or "bt rehber" in c_low:
        return "BTR", 15, 18
    if "rehber" in c_low or "pdr" in c_low:
        return "Rehber Öğretmen", 0, 18
    if "ücretli" in c_low or "ucretli" in c_low:
        return "Ücretli", 0, 30
    if "sınıf" in c_low or "sinif" in c_low:
        return "Sınıf", 18, 15
    if "başka" in c_low or "baska" in c_low or "görevli" in c_low:
        return "Başka Okuldan Görevli", 15, 15

    b_low = _tr_lower(branch)
    if any(kw in b_low for kw in _WORKSHOP_BRANCH_KEYWORDS):
        return "Atölye/Lab", 20, 24
    if "rehberlik" in b_low or "pdr" in b_low:
        return "Rehber Öğretmen", 0, 18
    return "Genel Bilgi", 15, 15


def _generate_short_code(name: str, existing: set[str]) -> str:
    words = [w for w in re.split(r"[^A-Za-zÇĞİÖŞÜçğıöşü0-9]+", name) if w]
    if len(words) >= 2:
        base = "".join(w[:2].upper() for w in words[:3])[:6]
    elif words:
        base = words[0][:5].upper()
    else:
        base = "DERS"
    code = base
    n = 2
    while code in existing:
        code = f"{base[:4]}{n}"
        n += 1
    return code


def run_smart_import(
    db: Session,
    *,
    entity: ImportEntity,
    term_id: int,
    exam_id: int | None = None,
    duplicate_mode: DuplicateMode = "skip",
    dry_run: bool = False,
    include_tc_no: bool = False,
    content: bytes | None = None,
    filename: str | None = None,
    pasted_text: str | None = None,
) -> dict[str, Any]:
    """Algılanan tablo verisini önizler veya veritabanına aktarır."""
    source_format, rows = parse_tabular_input(
        content=content,
        filename=filename,
        pasted_text=pasted_text,
    )
    if len(rows) < 2:
        raise ValueError("Tabloda başlık ve en az bir veri satırı bulunmalıdır.")

    header_idx, col_map, detected_headers = _detect_header_row(rows, entity)
    warnings: list[str] = []
    if not col_map:
        warnings.append(
            "Sütun başlıkları otomatik tanınamadı; lütfen şablon başlıklarını kontrol edin."
        )

    data_rows = rows[header_idx + 1 :]
    created = 0
    updated = 0
    skipped = 0
    errors: list[str] = []
    preview_rows: list[dict[str, Any]] = []

    if entity == "teachers":
        existing_teachers = {
            _tr_lower(t.full_name): t
            for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
            .scalars()
            .all()
        }
        seen_batch: set[str] = set()

        for offset, row in enumerate(data_rows, start=header_idx + 2):
            full_name = _cell(row, col_map, "full_name")
            if not full_name:
                first = _cell(row, col_map, "first_name")
                last = _cell(row, col_map, "last_name")
                full_name = f"{first} {last}".strip()
            if not full_name:
                skipped += 1
                continue

            key = _tr_lower(full_name)
            if key in seen_batch:
                skipped += 1
                continue
            seen_batch.add(key)

            branch = _cell(row, col_map, "branch") or "Genel"
            cadre_raw = _cell(row, col_map, "cadre_type")
            cadre_type, def_sal, def_max = _infer_cadre_and_limits(branch, cadre_raw)

            edu_raw = _cell(row, col_map, "education_level")
            edu_low = _tr_lower(edu_raw)
            if "doktora" in edu_low or "dr" == edu_low:
                edu_level = "Doktora"
            elif "yüksek" in edu_low or "yuksek" in edu_low or "yl" in edu_low:
                edu_level = "Yüksek Lisans"
            else:
                edu_level = "Lisans"

            sal_raw = _cell(row, col_map, "salary_hours")
            max_raw = _cell(row, col_map, "max_ekders")
            salary_hours = _parse_int(sal_raw, def_sal) if sal_raw else def_sal
            max_ekders = _parse_int(max_raw, def_max) if max_raw else def_max

            chief_raw = _tr_lower(_cell(row, col_map, "chief_type"))
            if "alan" in chief_raw:
                chief_type = "Alan Şefi"
            elif "atölye" in chief_raw or "atolye" in chief_raw:
                chief_type = "Atölye Şefi"
            else:
                chief_type = "Yok"

            exempt_raw = _tr_lower(_cell(row, col_map, "duty_exempt"))
            duty_exempt = exempt_raw in {"e", "evet", "1", "true", "muaf", "var"}

            tc_raw = _cell(row, col_map, "tc_no") if include_tc_no else ""
            tc_val = tc_raw if (include_tc_no and tc_raw) else None

            existing_t = existing_teachers.get(key)
            action = "Eklenecek"
            if existing_t is not None:
                if duplicate_mode == "skip":
                    skipped += 1
                    continue
                action = "Güncellenecek"
                updated += 1
                if not dry_run:
                    existing_t.branch = branch
                    existing_t.cadre_type = cadre_type
                    existing_t.education_level = edu_level
                    existing_t.salary_hours = salary_hours
                    existing_t.max_ekders = max_ekders
                    existing_t.chief_type = chief_type
                    existing_t.duty_exempt = duty_exempt
                    if tc_val is not None:
                        existing_t.tc_no = tc_val
            else:
                created += 1
                if not dry_run:
                    new_t = Teacher(
                        term_id=term_id,
                        full_name=full_name,
                        tc_no=tc_val,
                        branch=branch,
                        cadre_type=cadre_type,
                        education_level=edu_level,
                        salary_hours=salary_hours,
                        max_ekders=max_ekders,
                        chief_type=chief_type,
                        duty_exempt=duty_exempt,
                    )
                    db.add(new_t)
                    existing_teachers[key] = new_t

            if len(preview_rows) < 15:
                preview_rows.append(
                    {
                        "satir": offset,
                        "islem": action,
                        "ad_soyad": full_name,
                        "brans": branch,
                        "kadro": cadre_type,
                        "maas_ekders": f"{salary_hours} / {max_ekders}",
                    }
                )

    elif entity == "classes":
        existing_classes = {
            _tr_lower(c.name): c
            for c in db.execute(select(ClassRoom).where(ClassRoom.term_id == term_id))
            .scalars()
            .all()
        }
        teachers_by_name = {
            _tr_lower(t.full_name): t.id
            for t in db.execute(select(Teacher).where(Teacher.term_id == term_id))
            .scalars()
            .all()
        }
        depts_by_name = {
            _tr_lower(d.name): d.id
            for d in db.execute(select(Department).where(Department.term_id == term_id))
            .scalars()
            .all()
        }
        seen_batch_cls: set[str] = set()

        for offset, row in enumerate(data_rows, start=header_idx + 2):
            cls_name = _cell(row, col_map, "name")
            if not cls_name:
                g_val = _cell(row, col_map, "grade")
                s_val = _cell(row, col_map, "section")
                if g_val and s_val:
                    cls_name = f"{g_val}-{s_val}".strip("-")
            if not cls_name:
                skipped += 1
                continue

            key = _tr_lower(cls_name)
            if key in seen_batch_cls:
                skipped += 1
                continue
            seen_batch_cls.add(key)

            grade_raw = _cell(row, col_map, "grade")
            grade_level = (
                _parse_int(grade_raw, _infer_grade(cls_name))
                if grade_raw
                else _infer_grade(cls_name)
            )
            grade_level = max(1, min(12, grade_level))
            building = _cell(row, col_map, "building") or "Ana Bina"
            shift = _cell(row, col_map, "shift") or "Tam Gün"

            matrix = {
                "0": _parse_int(_cell(row, col_map, "mon"), 8),
                "1": _parse_int(_cell(row, col_map, "tue"), 8),
                "2": _parse_int(_cell(row, col_map, "wed"), 8),
                "3": _parse_int(_cell(row, col_map, "thu"), 8),
                "4": _parse_int(_cell(row, col_map, "fri"), 8),
            }
            ibe_raw = _cell(row, col_map, "ibe_days")
            ibe_days = [
                int(p.strip()) for p in ibe_raw.split(",") if p.strip().isdigit()
            ]
            homeroom_name = _cell(row, col_map, "homeroom")
            homeroom_id = teachers_by_name.get(_tr_lower(homeroom_name)) if homeroom_name else None
            dept_name = _cell(row, col_map, "department")
            dept_id = depts_by_name.get(_tr_lower(dept_name)) if dept_name else None

            existing_c = existing_classes.get(key)
            action = "Eklenecek"
            if existing_c is not None:
                if duplicate_mode == "skip":
                    skipped += 1
                    continue
                action = "Güncellenecek"
                updated += 1
                if not dry_run:
                    existing_c.grade_level = grade_level
                    existing_c.building = building
                    existing_c.shift = shift
                    existing_c.daily_hours_matrix = matrix
                    if ibe_days:
                        existing_c.ibe_days = ibe_days
                    if homeroom_id is not None:
                        existing_c.homeroom_teacher_id = homeroom_id
                    if dept_id is not None:
                        existing_c.department_id = dept_id
            else:
                created += 1
                if not dry_run:
                    new_c = ClassRoom(
                        term_id=term_id,
                        name=cls_name,
                        building=building,
                        grade_level=grade_level,
                        shift=shift,
                        department_id=dept_id,
                        homeroom_teacher_id=homeroom_id,
                        daily_hours_matrix=matrix,
                        ibe_days=ibe_days,
                    )
                    db.add(new_c)
                    existing_classes[key] = new_c

            if len(preview_rows) < 15:
                preview_rows.append(
                    {
                        "satir": offset,
                        "islem": action,
                        "sube": cls_name,
                        "seviye": grade_level,
                        "bina": building,
                        "devre": shift,
                    }
                )

    elif entity == "subjects":
        all_subjects = (
            db.execute(select(Subject).where(Subject.term_id == term_id))
            .scalars()
            .all()
        )
        existing_by_name = {_tr_lower(s.name): s for s in all_subjects}
        existing_codes = {s.short_code.upper() for s in all_subjects}
        seen_batch_subj: set[str] = set()

        for offset, row in enumerate(data_rows, start=header_idx + 2):
            name = _cell(row, col_map, "name")
            if not name:
                skipped += 1
                continue
            key = _tr_lower(name)
            if key in seen_batch_subj:
                skipped += 1
                continue
            seen_batch_subj.add(key)

            short_code = _cell(row, col_map, "short_code").upper()[:20]
            if not short_code:
                short_code = _generate_short_code(name, existing_codes)
            existing_codes.add(short_code)

            weekly_hours = max(1, min(40, _parse_int(_cell(row, col_map, "weekly_hours"), 2)))
            block_pattern = _cell(row, col_map, "block_pattern") or str(min(weekly_hours, 2))
            ws_raw = _tr_lower(_cell(row, col_map, "is_workshop_group"))
            is_workshop = ws_raw in {"e", "evet", "1", "true", "atölye", "atolye", "grup"}
            room_type = _cell(row, col_map, "required_room_type") or (
                "Atölye" if is_workshop else "Normal"
            )

            existing_s = existing_by_name.get(key)
            action = "Eklenecek"
            if existing_s is not None:
                if duplicate_mode == "skip":
                    skipped += 1
                    continue
                action = "Güncellenecek"
                updated += 1
                if not dry_run:
                    existing_s.short_code = short_code
                    existing_s.weekly_hours = weekly_hours
                    existing_s.default_block_pattern = block_pattern
                    existing_s.is_workshop_group = is_workshop
                    existing_s.required_room_type = room_type
            else:
                created += 1
                if not dry_run:
                    new_s = Subject(
                        term_id=term_id,
                        name=name,
                        short_code=short_code,
                        weekly_hours=weekly_hours,
                        default_block_pattern=block_pattern,
                        is_workshop_group=is_workshop,
                        required_room_type=room_type,
                    )
                    db.add(new_s)
                    existing_by_name[key] = new_s

            if len(preview_rows) < 15:
                preview_rows.append(
                    {
                        "satir": offset,
                        "islem": action,
                        "ders": name,
                        "kod": short_code,
                        "saat": weekly_hours,
                        "mekan": room_type,
                    }
                )

    elif entity == "exam_students":
        if exam_id is None:
            raise ValueError("Öğrenci listesi aktarımı için bir sınav (exam_id) seçilmelidir.")
        exam_obj = db.get(Exam, exam_id)
        if exam_obj is None or exam_obj.term_id != term_id:
            raise ValueError("Seçilen sınav bu dönemde bulunamadı.")

        existing_students = {
            st.student_no.strip(): st
            for st in db.execute(
                select(ExamStudent).where(ExamStudent.exam_id == exam_id)
            )
            .scalars()
            .all()
        }
        seen_nos: set[str] = set()

        for offset, row in enumerate(data_rows, start=header_idx + 2):
            student_no = _cell(row, col_map, "student_no")
            full_name = _cell(row, col_map, "full_name")
            if not full_name:
                first = _cell(row, col_map, "first_name")
                last = _cell(row, col_map, "last_name")
                full_name = f"{first} {last}".strip()
            class_name = _cell(row, col_map, "class_name") or "9/A"
            if not student_no or not full_name:
                skipped += 1
                continue
            if student_no in seen_nos:
                skipped += 1
                continue
            seen_nos.add(student_no)

            grade_raw = _cell(row, col_map, "grade_level")
            grade_level = (
                _parse_int(grade_raw, _infer_grade(class_name))
                if grade_raw
                else _infer_grade(class_name)
            )

            existing_st = existing_students.get(student_no)
            action = "Eklenecek"
            if existing_st is not None:
                if duplicate_mode == "skip":
                    skipped += 1
                    continue
                action = "Güncellenecek"
                updated += 1
                if not dry_run:
                    existing_st.full_name = full_name
                    existing_st.class_name = class_name
                    existing_st.grade_level = grade_level
            else:
                created += 1
                if not dry_run:
                    new_st = ExamStudent(
                        exam_id=exam_id,
                        student_no=student_no,
                        full_name=full_name,
                        class_name=class_name,
                        grade_level=grade_level,
                    )
                    db.add(new_st)
                    existing_students[student_no] = new_st

            if len(preview_rows) < 15:
                preview_rows.append(
                    {
                        "satir": offset,
                        "islem": action,
                        "okul_no": student_no,
                        "ad_soyad": full_name,
                        "sinif": class_name,
                        "seviye": grade_level,
                    }
                )

    if not dry_run:
        db.commit()

    return {
        "entity": entity,
        "source_format": source_format,
        "dry_run": dry_run,
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "detected_headers": detected_headers,
        "preview_rows": preview_rows,
        "warnings": warnings,
        "errors": errors,
    }
