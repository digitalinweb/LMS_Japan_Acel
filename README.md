# LMS Bahasa Jepang Acel Chanel

Monorepo untuk **LMS Bahasa Jepang Acel Chanel** — platform pembelajaran berbasis web untuk **Hiragana**, **Katakana**, dan **Tokutei Ginou 2 (特定技能2号)** bidang konstruksi (**Kenchiku / 建築** & **Doboku / 土木**), lengkap dengan bank soal dan ujian berbasis timer server.

## Struktur Repositori

```text
LMS_Japan_Acel/
├── backend/              # REST API (Node.js + Express + TypeScript + PostgreSQL)
├── devops/               # Docker Compose, Dockerfile, Nginx reverse proxy, & backup scripts
├── docs/                 # Dokumentasi produk, arsitektur, skema DB, dan kontrak API
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   └── API_CONTRACT.md   # Panduan integrasi lengkap untuk tim Frontend
└── frontend/             # Scaffold minimal React + Vite + TypeScript (UI belum diimplementasikan)
```

> **Catatan Tim Frontend:** Folder `frontend/` sengaja hanya berisi *scaffold* minimal React + Vite + TypeScript karena desain UI/UX masih berlangsung. Dokumentasi integrasi tersedia di [docs/API_CONTRACT.md](docs/API_CONTRACT.md) dan Swagger UI interaktif di `http://localhost:4000/api/docs`.

## Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| Backend API | Node.js, Express 4, TypeScript, Zod, ExcelJS, Swagger UI |
| Database | PostgreSQL 16 (`pg`), dengan dukungan mode *embedded* `@electric-sql/pglite` untuk *local dev/testing* tanpa Docker |
| Autentikasi & Keamanan | Cookie `httpOnly` berisi signed JWT, `bcryptjs`, `helmet`, `express-rate-limit` |
| DevOps | Docker Compose (dev & prod), Nginx reverse proxy, skrip backup harian (`pg_dump`) |
| Frontend Scaffold | React 19, Vite 6, TypeScript (dengan dev proxy `/api` & `/uploads` ke backend) |

## Quick Start (Pengembangan Lokal)

### 1. Jalankan Database PostgreSQL

**Opsi A — Menggunakan Docker (Direkomendasikan):**
```bash
docker compose -f devops/docker-compose.yml up -d postgres
```

**Opsi B — Tanpa Docker (Embedded PGlite):**
Ubah `DATABASE_URL` di `backend/.env` menjadi:
```env
DATABASE_URL=pglite://./data/pglite
```

### 2. Setup & Jalankan Backend

```bash
cd backend
cp .env.example .env
npm install
npm run db:setup     # Menjalankan migrasi skema + seed data awal + seed soal PDF sampel
npm run db:seed-pdfs # Hanya mengimpor soal dari GAKKA & JITSUGI PDF (idempoten)
npm run dev          # Server berjalan di http://localhost:4000
```

Akses penting setelah backend berjalan:
- **Health Check:** `http://localhost:4000/api/health`
- **Swagger UI (Interaktif):** `http://localhost:4000/api/docs`
- **OpenAPI 3.0 JSON:** `http://localhost:4000/api/openapi.json`

### 3. Jalankan Frontend Scaffold (Opsional)

```bash
cd frontend
cp .env.example .env
npm install
npm run dev          # Berjalan di http://localhost:5173 (proxy /api -> localhost:4000)
```

## Akun Demo (Hasil Seeding)

| Role | Email | Password | Status / Paket | Tujuan Pengujian FE & QA |
| :--- | :--- | :--- | :--- | :--- |
| Admin | `admin@acelchanel.id` | `Admin123!` | Aktif — Akses Penuh | Dashboard Admin & seluruh modul |
| Siswa | `siswa@acelchanel.id` | `Siswa123!` | Aktif — Paket Lengkap (+1 thn) | Semua modul terbuka + riwayat ujian Kenchiku (skor 72, Lulus) |
| Siswa | `kana@acelchanel.id` | `Siswa123!` | Aktif — Paket Kana (+1 thn) | Hiragana/Katakana terbuka, TG2 terkunci (`403`) |
| Siswa | `tg2@acelchanel.id` | `Siswa123!` | Aktif — Paket TG2 (+1 thn) | Kana terkunci, TG2 terbuka + 2 riwayat ujian (Kenchiku 80, Doboku 58) |
| Siswa | `siti@acelchanel.id` | `Siswa123!` | Aktif — Paket Lengkap (+1 thn) | Semua modul terbuka + riwayat ujian Doboku (skor 88, Lulus) |
| Siswa | `expired@acelchanel.id` | `Siswa123!` | Aktif — Paket Lengkap (Kadaluarsa) | Uji semua modul terkunci karena `expired_at` lewat |
| Siswa | `nonaktif@acelchanel.id` | `Siswa123!` | Nonaktif (`is_active: false`) | Uji respons error login `403 ACCOUNT_DISABLED` |

## Dokumentasi Lengkap

- [docs/PRD.md](docs/PRD.md) — Spesifikasi kebutuhan produk & resolusi pertanyaan terbuka.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Arsitektur sistem, autentikasi, otorisasi modul, & mesin ujian.
- [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) — ERD & detail 13 tabel PostgreSQL.
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — Kontrak endpoint REST API, tipe TypeScript, contoh `fetch`/Axios, dan kode error untuk tim Frontend.
- [devops/README.md](devops/README.md) — Panduan operasional Docker, deployment produksi, & penjadwalan backup harian.

## Pengujian Backend

```bash
cd backend
npm test
npm run typecheck
npm run build
```
