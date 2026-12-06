# 🤖 POYS — Antigravity Orchestrator & Ajan Kuralları

Bu dosya, **Pardus Okul Yönetim Sistemi (POYS)** projesinde görev alan tüm Antigravity ajanlarının yetki sınırlarını, mimari kırmızı çizgilerini ve doğrulama kurallarını belirler. Görev dağılımını **Orchestrator** dinamik olarak yapar; ancak her ajan aşağıdaki sınırlara uymak zorundadır.

---

## 1. Klasör Sahipliği ve İzolasyon

Paralel çalışan ajanların dosya çakışması (merge conflict) yaşamaması için etki alanları kesin olarak ayrılmıştır:

* **Backend & Veritabanı (`backend/app/models/`, `backend/app/schemas/`, `backend/app/routers/`):**
  * SQLite + SQLAlchemy ORM ve FastAPI uç noktaları buradadır.
  * Frontend dosyalarına dokunulmaz.
* **Optimizasyon & Mevzuat Motorları (`backend/app/engines/`):**
  * `timetable_solver.py` (OR-Tools Ders/Atölye), `duty_solver.py` (OR-Tools Nöbet) ve `ekders_calc.py` (MEB/MTAL Ek Ders) tamamen saf iş mantığı (pure business logic) olarak yazılır.
  * HTTP/FastAPI bağımlılığı içermez; doğrudan birim testlerle (`pytest`) test edilebilir olmalıdır.
* **Raporlama (`backend/app/exporters/`):**
  * PDF (WeasyPrint/ReportLab) ve Excel (OpenPyXL) çıktıları buradan üretilir. Tüm çıktılar `UTF-8` ve Türkçe karakter (DejaVu Sans) destekli olmalıdır.
* **Arayüz (`frontend/src/`):**
  * React + TypeScript + Vite + Tailwind CSS.
  * Tüm veri iletişimi yalnızca `frontend/src/services/api.ts` üzerinden yapılır; bileşenler içine doğrudan `fetch`/`axios` çağrısı gömülmez.
* **Paketleme (`packaging/`):**
  * Pardus `.deb` ve masaüstü başlatıcı (`launcher.py`) betikleri yalnızca Faz 7'de düzenlenir.

---

## 2. Mimari Kırmızı Çizgiler (Asla İhlal Edilmez)

1. **Çevrimdışı (Offline) Çalışma:** Hiçbir harici CDN, bulut API veya internet gerektiren font/kütüphane kullanılmaz. Tüm bağımlılıklar yerel olarak paketlenir.
2. **Yerel Ağ Çoklu Kullanıcı ve SQLite WAL Modu:** Birden fazla müdür yardımcısının aynı okul ağından eşzamanlı erişebilmesi için SQLite bağlantıları `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;` ve `PRAGMA busy_timeout=5000;` ile yapılandırılır.
3. **Mevzuat Parametrikliği:** Maaş karşılığı (`15/18/20`), ek ders üst sınırı (`15/24`), şeflik (`10/6`), nöbet sınırı (`3`) ve 101/102 saat sınırları koda sabit (hardcoded) gömülmez; `school_settings` tablosundan okunur.
4. **MTAL Grup ve Staj Kuralları:**
   * Grup bölünmesi olan atölye derslerinde tüm öğretmenler ve atölyeler eşzamanlı atanır.
   * 12. sınıf staj günlerine (İBE) okul dersi, tam gün koordinatörlük günlerine okul nöbeti yazılmaz.
   * Şeflik ve koordinatörlük saatlerinden **Hazırlık ve Planlama (10'a 1)** hesaplanmaz.
5. **Tek Kaynaklı Şema:** Veritabanı şeması değiştiğinde ilgili Pydantic şeması (`schemas/`) ve Frontend TypeScript tipi (`frontend/src/types/`) aynı faz içinde senkronize edilir.
6. **Yerel Format:** Tüm arayüz metinleri Türkçe, tarih formatı `GG.AA.YYYY` (API içinde ISO `YYYY-MM-DD`) olmalıdır.

---

## 3. Faz Kapanış ve Doğrulama Kapısı (Definition of Done)

Orchestrator bir fazı tamamlandı olarak işaretlemeden önce şu kontroller geçmelidir:

* **Backend:** `pytest` ile ilgili fazın birim testleri %100 geçmeli (özellikle `engines/` modülleri için zorunludur).
* **Frontend:** `npm run build` (TypeScript derlemesi) sıfır hata ile tamamlanmalıdır.
* **Entegrasyon:** Değiştirilen API uç noktaları `/api/health` ve ilgili CRUD/hesaplama çağrılarıyla doğrulanmalıdır.
* **Kapsam Korunması:** Mevcut fazın dışındaki gelecek fazlara ait yarım kod (placeholder/TODO) bırakılmaz.
