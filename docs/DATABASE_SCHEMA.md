# Skema Database — LMS Bahasa Jepang Acel Chanel

Skema menggunakan **PostgreSQL 16** (13 tabel: 11 tabel inti PRD + 2 tabel ekstensi kontrak wireframe `lesson_vocabularies` dan `exam_settings`, disertai kolom tambahan bertanda `*`). DDL lengkap tersedia di [backend/src/db/schema.sql](../backend/src/db/schema.sql).

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ user_packages : has
    packages ||--o{ user_packages : assigned_to
    packages ||--o{ package_modules : includes
    modules ||--o{ package_modules : included_in
    modules ||--o{ modules : parent_of
    modules ||--o{ lessons : contains
    lessons ||--o{ lesson_vocabularies : has
    modules ||--o{ questions : has
    questions ||--o{ options : has
    modules ||--o| exam_settings : configured_by
    users ||--o{ exam_attempts : takes
    modules ||--o{ exam_attempts : tested_in
    exam_attempts ||--o{ exam_answers : records
    questions ||--o{ exam_answers : answered_by
    options ||--o{ exam_answers : selected_in
```

## 2. Daftar Tabel & Kolom

### `users`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID pengguna |
| `name` | `TEXT NOT NULL` | Nama lengkap |
| `email` | `TEXT NOT NULL UNIQUE` | Email login (disimpan huruf kecil) |
| `password_hash` | `TEXT NOT NULL` | Hash `bcryptjs` |
| `role` | `TEXT NOT NULL` | `'student'` atau `'admin'` |
| `is_active` | `BOOLEAN NOT NULL DEFAULT TRUE` | Status aktif akun |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | Jejak waktu |

### `modules`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID modul |
| `slug` | `TEXT NOT NULL UNIQUE` | Identifier stabil (`hiragana`, `katakana`, `tg2`, `tg2-kenchiku`, `tg2-doboku`) |
| `name` | `TEXT NOT NULL` | Nama tampilan modul |
| `parent_id` | `INTEGER FK -> modules(id)` | Induk modul (`NULL` untuk root) |
| `sort_order*` | `INTEGER NOT NULL DEFAULT 0` | Urutan tampilan menu |

### `packages`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID paket |
| `name` | `TEXT NOT NULL UNIQUE` | Nama paket (mis. `Paket Kana`, `Paket TG2 Konstruksi`) |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | Jejak waktu |

### `package_modules`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `package_id` | `INTEGER FK -> packages(id)` | PK gabungan |
| `module_id` | `INTEGER FK -> modules(id)` | PK gabungan |

### `user_packages`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `user_id` | `INTEGER FK -> users(id)` | PK gabungan |
| `package_id` | `INTEGER FK -> packages(id)` | PK gabungan |
| `expired_at` | `TIMESTAMPTZ NULL` | Masa berlaku (`NULL` = tanpa batas waktu) |

### `lessons`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID bab |
| `module_id` | `INTEGER FK -> modules(id)` | Bidang/modul pemilik bab |
| `title` | `TEXT NOT NULL` | Judul bab |
| `content` | `TEXT NOT NULL DEFAULT ''` | Isi materi (teks/markdown) |
| `image_url*` | `TEXT NULL` | URL gambar materi (`/uploads/...`) |
| `audio_url*` | `TEXT NULL` | URL audio materi (`/uploads/...`) |
| `sort_order` | `INTEGER NOT NULL DEFAULT 0` | Urutan bab |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | Jejak waktu |

### `lesson_vocabularies`* *(ekstensi kontrak wireframe)*
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID kosakata |
| `lesson_id` | `INTEGER FK -> lessons(id)` | Bab pemilik kosakata |
| `kanji` | `TEXT NOT NULL` | Teks kanji/kana utama |
| `furigana` | `TEXT NOT NULL DEFAULT ''` | Bacaan hiragana/furigana |
| `meaning` | `TEXT NOT NULL` | Arti bahasa Indonesia |
| `sort_order` | `INTEGER NOT NULL DEFAULT 0` | Urutan kosakata |

### `kana`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID huruf |
| `type` | `TEXT NOT NULL` | `'hiragana'` atau `'katakana'` |
| `char` | `TEXT NOT NULL` | Karakter Jepang (`あ`, `ア`, dst.) |
| `romaji` | `TEXT NOT NULL` | Cara baca latin |
| `audio_url` | `TEXT NULL` | URL file audio pelafalan |
| `stroke_url` | `TEXT NULL` | URL gambar/SVG panduan urutan goresan |
| `row_group*` | `TEXT NOT NULL DEFAULT ''` | Grup baris (`a`, `ka`, `sa`, ...) |
| `sort_order*` | `INTEGER NOT NULL DEFAULT 0` | Urutan tampilan huruf |

### `questions`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID soal |
| `module_id` | `INTEGER FK -> modules(id)` | Bidang pemilik soal |
| `text` | `TEXT NOT NULL` | Teks pertanyaan |
| `image_url` | `TEXT NULL` | URL gambar pendukung soal |
| `explanation` | `TEXT NOT NULL DEFAULT ''` | Pembahasan (hanya tampil setelah submit) |
| `created_at`, `updated_at` | `TIMESTAMPTZ` | Jejak waktu |

### `options`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID opsi |
| `question_id` | `INTEGER FK -> questions(id)` | Soal pemilik opsi |
| `text` | `TEXT NOT NULL` | Teks pilihan jawaban |
| `is_correct` | `BOOLEAN NOT NULL DEFAULT FALSE` | Penanda kunci jawaban |
| `sort_order*` | `INTEGER NOT NULL DEFAULT 0` | Urutan asli di bank soal |

### `exam_settings`* *(ekstensi kontrak wireframe)*
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `module_id` | `INTEGER PK FK -> modules(id)` | Bidang ujian |
| `duration_minutes` | `INTEGER NOT NULL DEFAULT 60` | Durasi ujian dalam menit |
| `pass_score` | `INTEGER NOT NULL DEFAULT 65` | Batas nilai lulus (0–100) |
| `question_count` | `INTEGER NOT NULL DEFAULT 50` | Jumlah soal per sesi ujian |
| `allow_retake` | `BOOLEAN NOT NULL DEFAULT TRUE` | Boleh mengulang setelah submit |
| `updated_at` | `TIMESTAMPTZ` | Waktu perubahan terakhir |

### `exam_attempts`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | `SERIAL PK` | ID percobaan ujian |
| `user_id` | `INTEGER FK -> users(id)` | Siswa peserta ujian |
| `module_id` | `INTEGER FK -> modules(id)` | Bidang ujian |
| `started_at` | `TIMESTAMPTZ NOT NULL` | Waktu mulai |
| `expires_at*` | `TIMESTAMPTZ NOT NULL` | Batas waktu absolut dari server |
| `submitted_at` | `TIMESTAMPTZ NULL` | Waktu kirim (`NULL` = masih berjalan) |
| `score` | `INTEGER NULL` | Skor 0–100 (dihitung server) |
| `passed*` | `BOOLEAN NULL` | Status lulus (`score >= pass_score`) |
| `correct_count*` | `INTEGER NULL` | Jumlah jawaban benar |
| `total_questions*` | `INTEGER NOT NULL` | Total soal pada attempt |
| `pass_score_snapshot*` | `INTEGER NOT NULL` | Snapshot batas lulus saat ujian dimulai |
| `question_snapshot*` | `JSONB NOT NULL` | Urutan acak `{ question_id, option_ids[] }[]` |

### `exam_answers`
| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `attempt_id` | `INTEGER FK -> exam_attempts(id)` | PK gabungan |
| `question_id` | `INTEGER FK -> questions(id)` | PK gabungan |
| `option_id` | `INTEGER NULL FK -> options(id)` | Jawaban terpilih (`NULL` jika dikosongkan) |
| `is_doubtful*` | `BOOLEAN NOT NULL DEFAULT FALSE` | Penanda ragu-ragu |
| `updated_at*` | `TIMESTAMPTZ` | Waktu penyimpanan otomatis terakhir |

> **Catatan:** Tanda `*` menandakan kolom atau tabel ekstensi dari kontrak data wireframe (`Wireframe LMS Acel Chanel.html`) yang melengkapi model data awal PRD v0.1.
