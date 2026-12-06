# Pardus Okul Yönetim Sistemi (POYS)

Pardus (Debian tabanlı Linux) üzerinde tamamen çevrimdışı çalışabilen; İlkokul, Ortaokul, Anadolu Lisesi ve Mesleki ve Teknik Anadolu Liseleri (MTAL / MESEM) için geliştirilen yerel okul yönetim uygulaması.

## Mimari

- **Backend:** Python 3.11+, FastAPI, SQLAlchemy ORM, SQLite (`WAL` modu ile çoklu idareci eşzamanlı erişimi)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4 (harici CDN yok, tüm font ve varlıklar yerel)

## Geliştirme Kurulumu

### 1. Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Okul içi yerel ağdan diğer müdür yardımcısı bilgisayarlarının erişebilmesi için sunucuyu `--host 0.0.0.0` ile başlatabilirsiniz:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Testleri çalıştırmak için:

```bash
cd backend
.venv/bin/pytest -v
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Üretim derlemesi için:

```bash
cd frontend
npm run build
```
