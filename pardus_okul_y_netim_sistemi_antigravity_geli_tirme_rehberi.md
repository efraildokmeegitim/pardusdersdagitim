# 🏫 Pardus Okul Yönetim Sistemi (POYS) — Mimari ve Antigravity Geliştirme Rehberi

Bu doküman; **Pardus (Debian tabanlı Linux)** işletim sistemi üzerinde çevrimdışı (yerel) ve yüksek performanslı çalışan; **İlkokul, Ortaokul, Anadolu Lisesi ve Mesleki ve Teknik Anadolu Liseleri (MTAL / MESEM)** için tam uyumlu **Ders Dağıtım, Nöbet Dağıtım, Öğretmen İzin/Rapor Yönetimi, MEB Uyumlu Ek Ders Hazırlama ve İleri Okul Operasyonları** uygulamasını **Antigravity** kullanarak aşama aşama sıfırdan geliştirmek için hazırlanmıştır.

## 1. Proje Vizyonu ve Temel İlkeler

* **Pardus Yerel Uyumluluğu:** İnternet bağlantısı gerektirmez, veriler okul bilgisayarında yerel olarak (SQLite) saklanır. `.deb` paketi (veya AppImage) olarak tek tıkla Pardus'a kurulabilir.
* **Meslek Lisesi (MTAL) Tam Desteği:** Atölye/Laboratuvar grup bölünmeleri (bir sınıfa aynı anda 2-3 öğretmenin girmesi), tam gün blok atölye dersleri (4-12 saat), sınıf ve gün bazlı esnek ders saatleri (bazı sınıfların bazı günler 12 saat ders görmesi), 12. sınıf İşletmelerde Beceri Eğitimi (İBE/Staj) günleri, Alan/Atölye Şefliği, Koordinatörlük ve Beceri Sınavı komisyon görevleri sisteme yerleşik olarak entegredir.
* **Matematiksel Optimizasyon ve Esnek Müdahale:** Ders, nöbet ve kelebek sınav gözetmen dağıtımı **Google OR-Tools (CP-SAT Solver)** kısıt programlama motoru ile çözülür; dağıtım öncesi **Ön Kontrol (Pre-flight Check)** ile imkânsız kısıtlar yakalanır, sonrasında idareciler canlı çakışma uyarıcısı eşliğinde sürükle-bırak ile manuel ince ayar yapabilir.
* **Tam Entegrasyon:** Bir öğretmene tam gün veya saatlik/yarım gün izin/sevk girildiğinde; o saatlerde boş geçecek dersler için ikame önerilir, nöbeti varsa yedek nöbetçi önerilir ve ay sonu ek ders puantajından mevzuata uygun kesinti/ilave otomatik hesaplanır.
* **MEB Mevzuatına Eksiksiz Uyum:** e-Okul/MEBBİS aktarımlarına, KBS şablonlarına, 101 (Gündüz) / 102 (Gece-Hafta Sonu/MAÖL) / DYK artırımlı ek ders kodlarına, Yüksek Lisans (%7) / Doktora (%20) artırımlarına, BTR/Rehber Öğretmen sabit 18 saat kuralına, rehberlik-kulüp çakışma kuralına, nöbet (max 3 saat), hazırlık-planlama (10'a 1), şeflik (Alan: 10s, Atölye: 6s), koordinatörlük ve maaş karşılığı (15/18/20 saat) kurallarına tam uyumludur.

## 2. Teknoloji Yığını (Tech Stack)

| Katman | Teknoloji | Seçim Nedeni |
| :--- | :--- | :--- |
| **Masaüstü Kabuğu** | **PyWebView / Electron** (veya yerel tarayıcı + sistem tepsisi) | Modern web arayüzünü yerel Pardus penceresi olarak çalıştırır, `.deb` çıktısı üretir. |
| **Arayüz (Frontend)** | **React + TypeScript + Vite + Tailwind CSS + Shadcn/UI** | Sürükle-bırak (DnD) ders programı, canlı çakışma uyarıları ve hızlı tablolar. |
| **Arka Uç (Backend)** | **Python 3.11+ & FastAPI** | Pardus'ta Python yerel olarak güçlüdür; FastAPI çok hızlıdır. |
| **Optimizasyon Motoru** | **Google OR-Tools (`ortools`)** | Ders, nöbet ve sınav dağıtımındaki karmaşık kısıtları saniyeler içinde çözer. |
| **Veritabanı** | **SQLite + SQLAlchemy (ORM) + Alembic** | Kurulum gerektirmez, tek dosya (`.db`) ile kolay yedeklenir ve dönemlik arşivlenir. |
| **Raporlama / Çıktı** | **WeasyPrint / ReportLab (PDF)** & **OpenPyXL (Excel)** | Siyah-beyaz yazıcı dostu resmi PDF çıktıları ve KBS uyumlu Excel şablonları. |

## 3. Proje Klasör Yapısı

```text
pardus-okul-yonetim/
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI giriş noktası
│   │   ├── database.py             # SQLite bağlantısı ve otomatik yedekleme servisi
│   │   ├── models/                 # SQLAlchemy veritabanı modelleri
│   │   ├── schemas/                # Pydantic veri doğrulama şemaları
│   │   ├── routers/                # API uç noktaları (ders, nobet, izin, ekders, mtal, sinav, kiosk, auth, terms)
│   │   ├── engines/
│   │   │   ├── timetable_solver.py # OR-Tools Ders, Atölye, Ön Kontrol & Kısmi Yeniden Dağıtım Motoru
│   │   │   ├── duty_solver.py      # OR-Tools Nöbet Dağıtım Motoru
│   │   │   ├── exam_solver.py      # Kelebek Sınav Oturma & Gözetmen Motoru
│   │   │   └── ekders_calc.py      # MEB & MTAL Ek Ders Hesaplama Motoru
│   │   └── exporters/
│   │       ├── pdf_exporter.py     # Çarşaf/El/Atölye Kapı Programı, Nöbet İmza & Toplu PDF
│   │       └── excel_exporter.py   # e-Okul/MEBBİS İçe Aktarım & KBS Excel Çıktıları
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/             # Ortak UI bileşenleri
│   │   ├── pages/
│   │   │   ├── Dashboard.tsx       # Günlük özet, izinli öğretmenler, boş ders ikame, nöbetçiler
│   │   │   ├── Definitions.tsx     # Okul, Dönem Arşiv, İkili Öğretim/Cuma Zil, Alan/Atölye, Öğretmen, Tatil
│   │   │   ├── Timetable.tsx       # Ön Kontrol, Ders Dağıtım, Senaryo Kıyaslama & Canlı Çakışma Uyarıcılı DnD Editör
│   │   │   ├── DutySchedule.tsx    # Nöbet Dağıtım & Rotasyon
│   │   │   ├── Leaves.tsx          # Tam Gün / Saatlik İzin-Sevk & Boş Ders İkame Yönetimi
│   │   │   ├── EkDers.tsx          # Aylık Puantaj, Şeflik, Koordinatörlük, YL/DR, BTR, Sınav Görevi & KBS
│   │   │   ├── Exams.tsx           # Kelebek Sınav & Gözetmen Dağıtımı
│   │   │   ├── IbeManagement.tsx   # MTAL İşletme, Öğrenci & Koordinatörlük Takibi
│   │   │   └── KioskBoard.tsx      # Öğretmenler Odası Dijital Pano (Tam Ekran)
│   │   └── services/api.ts         # Backend API istemcisi
│   └── package.json
├── packaging/
│   ├── pardus-deb/                 # .deb paketleme betikleri ve .desktop dosyası
├── AGENTS.md                       # Antigravity Orchestrator & Ajan Kuralları
└── README.md
```

## 4. Veritabanı Şeması (Temel ve İleri Modül Tabloları)

1. **`academic_terms` (Eğitim-Öğretim Yılı / Dönem Arşivi):** Dönem adı (örn. `2026-2027 1. Dönem`), `is_active`, `is_readonly` (arşivlenmiş dönemlerde değişiklik engellenir), başlangıç/bitiş tarihleri.
2. **`school_settings`**: Okul adı, okul türü (`Anadolu`, `MTAL`, `Ortaokul`, `İlkokul`), öğretim şekli (`Normal`, `İkili Öğretim - Sabahçı/Öğlenci`), kurum kodu, idareci bilgileri, günlük maksimum ders slotu (`12` veya yapılandırılabilir `14`'e kadar), gece/MAÖL saat sınırı, **zil saatleri tablosu (Pzt-Per ve Cuma günü ayrı öğle arası/zil saatleri)**, otomatik yedekleme hedef klasörü, mevzuat parametreleri (JSON).
3. **`departments` (Alanlar / Dallar — MTAL):** Alan adı, alan şefi `teacher_id`.
4. **`rooms` (Derslikler ve Atölyeler):** Oda adı, oda türü (`Normal`, `Atölye`, `Laboratuvar`, `Spor Salonu`), kapasite, `department_id`, kapalı saatler (JSON).
5. **`teachers`**: Ad soyad, TC Kimlik No, branş, kadro türü (`Genel Bilgi`, `Atölye/Lab`, `Sınıf`, `İdareci`, `BTR`, `Rehber Öğretmen`, `Ücretli`, `Başka Okuldan Görevli`), eğitim durumu (`Lisans`, `Yüksek Lisans %7`, `Doktora %20`), maaş karşılığı saat (`15/18/20`), max ek ders (`15/24`), şeflik türü (`Yok`, `Alan Şefi - 10s`, `Atölye Şefi - 6s`), koordinatörlük saati ve günleri, nöbet muafiyeti, sınıf rehberliği, kulüp/egzersiz/DYK bilgileri, kapalı saatler (JSON matris).
6. **`classes`**: Şube adı, seviye, devre (`Sabahçı`, `Öğlenci`, `Tam Gün`), `department_id`, sınıf öğretmeni ID, **günlük ders saati matrisi (`daily_hours_matrix` JSON — örn. bazı günler 8, bazı günler 10 veya 12 saat)**, staj/işletme günleri (JSON).
7. **`subjects`**: Ders adı, kısa kod, haftalık saat, varsayılan blok dağılımı, atölye/grup dersi mi, gereken oda türü.
8. **`assignments` & `assignment_teachers`**: Çoklu öğretmenli ve çoklu atölyeli grup ders atamaları.
9. **`timetable_scenarios` & `timetable_slots`**: Dönem ve senaryo bazlı (`Aktif`, `Taslak v2`) ders yerleşimleri, `is_locked` (pinli), `is_night_shift`.
10. **`duty_locations` & `duty_schedule`**: Nöbet yerleri ve haftalık/aylık rotasyonlu nöbet çizelgesi.
11. **`leaves` & `substitutions` (Tam Gün / Saatlik İzin-Sevk ve Boş Ders İkame):** `start_date`, `end_date`, **`start_period`, `end_period` (saatlik/yarım gün sevk desteği)**, izin türü ve boş kalan ders saatine atanan ikame öğretmen kayıtları.
12. **`calendar_events` (Resmi Tatil ve İş Takvimi):** Ara tatil, resmi tatil, kar tatili, idari izin günleri ve ek ders etki kuralı.
13. **`exam_commissions` (Sorumluluk ve MTAL Beceri Sınavları):** Öğretmenlerin görev aldığı sorumluluk veya 12. sınıf Beceri Sınavı komisyon kayıtları (sınav başına 5 saat ek ders).
14. **`ekders_monthly`**: Aylık 1-31 gün puantajı (`gunduz_101`, `gece_102`, `yl_dr_artirimli`, `dyk`, `egzersiz`, `koordinatorluk`, `seflik`, `nobet`, `ikame`, `rehberlik_kulup`, `sinav_gorevi`, `btr_rehber_sabit`), hazırlık-planlama ve ücretli öğretmen SGK dökümü.
15. **`ibe_businesses` & `ibe_placements` (MTAL İşletme/Staj):** İşletme bilgileri, öğrenci–işletme–koordinatör öğretmen eşleştirmeleri ve denetim günleri.
16. **`exams`, `exam_rooms`, `exam_seating`, `exam_proctors` (Kelebek Sınav):** Ortak sınav tanımları, karma oturma planları ve gözetmen atamaları.
17. **`users` & `audit_logs` (Yetkilendirme ve Denetim İzi):** Müdür, Müdür Yardımcısı, Alan/Atölye Şefi rolleri ve özellikle ek ders/program değişikliklerinin kim tarafından ne zaman yapıldığını tutan işlem günlüğü.

---

## 5. Antigravity ile Aşama Aşama Geliştirme Planı

### 🚀 FAZ 0: Kurulum ve İskelet Mimari
> **Antigravity Promptu (Faz 0):**
> "Pardus üzerinde çalışacak, Anadolu ve Meslek Liseleri (MTAL) ile uyumlu 'Pardus Okul Yönetim Sistemi (POYS)' projesi için temel klasör yapısını oluştur. `backend/` klasöründe Python FastAPI, SQLAlchemy (SQLite) ve CORS ayarları yapılmış bir temel API kur. `frontend/` klasöründe Vite + React + TypeScript + Tailwind CSS projesi oluştur. Sol tarafta Türkçe navigasyon menüsü (Ana Sayfa, Tanımlamalar, Ders Dağıtım, Nöbet Dağıtım, İzin/Rapor, Ek Ders, Sınavlar, İşletme/İBE, Dijital Pano, Ayarlar) ve üst barda aktif Eğitim-Öğretim Dönemi seçicisi olan modern bir dashboard iskeleti tasarla. Backend'de `/api/health` endpoint'ini oluştur ve frontend ana sayfasında bağlantı durumunu göster."

### 📋 FAZ 1: Temel Tanımlamalar, Dönem Arşivleme, İkili Öğretim ve MTAL Yapısı
> **Antigravity Promptu (Faz 1):**
> "Veritabanı modellerini (`AcademicTerm`, `SchoolSettings`, `Department`, `Room`, `Teacher`, `ClassRoom`, `Subject`, `Assignment`, `AssignmentTeacher`, `CalendarEvent`) SQLAlchemy ile oluştur ve CRUD API'lerini yaz:
> 1. **Dönem Yönetimi ve Arşivleme:** Yeni döneme geçerken önceki dönemdeki öğretmen, sınıf, atölye ve ders tanımlamalarını tek tıkla kopyalama; eski dönemi salt-okunur (`is_readonly`) arşivleme.
> 2. **Okul Ayarları, İkili Öğretim ve Zil Saatleri:** Okul türü, Normal/İkili Öğretim (Sabahçı/Öğlenci) seçimi, günlük maksimum ders slotu (12 veya 14'e kadar yapılandırılabilir), gece/MAÖL başlangıç saati, **Pazartesi-Perşembe ve Cuma günü için ayrı zil/öğle arası saatleri** ve resmi tatil/kar tatili takvimi.
> 3. **Alanlar ve Atölyeler:** Alan/Dal tanımları ve atölye/laboratuvar listesi.
> 4. **Öğretmenler:** Kadro türü (`Genel Bilgi`, `Atölye/Lab`, `Sınıf`, `İdareci`, `BTR`, `Rehber Öğretmen`, `Ücretli`, `Başka Okuldan Görevli`), Eğitim Durumu (`Lisans`, `Yüksek Lisans %7`, `Doktora %20`), Şeflik (`Yok`, `Alan Şefi - 10s`, `Atölye Şefi - 6s`), Koordinatörlük, DYK/Egzersiz/Kulüp bilgileri, nöbet muafiyeti ve tıklanabilir 'Kapalı Gün-Saat Matrisi'.
> 5. **Sınıflar ve Ders Atamaları:** Sabahçı/Öğlenci devresi, **sınıf ve gün bazlı ders saati matrisi (bazı sınıfların bazı günler 12 saat ders görmesini destekleyen yapı)**, 12. sınıflar için İBE/Staj günleri, atölye grup bölünmeleri (çoklu öğretmen ve çoklu atölye ataması) + e-Okul/MEBBİS Excel (.xlsx) toplu içe aktarım."

### 🧩 FAZ 2: Ön Kontrol, Ders & Atölye Dağıtım Motoru ve Canlı Çakışma Uyarıcısı
> **Antigravity Promptu (Faz 2):**
> "Backend'de `ortools.sat.python.cp_model` kullanarak `timetable_solver.py` modülünü yaz:
> 1. **Dağıtım Öncesi Ön Kontrol (Pre-flight Check):** Çözücü çalışmadan önce imkânsız kısıtları yakala (bir öğretmenin toplam ders saatinin açık slotlarını aşması, bir sınıfın ders yükünün kendi `daily_hours_matrix` kapasitesini aşması, bir atölyenin haftalık kapasitesinin aşılması, çakışan kilitli dersler) ve kullanıcıya net, Türkçe hata/uyarı listesi dön.
> 2. **Optimizasyon:** Tüm sert kısıtları (öğretmen/sınıf/atölye çakışması, çoklu öğretmenli grup derslerinin eşzamanlı yerleşimi, sınıf/gün bazlı 12 saate kadar esnek ders limitleri, 12. sınıf staj günleri, ikili öğretim devre ayrımı, uzun blok bütünlüğü, kapalı saatler, kilitli dersler) ve yumuşak kısıtları (boş saatleri azaltma) uygula.
> 3. **Senaryo Kıyaslama ve Kısmi Yeniden Dağıtım:** Mevcut çalışan programı bozmadan 'Taslak v2' oluşturup, sadece değişen/yeni eklenen dersleri minimum değişiklikle yerleştir ve fark raporu üret.
> 4. **Frontend Sürükle-Bırak (DnD) ve Canlı Çakışma Uyarıcısı:** Sınıf, Öğretmen ve Atölye/Derslik görünümleri yap. İdareci bir dersi sürüklerken anlık olarak 'Bu atölye o saatte dolu', 'Öğretmenin boş günü bozuluyor', 'Sınıfın o günkü ders limiti aşılıyor' veya 'Staj gününe denk geliyor' şeklinde canlı uyarı ver; istenen dersleri sağ tıkla kilitleme (pinleme) özelliği ekle."

### 🛡️ FAZ 3: Adaletli Nöbet Dağıtım ve Rotasyon Modülü
> **Antigravity Promptu (Faz 3):**
> "Backend'de ders programını ve öğretmen koordinatörlük günlerini okuyarak çalışan `duty_solver.py` modülünü geliştir. Nöbet muafiyeti olmayan her öğretmene okulda dersi olduğu (ikili öğretimde kendi devresine uygun) ve tam gün işletme koordinatörlüğü olmadığı güne nöbet dağıtsın. 'Aylık/Haftalık Rotasyon' fonksiyonu ekle. Frontend'de Nöbet Yerleri tanımı, Nöbet Programı matrisi ve tek tıkla dağıtım/rotasyon ekranını oluştur."

### 🏥 FAZ 4: Tam Gün / Saatlik İzin-Sevk ve Boş Ders İkame Otomasyonu
> **Antigravity Promptu (Faz 4):**
> "Backend'de `leaves` ve `substitutions` API'lerini oluştur. Hem tam gün izin/rapor hem de **saatlik/yarım gün izin ve sevkleri** (örn. sadece ilk 2 saat veya son 3 saat) destekle. Belirli bir tarih seçildiğinde o gün izinli/sevkli öğretmenleri, yalnızca etkilenen saatlerde boş geçecek derslerini (grup dersi ise hangi grubun boşta kaldığını belirterek), koordinatörlük görevini ve nöbet yerini listeleyen `/api/daily-status?date=YYYY-MM-DD` endpoint'ini yaz.
> **Boş Ders Doldurma (İkame):** Boşalan her ders saati için o saatte boşta olan branşdaşları, nöbetçi öğretmenleri veya ek ders limitini doldurmamış personeli öncelik sırasına göre öner. Seçilen öğretmeni ikame olarak kaydet ve bu saati ay sonu ek ders puantajına otomatik yansıt."

### 💰 FAZ 5: MEB & MTAL Mevzuatına Tam Uyumlu Ek Ders Hesaplama Motoru
> **Antigravity Promptu (Faz 5):**
> "Backend'de `ekders_calc.py` modülünü MEB ve MTAL mevzuatının tüm ince kurallarıyla eksiksiz yaz ve `pytest` birim testleriyle doğrula:
> * Kadro türüne göre maaş karşılığı (15/18/20) ve ek ders üst sınırı (15/24) kurallarını uygula,
> * **Yüksek Lisans (%7) ve Doktora (%20) Artırımı:** Yalnızca *fiilen girilen* ders saatlerine uygula; nöbet, hazırlık-planlama (10'a 1), koordinatörlük ve şeflik saatlerine **uygulama**,
> * **Saatlik / Yarım Gün İzin-Sevk Kesintisi:** Tüm günü kesmek yerine yalnızca izinli/sevkli olunan ders saatlerini düş,
> * **Rehberlik / Kulüp Çakışma Kuralı:** Hem sınıf rehberliği hem kulüp danışmanlığı alan öğretmene ikisi için toplam 4 değil, yalnızca **2 saat** ek ders hesapla,
> * **BTR ve Rehber Öğretmen:** Ders programından bağımsız sabit **18 saat** haftalık ek ders puantajı uygula,
> * **Sorumluluk ve MTAL Beceri Sınavları:** `exam_commissions` tablosundan gelen komisyon görevlerini (sınav başına 5 saat) ilgili ayın ek dersine işle,
> * **Alan Şefliği (10s)**, **Atölye Şefliği (6s)**, **Koordinatörlük**, **DYK (artırımlı)**, **Egzersiz**, **İkame (Boş Ders)** ve **Nöbet (max 3s)** kalemlerini ayrı hesapla; hazırlık-planlama (10'a 1) hesabını şeflik ve koordinatörlük hariç sadece fiilen okutulan derslerden yap,
> * 101 (Gündüz) ve 102 (Gece/MAÖL — örn. 12 saatlik günlerde 18.00 sonrasına sarkan dersler dahil) kodlarını ayır; **Ücretli Öğretmenler** için ayrı SGK gün/saat ve puantaj dökümü üret,
> * `calendar_events` resmi tatil/kar tatili kurallarını uygula ve hücre bazlı elle düzeltmeye (override) izin ver.
> Frontend'de Excel benzeri Aylık Ek Ders Puantaj ekranı yap."

### 📄 FAZ 6: Kağıt Dostu Resmi Çıktılar, Kişiye Özel Toplu PDF, KBS Köprüsü ve Otomatik Yedekleme
> **Antigravity Promptu (Faz 6):**
> "Backend'de siyah-beyaz okul yazıcılarına uygun yüksek kontrastlı PDF (DejaVu Sans Türkçe font destekli) ve Excel (OpenPyXL) dışa aktarım servislerini yaz:
> 1. **Okul Çarşaf Programı** (A3 tek sayfa veya A4 bölünmüş),
> 2. **Öğretmen El Programları** (kağıt tasarrufu için tek A4'e 2 veya 4 öğretmen sığdırma seçeneğiyle),
> 3. **Sınıf ve Atölye/Laboratuvar Kapı Programları** (her atölye, bilgisayar laboratuvarı ve spor salonu için ayrı haftalık çizelge),
> 4. **Haftalık/Aylık Nöbet Çizelgesi ve Günlük Nöbet İmza Çizelgesi** (PDF),
> 5. **Aylık Ek Ders Puantaj Çizelgesi** (Kadrolu ve Ücretli ayrı PDF/Excel) + **KBS Veri Aktarım Excel Şablonu**,
> 6. **Kişiye Özel Toplu PDF Paketi:** Tek tıkla her öğretmenin kendi ders programını, nöbet yerini ve aylık ek ders özetini `Ad_Soyad.pdf` şeklinde ZIP olarak indir.
> 7. **Otomatik Güvenli Yedekleme:** Her yeni ders dağıtımı ve ek ders kesinleştirme öncesinde SQLite veritabanını tarih damgalı olarak yerel yedekleme klasörüne (veya Ayarlar'dan seçilen USB belleğe) otomatik yedekle; Ayarlar sayfasında tek tıkla manuel yedek alma ve yedekten geri yükleme ekle."

### 🐧 FAZ 7: Pardus Masaüstü Paketleme (.deb / AppImage)
> **Antigravity Promptu (Faz 7):**
> "Projeyi Pardus (Debian x86_64) üzerinde Python kurulumuyla uğraştırmadan çift tıklamayla veya terminalden tek komutla kurulabilir hale getir: FastAPI'nin `frontend/dist` klasörünü statik sunmasını sağla, `launcher.py` masaüstü başlatıcısını yaz ve `packaging/pardus-deb/build_deb.sh` betiği ile `poys_1.0.0_amd64.deb` paketini üret."

---

### 🦋 FAZ 8: Kelebek Sınav Sistemi ve Gözetmen Dağıtımı
> **Antigravity Promptu (Faz 8):**
> "Backend'de `exam_solver.py` modülünü geliştir. Farklı sınıf seviyelerindeki öğrencileri (e-Okul öğrenci listesinden Excel ile alınan) aynı sınava girenler yan yana gelmeyecek şekilde salonlara dağıtan **Kelebek Oturma Planı** algoritmasını yaz. Mevcut ders programını okuyarak sınav saatinde dersi olan/boş olan öğretmenlere adil **Gözetmen Dağıtımı** yap. Salon kapı listesi, oturma krokisi ve yoklama tutanağı PDF çıktıları üret. Frontend'de 'Sınavlar' sayfasını oluştur."

### 🏭 FAZ 9: MTAL Koordinatörlük ve İşletme (İBE) Yönetim Modülü
> **Antigravity Promptu (Faz 9):**
> "Backend'de `ibe_businesses` ve `ibe_placements` CRUD API'lerini yaz. İşletme bilgileri, öğrenci–işletme–koordinatör öğretmen eşleştirmeleri ve haftalık denetim günlerini yönet. Koordinatörlük denetim günlerinin öğretmenin ders programıyla çakışmadığını doğrula. Aylık Koordinatörlük Görev Formu ve İşletme Devam Çizelgesi PDF çıktılarını ekle. Frontend'de 'İşletme/İBE' sayfasını oluştur."

### 📺 FAZ 10: Öğretmenler Odası Dijital Pano (Kiosk) ve Rol/Denetim İzi
> **Antigravity Promptu (Faz 10):**
> "1. **Öğretmenler Odası Dijital Pano (`/kiosk`):** Okul içi yerel ağdaki herhangi bir monitörden tam ekran açılabilen, otomatik yenilenen sade bir pano ekranı yap; o günün nöbetçilerini, izinli/sevkli öğretmenleri, boş ders ikame görevlendirmelerini, zil saatlerini (Cuma günü dahil) ve idari duyuruları anlık göstersin.
> 2. **Rol Tabanlı Yetkilendirme ve Denetim İzi:** Yerel kullanıcı girişi (Müdür, Müdür Yardımcısı, Alan/Atölye Şefi) ekle. Özellikle Ek Ders puantajı, İzin/Rapor ve Ders Programı üzerinde yapılan tüm değişiklikleri `audit_logs` tablosuna (kullanıcı, tarih/saat, eski değer, yeni değer) kaydet ve Ayarlar sayfasında 'İşlem Günlüğü' sekmesinde listele."

---

## 6. Antigravity ile Çalışırken Altın Kurallar

1. **Faz Faz İlerleyin:** Her fazın sonunda `pytest` ve `npm run build` doğrulamasını yaptırmadan sonraki faza geçmeyin.
2. **Gerçekçi MTAL Örnek Verisi (Seed Data):** Faz 1 bittiğinde Bilişim ve Elektrik alanları, 12 saatlik yoğun atölye günleri, atölye grup bölünmeleri, 12. sınıf staj günleri, şefler, BTR/Rehber öğretmen, Yüksek Lisanslı öğretmen ve ücretli öğretmen içeren bir `seed_data.py` oluşturun.
3. **AGENTS.md Senkronizasyonu:** Proje kök dizinindeki `AGENTS.md` dosyasını Orchestrator'a referans vererek ajanların klasör sınırlarına ve MEB/MTAL kırmızı çizgilerine uymasını sağlayın.