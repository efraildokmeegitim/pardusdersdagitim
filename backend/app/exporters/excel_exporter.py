from io import BytesIO
from openpyxl import Workbook
from openpyxl.styles import Font


def build_ekders_excel(
    school_name: str,
    year: int,
    month: int,
    rows_data: list[dict],
    only_paid: bool = False,
) -> bytes:
    """Aylık Ek Ders Puantaj Excel Çıktısı."""
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = f"EkDers_{year}_{month:02d}"

    ws.append([f"{school_name} - {year}/{month:02d} Aylık Ek Ders Puantajı"])
    headers = [
        "Ad Soyad",
        "Branş",
        "Kadro",
        "Eğitim",
        "101 Gündüz",
        "102 Gece",
        "Hazırlık (10'a 1)",
        "Şeflik",
        "Koordinatörlük",
        "Nöbet",
        "İkame",
        "Rehberlik/Kulüp",
        "DYK",
        "Egzersiz",
        "Sınav Görevi",
        "BTR/Rehber",
        "YL/DR Esas Saat",
        "YL/DR %",
        "SGK Gün",
        "Toplam Saat",
    ]
    ws.append(headers)
    for cell in ws[2]:
        cell.font = Font(bold=True)

    filtered = [
        r for r in rows_data if (r["cadre_type"] == "Ücretli") == only_paid
    ] if only_paid else rows_data

    for r in filtered:
        ws.append(
            [
                r["teacher_name"],
                r["teacher_branch"],
                r["cadre_type"],
                r["education_level"],
                r["gunduz_101"],
                r["gece_102"],
                r["hazirlik_planlama"],
                r["seflik"],
                r["koordinatorluk"],
                r["nobet"],
                r["ikame"],
                r["rehberlik_kulup"],
                r["dyk"],
                r["egzersiz"],
                r["sinav_gorevi"],
                r["btr_rehber_sabit"],
                r["yl_dr_esas_saat"],
                r["yl_dr_bonus_pct"],
                r["sgk_days"],
                r["total_hours"],
            ]
        )

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()


def build_kbs_excel(
    school_name: str,
    institution_code: str,
    year: int,
    month: int,
    rows_data: list[dict],
) -> bytes:
    """KBS Veri Aktarım Excel Şablonu."""
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "KBS_Aktarim"

    headers = [
        "Kurum Kodu",
        "Kurum Adı",
        "Yıl",
        "Ay",
        "TC Kimlik No",
        "Ad Soyad",
        "Kadro Türü",
        "101 Gündüz",
        "102 Gece/MAÖL",
        "YL/DR Esas",
        "YL/DR Oran %",
        "Hazırlık Planlama",
        "Şeflik",
        "Koordinatörlük",
        "Nöbet",
        "İkame",
        "Rehberlik/Kulüp",
        "DYK",
        "Egzersiz",
        "Sınav Görevi",
        "BTR/Rehber",
        "SGK Gün",
        "Toplam Ek Ders",
    ]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True)

    for r in rows_data:
        ws.append(
            [
                institution_code,
                school_name,
                year,
                month,
                r.get("tc_no") or "",
                r["teacher_name"],
                r["cadre_type"],
                r["gunduz_101"],
                r["gece_102"],
                r["yl_dr_esas_saat"],
                r["yl_dr_bonus_pct"],
                r["hazirlik_planlama"],
                r["seflik"],
                r["koordinatorluk"],
                r["nobet"],
                r["ikame"],
                r["rehberlik_kulup"],
                r["dyk"],
                r["egzersiz"],
                r["sinav_gorevi"],
                r["btr_rehber_sabit"],
                r["sgk_days"],
                r["total_hours"],
            ]
        )

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()
