from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal, init_db
from app.models.core import (
    AcademicTerm,
    Assignment,
    AssignmentTeacher,
    Building,
    CalendarEvent,
    ClassRoom,
    Department,
    DutyLocation,
    ProgramVersion,
    Room,
    SchoolSettings,
    Subject,
    Teacher,
)


def seed_mtal_demo(db: Session) -> AcademicTerm:
    """Gerçekçi MTAL örnek verisini oluşturur (zaten varsa mevcut dönemi döner)."""
    existing = db.execute(
        select(AcademicTerm).where(AcademicTerm.name == "2026-2027 1. Dönem")
    ).scalar_one_or_none()
    if existing:
        from app.routers.bell import seed_bell_demo_for_term

        seed_bell_demo_for_term(db, existing.id, reset=False)
        return existing

    for t in db.execute(select(AcademicTerm)).scalars().all():
        t.is_active = False

    term = AcademicTerm(
        name="2026-2027 1. Dönem",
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
            school_name="Pardus Mesleki ve Teknik Anadolu Lisesi",
            school_type="MTAL",
            shift_mode="Normal",
            institution_code="745120",
            principal_name="Mustafa Kemal Kaya",
            vice_principal_names=["Ayşe Demir", "Mehmet Şahin"],
            max_daily_periods=12,
            night_shift_start_period=9,
        )
    )

    # Alanlar
    dept_it = Department(term_id=term.id, name="Bilişim Teknolojileri", code="BT")
    dept_ee = Department(term_id=term.id, name="Elektrik-Elektronik Teknolojisi", code="EE")
    db.add_all([dept_it, dept_ee])
    db.flush()

    # Binalar / Bloklar
    db.add_all(
        [
            Building(term_id=term.id, name="Ana Bina", code="ANA", description="Kültür derslikleri ve idare"),
            Building(term_id=term.id, name="A Blok Atölye", code="A-BLOK", description="Bilişim Teknolojileri laboratuvarları"),
            Building(term_id=term.id, name="B Blok Atölye", code="B-BLOK", description="Elektrik-Elektronik atölyeleri"),
        ]
    )
    db.flush()

    # Derslik & Atölyeler
    r_101 = Room(term_id=term.id, name="Derslik 101", building="Ana Bina", room_type="Normal", capacity=34)
    r_102 = Room(term_id=term.id, name="Derslik 102", building="Ana Bina", room_type="Normal", capacity=34)
    r_it1 = Room(
        term_id=term.id,
        name="Bilişim Lab 1 (Yazılım)",
        building="A Blok Atölye",
        room_type="Laboratuvar",
        capacity=24,
        department_id=dept_it.id,
    )
    r_it2 = Room(
        term_id=term.id,
        name="Bilişim Lab 2 (Ağ)",
        building="A Blok Atölye",
        room_type="Laboratuvar",
        capacity=24,
        department_id=dept_it.id,
    )
    r_ee1 = Room(
        term_id=term.id,
        name="Elektrik Atölyesi 1",
        building="B Blok Atölye",
        room_type="Atölye",
        capacity=20,
        department_id=dept_ee.id,
    )
    r_ee2 = Room(
        term_id=term.id,
        name="Elektrik Atölyesi 2",
        building="B Blok Atölye",
        room_type="Atölye",
        capacity=20,
        department_id=dept_ee.id,
    )
    db.add_all([r_101, r_102, r_it1, r_it2, r_ee1, r_ee2])
    db.flush()

    # Öğretmenler (10 öğretmen: Alan şefi, Atölye şefi, YL, DR, BTR, Rehber, ayrılan ve yerine gelen ücretli)
    t_it_chief = Teacher(
        term_id=term.id,
        full_name="Ahmet Yılmaz",
        branch="Bilişim Teknolojileri",
        cadre_type="Atölye/Lab",
        education_level="Yüksek Lisans",
        salary_hours=20,
        max_ekders=24,
        chief_type="Alan Şefi",
        coordinator_hours=8,
        coordinator_days=[3, 4],
        start_date="2026-09-07",
    )
    t_it_ws = Teacher(
        term_id=term.id,
        full_name="Zeynep Aksoy",
        branch="Bilişim Teknolojileri",
        cadre_type="Atölye/Lab",
        education_level="Lisans",
        salary_hours=20,
        max_ekders=24,
        chief_type="Atölye Şefi",
        coordinator_hours=6,
        coordinator_days=[4],
        has_class_guidance=True,
        start_date="2026-09-07",
    )
    t_ee_chief = Teacher(
        term_id=term.id,
        full_name="Hasan Çelik",
        branch="Elektrik-Elektronik",
        cadre_type="Atölye/Lab",
        education_level="Doktora",
        salary_hours=20,
        max_ekders=24,
        chief_type="Alan Şefi",
        coordinator_hours=8,
        coordinator_days=[2],
        start_date="2026-09-07",
    )
    t_ee_departed = Teacher(
        term_id=term.id,
        full_name="Murat Koç",
        branch="Elektrik-Elektronik",
        cadre_type="Atölye/Lab",
        education_level="Lisans",
        salary_hours=20,
        max_ekders=24,
        start_date="2026-09-07",
        end_date="2026-11-15",
        is_active=False,
        status_note="Ücretsiz İzin (Dönem ortası ayrılış)",
    )
    t_ee_paid = Teacher(
        term_id=term.id,
        full_name="Selin Yıldız",
        branch="Elektrik-Elektronik",
        cadre_type="Ücretli",
        education_level="Lisans",
        salary_hours=0,
        max_ekders=30,
        start_date="2026-11-16",
        is_active=True,
        status_note="Murat Koç yerine görevlendirildi",
    )
    t_math = Teacher(
        term_id=term.id,
        full_name="Elif Kara",
        branch="Matematik",
        cadre_type="Genel Bilgi",
        education_level="Yüksek Lisans",
        salary_hours=15,
        max_ekders=15,
        has_class_guidance=True,
        has_club=True,
        dyk_hours=4,
        start_date="2026-09-07",
    )
    t_tur = Teacher(
        term_id=term.id,
        full_name="Burak Aydın",
        branch="Türk Dili ve Edebiyatı",
        cadre_type="Genel Bilgi",
        education_level="Lisans",
        salary_hours=15,
        max_ekders=15,
        has_club=True,
        start_date="2026-09-07",
    )
    t_btr = Teacher(
        term_id=term.id,
        full_name="Caner Öztürk",
        branch="Bilişim Teknolojileri",
        cadre_type="BTR",
        education_level="Lisans",
        salary_hours=15,
        max_ekders=18,
        duty_exempt=True,
        start_date="2026-09-07",
    )
    t_rehber = Teacher(
        term_id=term.id,
        full_name="Derya Arslan",
        branch="Rehberlik",
        cadre_type="Rehber Öğretmen",
        education_level="Yüksek Lisans",
        salary_hours=15,
        max_ekders=18,
        duty_exempt=True,
        start_date="2026-09-07",
    )
    t_eng = Teacher(
        term_id=term.id,
        full_name="Gökhan Polat",
        branch="İngilizce",
        cadre_type="Genel Bilgi",
        education_level="Lisans",
        salary_hours=15,
        max_ekders=15,
        closed_slots={"0": [1, 2]},
        start_date="2026-09-07",
    )
    db.add_all(
        [
            t_it_chief,
            t_it_ws,
            t_ee_chief,
            t_ee_departed,
            t_ee_paid,
            t_math,
            t_tur,
            t_btr,
            t_rehber,
            t_eng,
        ]
    )
    db.flush()

    dept_it.chief_teacher_id = t_it_chief.id
    dept_ee.chief_teacher_id = t_ee_chief.id

    # Sınıflar
    c_9a = ClassRoom(
        term_id=term.id,
        name="9-A",
        grade_level=9,
        shift="Tam Gün",
        homeroom_teacher_id=t_math.id,
        daily_hours_matrix={"0": 8, "1": 8, "2": 8, "3": 8, "4": 8},
    )
    c_10it = ClassRoom(
        term_id=term.id,
        name="10-Bilişim-A",
        grade_level=10,
        shift="Tam Gün",
        department_id=dept_it.id,
        homeroom_teacher_id=t_it_ws.id,
        daily_hours_matrix={"0": 8, "1": 8, "2": 12, "3": 8, "4": 8},
    )
    c_11ee = ClassRoom(
        term_id=term.id,
        name="11-Elektrik-A",
        grade_level=11,
        shift="Tam Gün",
        department_id=dept_ee.id,
        daily_hours_matrix={"0": 8, "1": 10, "2": 8, "3": 8, "4": 8},
    )
    c_12it = ClassRoom(
        term_id=term.id,
        name="12-Bilişim-A",
        grade_level=12,
        shift="Tam Gün",
        department_id=dept_it.id,
        daily_hours_matrix={"0": 8, "1": 8, "2": 0, "3": 0, "4": 0},
        ibe_days=[2, 3, 4],
    )
    db.add_all([c_9a, c_10it, c_11ee, c_12it])
    db.flush()

    # Dersler
    s_math = Subject(
        term_id=term.id,
        name="Matematik",
        short_code="MAT",
        weekly_hours=4,
        default_block_pattern="2+2",
    )
    s_tur = Subject(
        term_id=term.id,
        name="Türk Dili ve Edebiyatı",
        short_code="TDE",
        weekly_hours=5,
        default_block_pattern="2+2+1",
    )
    s_eng = Subject(
        term_id=term.id,
        name="İngilizce",
        short_code="İNG",
        weekly_hours=4,
        default_block_pattern="2+2",
    )
    s_prog = Subject(
        term_id=term.id,
        name="Nesne Tabanlı Programlama",
        short_code="NTP",
        weekly_hours=10,
        default_block_pattern="10",
        is_workshop_group=True,
        required_room_type="Laboratuvar",
    )
    s_ee = Subject(
        term_id=term.id,
        name="Elektrik Tesisatları ve Pano",
        short_code="ETP",
        weekly_hours=10,
        default_block_pattern="10",
        is_workshop_group=True,
        required_room_type="Atölye",
    )
    s_web = Subject(
        term_id=term.id,
        name="Web Tasarımı ve Programlama",
        short_code="WTP",
        weekly_hours=8,
        default_block_pattern="4+4",
        is_workshop_group=True,
        required_room_type="Laboratuvar",
    )
    db.add_all([s_math, s_tur, s_eng, s_prog, s_ee, s_web])
    db.flush()

    # Program Sürümleri (Dönem içi öğretmen değişikliği örneği)
    v1 = ProgramVersion(
        term_id=term.id,
        name="1. Program (Dönem Başı)",
        effective_from="2026-09-07",
        effective_to="2026-11-15",
        status="archived",
        notes="Eylül dönemi başlangıç programı",
    )
    v2 = ProgramVersion(
        term_id=term.id,
        name="2. Program (Kasım Öğretmen Değişikliği)",
        effective_from="2026-11-16",
        effective_to=None,
        status="active",
        notes="Murat Koç ayrılışı sonrası Selin Yıldız görevlendirildi",
    )
    db.add_all([v1, v2])
    db.flush()

    def _add_assign(ver_id: int, cls_id: int, subj_id: int, hours: int, pattern: str, groups: list[tuple[int, int | None, str]]) -> None:
        a = Assignment(
            term_id=term.id,
            program_version_id=ver_id,
            class_id=cls_id,
            subject_id=subj_id,
            weekly_hours=hours,
            block_pattern=pattern,
            group_count=len(groups),
        )
        db.add(a)
        db.flush()
        for tid, rid, label in groups:
            db.add(
                AssignmentTeacher(
                    assignment_id=a.id,
                    teacher_id=tid,
                    room_id=rid,
                    group_label=label,
                )
            )

    # 1. Program atamaları
    _add_assign(v1.id, c_9a.id, s_math.id, 4, "2+2", [(t_math.id, r_101.id, "Tam Sınıf")])
    _add_assign(v1.id, c_9a.id, s_tur.id, 5, "2+2+1", [(t_tur.id, r_101.id, "Tam Sınıf")])
    _add_assign(
        v1.id,
        c_10it.id,
        s_prog.id,
        10,
        "10",
        [(t_it_chief.id, r_it1.id, "Grup 1"), (t_it_ws.id, r_it2.id, "Grup 2")],
    )
    _add_assign(
        v1.id,
        c_11ee.id,
        s_ee.id,
        10,
        "10",
        [(t_ee_chief.id, r_ee1.id, "Grup 1"), (t_ee_departed.id, r_ee2.id, "Grup 2")],
    )
    _add_assign(
        v1.id,
        c_12it.id,
        s_web.id,
        8,
        "4+4",
        [(t_it_chief.id, r_it1.id, "Grup 1"), (t_it_ws.id, r_it2.id, "Grup 2")],
    )

    # 2. Program atamaları (Murat Koç -> Selin Yıldız devri)
    _add_assign(v2.id, c_9a.id, s_math.id, 4, "2+2", [(t_math.id, r_101.id, "Tam Sınıf")])
    _add_assign(v2.id, c_9a.id, s_tur.id, 5, "2+2+1", [(t_tur.id, r_101.id, "Tam Sınıf")])
    _add_assign(
        v2.id,
        c_10it.id,
        s_prog.id,
        10,
        "10",
        [(t_it_chief.id, r_it1.id, "Grup 1"), (t_it_ws.id, r_it2.id, "Grup 2")],
    )
    _add_assign(
        v2.id,
        c_11ee.id,
        s_ee.id,
        10,
        "10",
        [(t_ee_chief.id, r_ee1.id, "Grup 1"), (t_ee_paid.id, r_ee2.id, "Grup 2")],
    )
    _add_assign(
        v2.id,
        c_12it.id,
        s_web.id,
        8,
        "4+4",
        [(t_it_chief.id, r_it1.id, "Grup 1"), (t_it_ws.id, r_it2.id, "Grup 2")],
    )

    # Resmi Tatil / Ara Tatil
    db.add_all(
        [
            CalendarEvent(
                term_id=term.id,
                title="29 Ekim Cumhuriyet Bayramı",
                event_type="Resmi Tatil",
                start_date="2026-10-29",
                end_date="2026-10-29",
                ekders_effect="kesilir",
            ),
            CalendarEvent(
                term_id=term.id,
                title="1. Dönem Ara Tatili",
                event_type="Ara Tatil",
                start_date="2026-11-09",
                end_date="2026-11-13",
                ekders_effect="kesilir",
            ),
        ]
    )

    # Nöbet Yerleri
    db.add_all(
        [
            DutyLocation(term_id=term.id, name="Zemin Kat ve Giriş", building="Ana Bina", shift="Tam Gün", required_teachers=1),
            DutyLocation(term_id=term.id, name="1. Kat Derslikler", building="Ana Bina", shift="Tam Gün", required_teachers=1),
            DutyLocation(term_id=term.id, name="Atölyeler ve Bahçe", building="A Blok Atölye", shift="Tam Gün", required_teachers=1),
        ]
    )

    db.commit()
    db.refresh(term)
    from app.routers.bell import seed_bell_demo_for_term

    seed_bell_demo_for_term(db, term.id, reset=False)
    return term


if __name__ == "__main__":
    init_db()
    with SessionLocal() as session:
        created_term = seed_mtal_demo(session)
        print(f"MTAL örnek verisi hazır: {created_term.name} (id={created_term.id})")
