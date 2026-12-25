# Arsitektur Sistem — LMS Bahasa Jepang Acel Chanel

## 1. Diagram Arsitektur

```mermaid
flowchart LR
    FE["Frontend SPA (React + Vite)"] --> PROXY["Vite Dev Proxy / Nginx Reverse Proxy"]
    PROXY --> API["Backend API (Node.js + Express + TypeScript)"]
    API --> DB["PostgreSQL 16 (atau PGlite Embedded)"]
    API --> STORE["Local Media Storage (/uploads)"]
    CRON["Backup Job (Cron / Task Scheduler)"] --> DB
```

## 2. Komponen Utama

### 2.1 Backend API (`backend/`)
Struktur modular berbasis layer:
- `src/config/env.ts` — Parsing & validasi environment variables (`DATABASE_URL`, `JWT_SECRET`, `COOKIE_NAME`, `CORS_ORIGIN`, dll.).
- `src/db/` — Adapter database terpadu (`client.ts`), skema SQL (`schema.sql`), migrator (`migrate.ts`), seeder idempoten (`seed.ts`), dan CLI (`cli.ts`).
- `src/middleware/` — Autentikasi cookie `httpOnly` (`auth.ts`), rate limiting login (`rateLimiter.ts`), error handler terstandar (`errorHandler.ts`).
- `src/services/` — Logika bisnis inti:
  - `access.service.ts` (otorisasi paket, masa berlaku, dan pewarisan akses induk-anak).
  - `exam.service.ts` (engine pengacakan, snapshot, resume, auto-submit expired, penilaian server).
- `src/routes/` — Endpoint REST terpisah berdasarkan domain (`auth`, `student`, `exam`, `admin`).
- `src/docs/openapi.ts` — Spesifikasi OpenAPI 3.0.3 yang disajikan lewat Swagger UI di `/api/docs`.

### 2.2 Dual-Mode Database Adapter (`src/db/client.ts`)
- **Mode Produksi / Docker (`postgresql://...`):** Menggunakan `pg.Pool` menuju PostgreSQL 16.
- **Mode Zero-Docker Dev & Automated Test (`pglite://...`):** Menggunakan `@electric-sql/pglite` (PostgreSQL WASM) sehingga integrasi & test suite berjalan 100% di sintaks PostgreSQL asli tanpa perlu daemon eksternal.

## 3. Alur Autentikasi & Keamanan Sesi

1. `POST /api/auth/login` memvalidasi email/password dengan `bcryptjs.compare`.
2. Endpoint dilindungi `express-rate-limit` (`LOGIN_RATE_LIMIT_MAX` percobaan per `LOGIN_RATE_LIMIT_WINDOW_MS`, mengembalikan HTTP `429`).
3. Jika akun tidak aktif (`is_active = false`), server mengembalikan `403 ACCOUNT_DISABLED`.
4. Jika valid, server menerbitkan signed JWT di dalam cookie `httpOnly` (`SameSite=Lax`, `Secure` aktif di produksi / saat `COOKIE_SECURE=true`).
5. Pada **setiap** request terproteksi, middleware `requireAuth`:
   - Memverifikasi tanda tangan dan masa aktif JWT dari cookie.
   - Membaca ulang `is_active` dan `role` dari tabel `users` di database.
   - Akun yang dinonaktifkan Admin langsung kehilangan akses (`403`) tanpa menunggu cookie kadaluarsa.

## 4. Aturan Otorisasi Paket & Modul (`access.service.ts`)

1. Paket aktif pengguna adalah baris `user_packages` dengan `expired_at IS NULL OR expired_at > NOW()`.
2. `directUnlockedIds` adalah gabungan seluruh `module_id` dari paket aktif pengguna.
3. **Pewarisan Akses Konten (Top-Down):**
   - Jika pengguna memiliki akses ke modul induk (misal `tg2`), maka seluruh modul anaknya (`tg2-kenchiku`, `tg2-doboku`) otomatis terbuka akses kontennya.
   - Jika pengguna hanya diberi akses ke sub-modul (misal `tg2-kenchiku`), maka **hanya** `tg2-kenchiku` yang bisa dibuka konten/ujiannya; `tg2-doboku` tetap `403 MODULE_LOCKED`.
4. **Visibilitas Menu (Bottom-Up untuk Container Induk):**
   - Modul induk (`tg2`) ditampilkan `locked: false` di `GET /api/me/modules` apabila pengguna memiliki akses penuh ke induk **atau** minimal satu sub-modul anaknya terbuka.
5. Pengguna dengan role `admin` selalu melewati pengecekan paket.

## 5. Integritas Mesin Ujian (`exam.service.ts`)

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as Express API
    participant DB as PostgreSQL

    FE->>API: POST /api/exams { module_id }
    API->>DB: Cek akses modul & cari attempt aktif
    alt Ada attempt aktif & belum expired
        API-->>FE: 200 Resume snapshot sama (tanpa is_correct/explanation)
    else Attempt baru
        API->>DB: Acak N soal & 4 opsi (Fisher-Yates), simpan question_snapshot JSONB
        API-->>FE: 201 attempt_id, expires_at, questions[]
    end

    FE->>API: PUT /api/exams/:id/answers/:qid { option_id, is_doubtful }
    API->>DB: Cek expires_at > NOW(), upsert exam_answers
    API-->>FE: 200 Saved

    FE->>API: POST /api/exams/:id/submit
    API->>DB: Hitung skor di server, simpan submitted_at, score, passed
    API-->>FE: 200 { score, passed, correct_count, total_questions }

    FE->>API: GET /api/exams/:id/review
    API->>DB: Verifikasi sudah submitted_at IS NOT NULL
    API-->>FE: 200 Soal, jawaban siswa, is_correct, explanation
```

Aturan wajib keamanan ujian:
- **No Answer Leakage:** `POST /api/exams` dan `GET /api/exams/:id` tidak pernah mengembalikan `is_correct` atau `explanation`. `GET /api/exams/:id/review` ditolak `403` selama ujian masih berjalan.
- **Deterministic Resume:** Urutan soal & opsi disimpan di `exam_attempts.question_snapshot`, sehingga reload halaman selalu menampilkan urutan identik.
- **Server-Authoritative Timer:** Jika `NOW() >= expires_at`, attempt otomatis difinalisasi (auto-submit) pada saat attempt diakses, disimpan jawabannya (`409 EXAM_EXPIRED`), maupun saat mengambil riwayat/review.
