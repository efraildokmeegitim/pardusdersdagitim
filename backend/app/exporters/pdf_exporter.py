from io import BytesIO
from pathlib import Path
import re
import zipfile
from reportlab.lib import colors
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


DAY_NAMES_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum"]
DAY_NAMES_FULL = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma"]

_FONT_REGULAR = "Helvetica"
_FONT_BOLD = "Helvetica-Bold"


def _register_dejavu_fonts() -> None:
    global _FONT_REGULAR, _FONT_BOLD
    dejavu_dir = Path("/usr/share/fonts/truetype/dejavu")
    reg_path = dejavu_dir / "DejaVuSans.ttf"
    bold_path = dejavu_dir / "DejaVuSans-Bold.ttf"
    if reg_path.exists():
        try:
            pdfmetrics.registerFont(TTFont("DejaVuSans", str(reg_path)))
            _FONT_REGULAR = "DejaVuSans"
        except Exception:
            pass
    if bold_path.exists():
        try:
            pdfmetrics.registerFont(TTFont("DejaVuSans-Bold", str(bold_path)))
            _FONT_BOLD = "DejaVuSans-Bold"
        except Exception:
            pass


_register_dejavu_fonts()


def _styles() -> tuple[ParagraphStyle, ParagraphStyle, ParagraphStyle]:
    base = getSampleStyleSheet()
    title = ParagraphStyle(
        "PoysTitle",
        parent=base["Normal"],
        fontName=_FONT_BOLD,
        fontSize=12,
        leading=15,
        textColor=colors.black,
    )
    subtitle = ParagraphStyle(
        "PoysSubtitle",
        parent=base["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#333333"),
    )
    cell = ParagraphStyle(
        "PoysCell",
        parent=base["Normal"],
        fontName=_FONT_REGULAR,
        fontSize=7,
        leading=9,
        textColor=colors.black,
    )
    return title, subtitle, cell


def _bw_table_style(font_size: int = 7) -> TableStyle:
    return TableStyle(
        [
            ("FONTNAME", (0, 0), (-1, 0), _FONT_BOLD),
            ("FONTNAME", (0, 1), (-1, -1), _FONT_REGULAR),
            ("FONTSIZE", (0, 0), (-1, -1), font_size),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5E7EB")),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.black),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
    )


def build_master_timetable_pdf(
    school_name: str,
    term_name: str,
    version_name: str,
    classes: list[dict],
    slots: list[dict],
    max_periods: int,
    page_size: str = "A3",
) -> bytes:
    """Okul Çarşaf Ders Programı (A3/A4 Yatay, Siyah-Beyaz)."""
    buf = BytesIO()
    psize = landscape(A3 if page_size.upper() == "A3" else A4)
    doc = SimpleDocTemplate(
        buf,
        pagesize=psize,
        leftMargin=10 * mm,
        rightMargin=10 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story = [
        Paragraph(f"{school_name} — OKUL ÇARŞAF DERS PROGRAMI", title_st),
        Paragraph(f"Dönem: {term_name} | Sürüm: {version_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    slot_map: dict[tuple[int, int, int], dict] = {
        (s["class_id"], s["day"], s["period"]): s for s in slots
    }

    header = ["Gün", "Saat"] + [c["name"] for c in classes]
    rows: list[list] = [header]
    for d in range(5):
        for p in range(1, max_periods + 1):
            row: list = [DAY_NAMES_SHORT[d] if p == 1 else "", str(p)]
            for c in classes:
                s = slot_map.get((c["id"], d, p))
                if s:
                    t_names = ", ".join(t["teacher_name"].split()[0] for t in s["teachers"])
                    row.append(Paragraph(f"<b>{s['short_code']}</b><br/>{t_names}", cell_st))
                else:
                    row.append("")
            rows.append(row)

    table = Table(rows, repeatRows=1)
    table.setStyle(_bw_table_style(6))
    story.append(table)
    doc.build(story)
    return buf.getvalue()


def build_teacher_handouts_pdf(
    school_name: str,
    term_name: str,
    version_name: str,
    teachers: list[dict],
    slots: list[dict],
    max_periods: int,
    per_page: int = 2,
) -> bytes:
    """Öğretmen El Programları (sayfa başına 2 veya 4 öğretmen)."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story: list = []

    slots_by_teacher: dict[int, dict[tuple[int, int], dict]] = {}
    for s in slots:
        for t in s["teachers"]:
            slots_by_teacher.setdefault(t["teacher_id"], {})[(s["day"], s["period"])] = s

    chunk = 4 if per_page >= 4 else 2
    for idx, t in enumerate(teachers):
        if idx > 0 and idx % chunk == 0:
            story.append(PageBreak())
        story.append(Paragraph(f"{school_name} — {t['full_name']} ({t['branch']})", title_st))
        story.append(Paragraph(f"{term_name} | {version_name}", sub_st))
        story.append(Spacer(1, 2 * mm))

        t_map = slots_by_teacher.get(t["id"], {})
        rows: list[list] = [["Saat"] + DAY_NAMES_FULL]
        for p in range(1, max_periods + 1):
            row: list = [str(p)]
            for d in range(5):
                s = t_map.get((d, p))
                if s:
                    row.append(Paragraph(f"<b>{s['class_name']}</b><br/>{s['short_code']}", cell_st))
                else:
                    row.append("")
            rows.append(row)

        tbl = Table(rows, repeatRows=1)
        tbl.setStyle(_bw_table_style(7 if chunk == 2 else 6))
        story.append(tbl)
        story.append(Spacer(1, 6 * mm))

    if not story:
        story.append(Paragraph("Öğretmen kaydı bulunamadı.", sub_st))
    doc.build(story)
    return buf.getvalue()


def build_door_schedules_pdf(
    school_name: str,
    term_name: str,
    version_name: str,
    entities: list[dict],
    slots: list[dict],
    max_periods: int,
    mode: str = "class",
) -> bytes:
    """Sınıf veya Atölye/Laboratuvar Kapı Programları (her biri ayrı sayfa)."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story: list = []

    for idx, ent in enumerate(entities):
        if idx > 0:
            story.append(PageBreak())
        label = "SINIF KAPI PROGRAMI" if mode == "class" else "ATÖLYE / DERSLİK KAPI PROGRAMI"
        story.append(Paragraph(f"{school_name} — {ent['name']} ({label})", title_st))
        story.append(Paragraph(f"Dönem: {term_name} | Sürüm: {version_name}", sub_st))
        story.append(Spacer(1, 4 * mm))

        ent_map: dict[tuple[int, int], list[dict]] = {}
        for s in slots:
            if mode == "class" and s["class_id"] == ent["id"]:
                ent_map.setdefault((s["day"], s["period"]), []).append(s)
            elif mode == "room" and any(t["room_id"] == ent["id"] for t in s["teachers"]):
                ent_map.setdefault((s["day"], s["period"]), []).append(s)

        rows: list[list] = [["Saat"] + DAY_NAMES_FULL]
        for p in range(1, max_periods + 1):
            row: list = [f"{p}. Ders"]
            for d in range(5):
                cell_items = ent_map.get((d, p), [])
                if cell_items:
                    txt = "<br/>".join(
                        f"<b>{it['class_name']} - {it['subject_name']}</b><br/>"
                        + ", ".join(t["teacher_name"] for t in it["teachers"])
                        for it in cell_items
                    )
                    row.append(Paragraph(txt, cell_st))
                else:
                    row.append("")
            rows.append(row)

        tbl = Table(rows, repeatRows=1)
        tbl.setStyle(_bw_table_style(8))
        story.append(tbl)

    if not story:
        story.append(Paragraph("Kayıt bulunamadı.", sub_st))
    doc.build(story)
    return buf.getvalue()


def build_duty_schedule_pdf(
    school_name: str,
    term_name: str,
    locations: list[dict],
    assignments: list[dict],
    include_signature: bool = False,
) -> bytes:
    """Haftalık Nöbet Çizelgesi ve Nöbet İmza Çizelgesi PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    header_title = "GÜNLÜK NÖBET İMZA ÇİZELGESİ" if include_signature else "HAFTALIK NÖBET ÇİZELGESİ"
    story = [
        Paragraph(f"{school_name} — {header_title}", title_st),
        Paragraph(f"Dönem: {term_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    if include_signature:
        rows: list[list] = [["Gün", "Nöbet Yeri", "Nöbetçi Öğretmen", "Branş", "İmza"]]
        for a in assignments:
            rows.append(
                [
                    DAY_NAMES_FULL[a["day"]],
                    a["location_name"],
                    a["teacher_name"],
                    a["teacher_branch"],
                    " ",
                ]
            )
    else:
        rows = [["Nöbet Yeri"] + DAY_NAMES_FULL]
        for loc in locations:
            row: list = [loc["name"]]
            for d in range(5):
                names = [
                    a["teacher_name"]
                    for a in assignments
                    if a["location_id"] == loc["id"] and a["day"] == d
                ]
                row.append(Paragraph("<br/>".join(names), cell_st) if names else "")
            rows.append(row)

    tbl = Table(rows, repeatRows=1)
    tbl.setStyle(_bw_table_style(8))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()


ALL_DAYS_FULL = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]


def build_courses_schedule_pdf(
    school_name: str,
    term_name: str,
    courses: list[dict],
    title_label: str = "DYK VE AÇIK LİSE (MAÖL) KURS PROGRAMI",
) -> bytes:
    """DYK ve Açık Lise / MAÖL haftalık kurs programı ve yoklama imza PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story = [
        Paragraph(f"{school_name} — {title_label}", title_st),
        Paragraph(f"Dönem: {term_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    rows: list[list] = [
        ["Tür", "Kurs / Grup", "Ders", "Öğretmen", "Derslik", "Gün & Saatler", "Saat", "İmza"]
    ]
    for c in courses:
        sess_txt = "<br/>".join(
            f"{ALL_DAYS_FULL[s['day']]} {s['start_time']}-{s['end_time']} ({s['hours']}s)"
            for s in c.get("sessions", [])
        ) or "Oturum yok"
        total_h = sum(s["hours"] for s in c.get("sessions", []))
        rows.append(
            [
                c["course_type"],
                f"{c['name']} ({c['grade_level']}. Sınıf)",
                c["subject_name"],
                c["teacher_name"],
                c.get("room_name") or "—",
                Paragraph(sess_txt, cell_st),
                total_h,
                " ",
            ]
        )

    tbl = Table(rows, repeatRows=1)
    tbl.setStyle(_bw_table_style(7))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()


def build_ekders_pdf(
    school_name: str,
    term_name: str,
    year: int,
    month: int,
    rows_data: list[dict],
    only_paid: bool = False,
) -> bytes:
    """Aylık Ek Ders Puantaj Çizelgesi (Kadrolu veya Ücretli)."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=10 * mm,
        rightMargin=10 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
    )
    title_st, sub_st, _ = _styles()
    filtered = [
        r
        for r in rows_data
        if (r["cadre_type"] == "Ücretli") == only_paid
    ] if only_paid else [r for r in rows_data if r["cadre_type"] != "Ücretli"]

    title_suffix = "ÜCRETLİ ÖĞRETMEN PUANTAJI (SGK)" if only_paid else "KADROLU EK DERS PUANTAJI"
    story = [
        Paragraph(f"{school_name} — {year}/{month:02d} {title_suffix}", title_st),
        Paragraph(f"Dönem: {term_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    rows: list[list] = [
        [
            "Ad Soyad",
            "Kadro",
            "101",
            "102",
            "Haz.",
            "Şef",
            "Koord",
            "Nöb",
            "İkame",
            "Reh/Kul",
            "DYK",
            "Sınav",
            "BTR",
            "SGK",
            "Toplam",
        ]
    ]
    for r in filtered:
        rows.append(
            [
                r["teacher_name"],
                r["cadre_type"],
                r["gunduz_101"],
                r["gece_102"],
                r["hazirlik_planlama"],
                r["seflik"],
                r["koordinatorluk"],
                r["nobet"],
                r["ikame"],
                r["rehberlik_kulup"],
                r["dyk"],
                r["sinav_gorevi"],
                r["btr_rehber_sabit"],
                r["sgk_days"],
                r["total_hours"],
            ]
        )

    tbl = Table(rows, repeatRows=1)
    tbl.setStyle(_bw_table_style(7))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()


def build_teacher_personal_zip(
    school_name: str,
    term_name: str,
    version_name: str,
    year: int,
    month: int,
    teachers: list[dict],
    slots: list[dict],
    duties: list[dict],
    ekders_rows: list[dict],
    max_periods: int,
) -> bytes:
    """Her öğretmen için Ad_Soyad.pdf dosyası içeren ZIP paketi üretir."""
    zip_buf = BytesIO()
    ek_map = {r["teacher_id"]: r for r in ekders_rows}

    with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for t in teachers:
            pdf_bytes = build_teacher_handouts_pdf(
                school_name=school_name,
                term_name=f"{term_name} | {year}/{month:02d}",
                version_name=version_name,
                teachers=[t],
                slots=slots,
                max_periods=max_periods,
                per_page=2,
            )
            # Nöbet ve ek ders özetini tek PDF içinde eklemek için ek sayfa yerine temiz adlandırma
            safe_name = re.sub(r"[^A-Za-z0-9çğıöşüÇĞİÖŞÜ_-]+", "_", t["full_name"]).strip("_")
            _ = ek_map.get(t["id"])
            _ = [d for d in duties if d["teacher_id"] == t["id"]]
            zf.writestr(f"{safe_name}.pdf", pdf_bytes)

    zip_buf.seek(0)
    return zip_buf.getvalue()


def build_exam_room_lists_pdf(
    school_name: str,
    exam_name: str,
    exam_date: str,
    period: int,
    room_details: list[dict],
) -> bytes:
    """Kelebek Sınav Salon Kapı Listesi ve Yoklama Tutanağı PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
    )
    title_st, sub_st, _ = _styles()
    story: list = []

    for idx, room in enumerate(room_details):
        if idx > 0:
            story.append(PageBreak())
        proctors_txt = ", ".join(
            f"{p['teacher_name']} ({p['role']})" for p in room.get("proctors", [])
        ) or "Atanmadı"
        story.append(
            Paragraph(
                f"{school_name} — {exam_name} ({room['room_name']})", title_st
            )
        )
        story.append(
            Paragraph(
                f"Tarih: {exam_date} | {period}. Ders | Gözetmen: {proctors_txt}",
                sub_st,
            )
        )
        story.append(Spacer(1, 4 * mm))

        rows: list[list] = [["Sıra No", "Okul No", "Ad Soyad", "Sınıf", "İmza"]]
        for seat in room.get("seats", []):
            rows.append(
                [
                    seat["seat_no"],
                    seat["student_no"],
                    seat["full_name"],
                    seat["class_name"],
                    " ",
                ]
            )
        tbl = Table(rows, repeatRows=1)
        tbl.setStyle(_bw_table_style(8))
        story.append(tbl)

    if not story:
        story.append(Paragraph("Sınav salonu bulunamadı.", sub_st))
    doc.build(story)
    return buf.getvalue()


def build_ibe_forms_pdf(
    school_name: str,
    term_name: str,
    placements: list[dict],
    form_type: str = "coordinator",
) -> bytes:
    """MTAL Aylık Koordinatörlük Görev Formu veya İşletme Devam Çizelgesi PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    title_st, sub_st, _ = _styles()
    heading = (
        "AYLIK KOORDİNATÖRLÜK GÖREV FORMU"
        if form_type == "coordinator"
        else "İŞLETMELERDE BECERİ EĞİTİMİ DEVAM ÇİZELGESİ"
    )
    story = [
        Paragraph(f"{school_name} — {heading}", title_st),
        Paragraph(f"Dönem: {term_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    if form_type == "coordinator":
        rows: list[list] = [
            ["Koordinatör Öğretmen", "İşletme Adı", "Öğrenci", "Sınıf", "Denetim Günü", "Saat"]
        ]
        for p in placements:
            rows.append(
                [
                    p["coordinator_name"],
                    p["business_name"],
                    f"{p['student_no']} {p['student_name']}".strip(),
                    p["class_name"],
                    DAY_NAMES_FULL[p["supervision_day"]],
                    p["weekly_hours"],
                ]
            )
    else:
        rows = [["Öğrenci No", "Ad Soyad", "Sınıf", "İşletme", "Koordinatör", "İmza"]]
        for p in placements:
            rows.append(
                [
                    p["student_no"],
                    p["student_name"],
                    p["class_name"],
                    p["business_name"],
                    p["coordinator_name"],
                    " ",
                ]
            )

    tbl = Table(rows, repeatRows=1)
    tbl.setStyle(_bw_table_style(8))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()


ALL_DAYS_FULL = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]


def build_courses_schedule_pdf(
    school_name: str,
    term_name: str,
    courses: list[dict],
    title_label: str = "DYK VE AÇIK LİSE (MAÖL) KURS PROGRAMI",
) -> bytes:
    """DYK ve Açık Lise / MAÖL haftalık kurs programı ve yoklama imza PDF."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=12 * mm,
        rightMargin=12 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story = [
        Paragraph(f"{school_name} — {title_label}", title_st),
        Paragraph(f"Dönem: {term_name}", sub_st),
        Spacer(1, 4 * mm),
    ]

    rows: list[list] = [
        ["Tür", "Kurs / Grup", "Ders", "Öğretmen", "Derslik", "Gün & Saatler", "Saat", "İmza"]
    ]
    for c in courses:
        sess_txt = "<br/>".join(
            f"{ALL_DAYS_FULL[s['day']]} {s['start_time']}-{s['end_time']} ({s['hours']}s)"
            for s in c.get("sessions", [])
        ) or "Oturum yok"
        total_h = sum(s["hours"] for s in c.get("sessions", []))
        rows.append(
            [
                c["course_type"],
                f"{c['name']} ({c['grade_level']}. Sınıf)",
                c["subject_name"],
                c["teacher_name"],
                c.get("room_name") or "—",
                Paragraph(sess_txt, cell_st),
                total_h,
                " ",
            ]
        )

    tbl = Table(rows, repeatRows=1)
    tbl.setStyle(_bw_table_style(7))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()



def _format_tr_date(iso_date: str | None) -> str:
    if not iso_date or len(iso_date) < 10:
        return "-"
    parts = iso_date[:10].split("-")
    if len(parts) == 3:
        return f"{parts[2]}.{parts[1]}.{parts[0]}"
    return iso_date


def build_responsibility_schedule_pdf(
    school_name: str,
    session_name: str,
    start_date: str,
    end_date: str,
    exams: list[dict],
) -> bytes:
    """Sorumluluk sınavı takvimini yatay A4 PDF olarak üretir."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4),
        leftMargin=10 * mm,
        rightMargin=10 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
    )
    title_st, sub_st, cell_st = _styles()
    story = [
        Paragraph(f"{school_name} — Sorumluluk Sınavı Takvimi", title_st),
        Paragraph(
            f"Oturum: {session_name} | Tarih Aralığı: {_format_tr_date(start_date)} - {_format_tr_date(end_date)} | Toplam Sınav: {len(exams)}",
            sub_st,
        ),
        Spacer(1, 4 * mm),
    ]

    headers = [
        Paragraph("<b>Tarih</b>", cell_st),
        Paragraph("<b>Saat</b>", cell_st),
        Paragraph("<b>Derslik</b>", cell_st),
        Paragraph("<b>Sınıf</b>", cell_st),
        Paragraph("<b>Ders Adı</b>", cell_st),
        Paragraph("<b>Tür</b>", cell_st),
        Paragraph("<b>Komisyon Öğretmenleri</b>", cell_st),
        Paragraph("<b>Öğrenciler</b>", cell_st),
    ]
    rows: list[list] = [headers]

    for ex in exams:
        teachers_str = ", ".join(ex.get("commission_teachers") or []) or "-"
        students_list = ex.get("student_names") or []
        students_str = ", ".join(students_list) if students_list else "-"
        rows.append(
            [
                Paragraph(_format_tr_date(ex.get("scheduled_date")), cell_st),
                Paragraph(ex.get("scheduled_time") or "-", cell_st),
                Paragraph(ex.get("room_name") or "-", cell_st),
                Paragraph(f"{ex.get('grade_level', '-')}. Sınıf", cell_st),
                Paragraph(ex.get("course_name") or "-", cell_st),
                Paragraph(ex.get("exam_type") or "Yazılı", cell_st),
                Paragraph(teachers_str, cell_st),
                Paragraph(students_str, cell_st),
            ]
        )

    col_widths = [22 * mm, 16 * mm, 24 * mm, 16 * mm, 48 * mm, 24 * mm, 56 * mm, 71 * mm]
    tbl = Table(rows, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(_bw_table_style(7))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()
