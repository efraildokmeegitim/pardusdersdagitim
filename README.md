<div align="center">

<img src="frontend/public/pars-icon.png" alt="PARS Simgesi" width="112" height="112" />

# PARS — Pardus Akıllı Okul Yönetim Sistemi

**İlkokul, Ortaokul, Anadolu Lisesi ve Mesleki & Teknik Anadolu Liseleri (MTAL / MESEM) için %100 Çevrimdışı, Çok Kullanıcılı ve OR-Tools Destekli Yerel Okul Yönetim Platformu**

![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript%20%2B%20Vite-61DAFB?logo=react&logoColor=black)
![OR-Tools](https://img.shields.io/badge/Google%20OR--Tools-CP--SAT%20Motoru-4285F4)
![SQLite](https://img.shields.io/badge/SQLite-WAL%20Çoklu%20Erişim-003B57?logo=sqlite&logoColor=white)
![Offline](https://img.shields.io/badge/Çevrimdışı-%25100%20Yerel-2E7D32)
![Tests](https://img.shields.io/badge/Pytest-49%20Test%20Geçti-brightgreen)
![Geliştirici](https://img.shields.io/badge/Geliştirici-Efrail%20D%C3%96KME-0F766E)

</div>

---

## 🎯 Neden PARS?

**PARS**, internet bağlantısına veya bulut sunucularına bağımlı kalmadan **Pardus (Debian/Linux)** ve okul içi yerel ağlarda çalışmak üzere tasarlanmıştır:

- **%100 Çevrimdışı & KVKK Dostu:** Harici CDN, bulut API veya internet bağlantısı gerektirmez; tüm fontlar (`Inter`, `Plus Jakarta Sans`, `DejaVu Sans`), kütüphaneler ve okul verileri yerel makinede saklanır.
- **Çoklu İdareci Erişimi (SQLite WAL):** Müdür ve müdür yardımcıları kendi bilgisayarlarından aynı okul ağı üzerinden (`http://<SUNUCU-IP>:8000`) eşzamanlı çalışabilir.
- **MEB & MTAL Mevzuatına Tam Uyum:** Maaş karşılığı (`15/18/20`), ek ders üst sınırları (`15/24`), şeflik (`10/6`), hazırlık ve planlama (`10'a 1`), İBE/staj günleri, grup bölünmeli atölye dersleri ve seminer dönemi (`15 saat`) tek merkezden yönetilir.
- **Google OR-Tools CP-SAT Optimizasyonu:** Ders/atölye dağıtımı, nöbet rotasyonu, kelebek ortak sınav oturma planı ve sorumluluk sınavı takvimi matematiksel kısıt çözücü ile çakışmasız üretilir.

---

## ✨ Modüller ve Özellikler

| Modül | Öne Çıkan Yetenekler |
| :--- | :--- |
| **Akıllı Yönetim Kokpiti & `Ctrl+K` Arama** | Bina geçiş analizi, MEB ders yükü sınır denetimi, **Anlık Boş Öğretmen & Nöbetçi Bulucu** (en az yüklü öğretmeni önerir) ve `Ctrl+K` ile öğretmen/şube/derslik/ders genel araması |
| **Dönem, Zil & Tatil Takvimi** | Çoklu eğitim-öğretim dönemi klonlama, dönem içi program sürümleri, **7 gün ayrı zil saatleri** (`Pzt–Paz`), otomatik **Türkiye resmi/dini tatil yükleme** ve **Seminer Dönemi (günde 3s / haftada 15s)** desteği |
| **Çoklu Bina / Blok & MTAL Atölyeleri** | `Ana Bina`, `A/B Blok Atölye` gibi bina tanımları; derslik, şube ve nöbet yerlerini binalara bağlayarak akıllı dağıtım |
| **OR-Tools Ders & Atölye Dağıtımı** | MTAL grup bölünmeli atölye eşzamanlaması, İBE/staj günü koruması, **ardışık bina geçiş minimizasyonu**, canlı sürükle-bırak çakışma kontrolü, kilitleme ve sürüm kıyaslama |
| **İnteraktif Nöbet Dağıtımı & Rotasyon** | Bina uyumlu adaletli dağıtım, haftalık rotasyon, **hücreye tıklayarak akıllı nöbetçi seçici**, kart/yer üzerinde **yerinde düzenleme (`PUT`)**, sürükle-bırak taşıma ve imza çizelgesi PDF |
| **MEB / MTAL Ek Ders Puantaj Motoru** | `101 Gündüz` / `102 Gece`, hazırlık-planlama, alan/atölye şefliği, koordinatörlük, nöbet, rehberlik/kulüp, YL (%7) / DR (%20) fiilî ders artışı, BTR/Rehber sabit 18s, Seminer 15s, DYK/MAÖL/Egzersiz ve **KBS Excel/PDF** çıktıları |
| **İzin, Rapor & İkame Görevlendirme** | Tam gün ve saatlik izin takibi, ders saatine göre boşta olan öğretmen önerisi ve ikame ek ders aktarımı |
| **Kelebek & Sorumluluk Sınavları** | Farklı sınıf düzeylerini karıştıran **Kelebek** oturma planı + gözetmen dağıtımı; **OR-Tools Sorumluluk Sınavı** (ortak öğrenci ve komisyon öğretmeni çakışmasız takvim, PDF ve Ek Ders'e aktarım) |
| **DYK, Açık Lise (MAÖL) & Egzersiz** | Kurs grubu tanımlama, haftalık/saatlik çakışma kontrolü, egzersiz 6 saat üst sınırı ve kurs puantaj PDF'i |
| **İşletme / İBE & Dijital Pano (Kiosk)** | Öğrenci–işletme–koordinatör eşleştirmesi ve çakışma kontrolü; öğretmenler odası için tam ekran canlı ders/nöbet/duyuru panosu |
| **Okul Zili & Bilsa PDF İçe Aktarım** | Günlük zil profilleri/anons takibi, **Bilsa / Progmatic** PDF çıktılarından tek komutla okul verisi aktarımı ve atomik yedekleme/geri yükleme |

---

## 🏗️ Sistem Mimarisi

```mermaid
flowchart LR
    U1["İdareci Tarayıcıları\n(Yerel Ağ / LAN)"] --> API
    U2["Öğretmenler Odası\nDijital Pano (Kiosk)"] --> API

    subgraph PARS["PARS Yerel Sunucu (Çevrimdışı)"]
        API["FastAPI REST API\n& Statik React UI"]
        ENG["Saf İş Mantığı Motorları\n• OR-Tools CP-SAT (Ders, Nöbet, Sınav)\n• MEB / MTAL Ek Ders Motoru"]
        EXP["Yerel Rapor Üretici\n• ReportLab PDF (DejaVu Sans)\n• OpenPyXL Excel / KBS"]
        DB[("SQLite Veritabanı\n(WAL Modu · busy_timeout=5000)")]
    end

    API --> ENG
    API --> EXP
    API <--> DB
```

---

## 🚀 Kurulum ve Başlatma

### Gereksinimler
- **Python 3.11+** (`venv` ile)
- **Node.js 20+** ve `npm`
- **Sistem paketleri (Pardus / Debian):** `fonts-dejavu-core` (PDF Türkçe karakterler için), isteğe bağlı `poppler-utils` (`pdftotext` ile Bilsa PDF aktarımı için)

### 1. Kurulum (İlk Sefer)

```bash
# Backend sanal ortamı ve bağımlılıklar
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Frontend üretim derlemesi (backend tarafından sunulur)
cd ../frontend
npm install
npm run build
```

### 2. Uygulamayı Çalıştırma

- **Yerel Bilgisayarda Tek Komutla:**
  ```bash
  cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
  ```
  Tarayıcıdan **`http://127.0.0.1:8000`** adresini açın.

- **Okul Yerel Ağında (Çoklu İdareci Erişimi):**
  ```bash
  cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
  ```
  Aynı ağdaki diğer bilgisayarlar `http://<SUNUCU-IP-ADRESI>:8000` üzerinden bağlanabilir.

- **Masaüstü Başlatıcı (Otomatik Port & Tarayıcı):**
  ```bash
  backend/.venv/bin/python packaging/launcher.py
  ```

### 3. Geliştirme ve Testler

```bash
# Tüm backend ve motor birim testleri (45 test)
cd backend && .venv/bin/pytest -v

# Frontend TypeScript kontrolü ve üretim derlemesi
cd frontend && npm run build
```

---

## 📁 Proje Yapısı

```text
pardusdersdagitim/
├── backend/
│   ├── app/
│   │   ├── engines/        # Saf OR-Tools CP-SAT & MEB Ek Ders motorları
│   │   ├── exporters/      # ReportLab PDF & OpenPyXL Excel/KBS üreticileri
│   │   ├── importers/      # Excel & Bilsa/Progmatic PDF içe aktarıcılar
│   │   ├── models/         # SQLAlchemy ORM modelleri (SQLite WAL)
│   │   ├── routers/        # FastAPI uç noktaları
│   │   ├── schemas/        # Pydantic doğrulama şemaları
│   │   └── services/       # Tatil takvimi, denetim günlüğü ve yedekleme
│   └── tests/              # Pytest birim ve entegrasyon testleri
├── frontend/
│   └── src/
│       ├── components/     # Modüler arayüz bileşenleri & Ctrl+K paleti
│       ├── pages/          # Sayfa görünümleri (Kokpit, Dağıtım, Nöbet, Ek Ders...)
│       ├── services/       # Merkezi API istemcisi (api.ts)
│       └── types/          # Backend ile senkron TypeScript tipleri
└── packaging/              # Pardus .deb ve masaüstü başlatıcı (launcher.py)
```

---

## 👤 Geliştirici

**Efrail DÖKME** tarafından Pardus ve MEB/MTAL okulları için geliştirilmiştir.
- E-posta: `efraildokmeegitim@gmail.com`
