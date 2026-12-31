# Kontrak API & Panduan Integrasi Frontend

Dokumen ini adalah acuan resmi integrasi antara **Tim Backend** dan **Tim Frontend** untuk **LMS Bahasa Jepang Acel Chanel**.

## 1. Base URL & Dokumentasi Interaktif

| Resource | URL Lokal |
| :--- | :--- |
| Base API URL | `http://localhost:4000/api` (atau `/api` lewat Vite dev proxy) |
| Media Uploads URL | `http://localhost:4000/uploads/<filename>` (atau `/uploads/...` lewat proxy) |
| Swagger UI (Interaktif) | `http://localhost:4000/api/docs` |
| OpenAPI 3.0.3 JSON | `http://localhost:4000/api/openapi.json` |
| Health Check | `GET http://localhost:4000/api/health` |

## 2. Autentikasi Cookie `httpOnly`

Backend menyimpan sesi login menggunakan cookie `httpOnly` (`acel_session`). Frontend **tidak perlu** menyimpan token di `localStorage` atau menambahkan header `Authorization`.

**WAJIB** sertakan opsi kredensial di setiap HTTP request:

```ts
// Menggunakan fetch native
const res = await fetch('/api/me/modules', {
  method: 'GET',
  credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
});
```

```ts
// Menggunakan Axios
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
});
```

> Saat dev lokal dengan Vite (`frontend/vite.config.ts`), path `/api` dan `/uploads` sudah di-proxy otomatis ke `http://localhost:4000` sehingga cookie berjalan *same-origin* tanpa masalah CORS.

## 3. Format Error Standar

Seluruh respons error (`4xx` / `5xx`) mengikuti struktur JSON seragam:

```json
{
  "error": {
    "code": "MODULE_LOCKED",
    "message": "Modul ini tidak termasuk dalam paket aktif Anda.",
    "details": null
  }
}
```

| HTTP Status | Contoh `error.code` | Penjelasan |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR`, `INVALID_FILE` | Input/query/file tidak valid |
| `401` | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Belum login, cookie kadaluarsa, atau email/password salah |
| `403` | `ACCOUNT_DISABLED`, `FORBIDDEN`, `MODULE_LOCKED`, `EXAM_IN_PROGRESS`, `RETAKE_NOT_ALLOWED` | Tidak punya hak akses / akun nonaktif / ujian belum selesai |
| `404` | `NOT_FOUND` | Data tidak ditemukan |
| `409` | `EMAIL_EXISTS`, `EXAM_EXPIRED`, `CONFLICT` | Duplikasi data atau waktu ujian sudah habis |
| `422` | `IMPORT_VALIDATION_ERROR` | Error validasi baris saat impor Excel soal |
| `429` | `TOO_MANY_ATTEMPTS` | Terlalu banyak percobaan login |
| `500` | `INTERNAL_SERVER_ERROR` | Error tidak terduga di server |

## 4. Tipe Data TypeScript (Siap Salin ke FE)

```ts
export type UserRole = 'student' | 'admin';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
}

export interface ModuleMenuItem {
  id: number;
  slug: string;
  name: string;
  parent_id: number | null;
  sort_order: number;
  locked: boolean;
}

export interface KanaItem {
  id: number;
  type: 'hiragana' | 'katakana';
  char: string;
  romaji: string;
  audio_url: string | null;
  stroke_url: string | null;
  row_group: string;
  sort_order: number;
}

export interface Vocabulary {
  id: number;
  kanji: string;
  furigana: string;
  meaning: string;
  sort_order: number;
}

export interface Lesson {
  id: number;
  module_id: number;
  title: string;
  content: string;
  image_url: string | null;
  audio_url: string | null;
  sort_order: number;
  vocabularies: Vocabulary[];
}

export interface ExamOption {
  id: number;
  text: string;
}

export interface ExamQuestion {
  id: number;
  text: string;
  image_url: string | null;
  options: ExamOption[];
}

export interface ExamAnswerMapItem {
  option_id: number | null;
  is_doubtful: boolean;
}

export interface ExamSession {
  attempt_id: number;
  module_id: number;
  module_slug: string;
  module_name: string;
  started_at: string;
  expires_at: string;
  server_time: string;
  total_questions: number;
  questions: ExamQuestion[];
  answers: Record<string, ExamAnswerMapItem>;
}

export interface ExamSubmitResult {
  attempt_id: number;
  score: number;
  passed: boolean;
  correct_count: number;
  total_questions: number;
  pass_score: number;
  submitted_at: string;
}

export interface ExamAttemptSummary {
  attempt_id: number;
  module_id: number;
  module_slug: string;
  module_name: string;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  score: number | null;
  passed: boolean | null;
  total_questions: number;
  correct_count: number | null;
  status: 'in_progress' | 'submitted';
}

export interface ExamReviewQuestion {
  id: number;
  text: string;
  image_url: string | null;
  explanation: string;
  selected_option_id: number | null;
  is_doubtful: boolean;
  is_answered_correctly: boolean;
  options: Array<{ id: number; text: string; is_correct: boolean }>;
}

export interface ExamReviewResponse {
  attempt_id: number;
  module_id: number;
  module_slug: string;
  module_name: string;
  started_at: string;
  submitted_at: string;
  score: number;
  passed: boolean;
  correct_count: number;
  total_questions: number;
  pass_score: number;
  questions: ExamReviewQuestion[];
}
```

---

## 5. Daftar Endpoint Lengkap

### 5.1 Autentikasi

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Publik (Rate-limited) | Login email & password, set cookie `httpOnly` |
| `POST` | `/api/auth/logout` | Publik | Hapus cookie sesi |
| `GET` | `/api/auth/me` | Login | Ambil data user aktif dari sesi cookie |

**`POST /api/auth/login`**
- Body: `{ "email": "siswa@acelchanel.id", "password": "Siswa123!" }`
- Response `200`: `{ "user": { "id": 2, "name": "Siswa Demo", "email": "siswa@acelchanel.id", "role": "student", "is_active": true } }`
- Error: `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED`, `429 TOO_MANY_ATTEMPTS`.

---

### 5.2 Menu & Hak Akses Modul

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/me/modules` | Login | Daftar semua modul beserta status `locked` untuk user aktif |

Aturan `locked`:
- Terbuka (`locked: false`) = gabungan modul dari seluruh paket user yang `expired_at` bernilai `null` atau belum lewat waktu sekarang.
- Akses pada modul induk (`tg2`) otomatis membuka seluruh anaknya (`tg2-kenchiku`, `tg2-doboku`).
- Jika user hanya memiliki akses ke salah satu sub-modul (`tg2-kenchiku`), maka `tg2` (menu induk) dan `tg2-kenchiku` bernilai `locked: false`, sementara `tg2-doboku` tetap `locked: true`.
- Admin selalu melihat `locked: false`.

---

### 5.3 Hiragana & Katakana

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/kana?type=hiragana\|katakana` | Login + Akses modul kana | Ambil daftar huruf terurut (`row_group`, `sort_order`) |

Catatan integrasi FE:
- Kuis pilihan ganda kana dibuat di sisi FE dari array response ini (skor kuis kana tidak disimpan ke backend).
- Jika `audio_url` bernilai `null`, FE dapat menggunakan fallback `window.speechSynthesis` dengan `lang = 'ja-JP'`.

---

### 5.4 Tokutei Ginou 2 (Materi & Info Ujian)

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/modules/:idOrSlug/lessons` | Login + Akses modul | Daftar bab terurut beserta `vocabularies[]` |
| `GET` | `/api/modules/:idOrSlug/exam-info` | Login + Akses modul | Setelan ujian (`duration_minutes`, `pass_score`, `question_count`, `allow_retake`), total bank soal, & info `active_attempt_id` jika ada |

Parameter `:idOrSlug` menerima ID numerik (mis. `4`) maupun slug (mis. `tg2-kenchiku`, `tg2-doboku`).

---

### 5.5 Ujian (Exam Engine)

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/exams` | Login + Akses modul | Mulai ujian baru atau lanjutkan ujian aktif |
| `GET` | `/api/exams/:id` | Pemilik attempt / Admin | Ambil state ujian aktif (urutan soal/opsi identik + jawaban tersimpan) |
| `PUT` | `/api/exams/:id/answers/:qid` | Pemilik attempt | Simpan otomatis jawaban (`option_id \| null`) & `is_doubtful` |
| `POST` | `/api/exams/:id/submit` | Pemilik attempt | Kirim ujian & hitung skor akhir di server |

**`POST /api/exams`**
- Body: `{ "module_id": 4 }` (atau `"module_id": "tg2-kenchiku"`)
- Response `201` (baru) atau `200` (resume attempt aktif): `ExamSession`
- **PENTING:** Field `is_correct` dan `explanation` **tidak pernah dikirim** di endpoint ini maupun `GET /api/exams/:id`.
- **Timer FE:** Gunakan selisih `new Date(expires_at).getTime() - new Date(server_time).getTime()` agar countdown tidak dipengaruhi jam perangkat siswa yang salah.

**`PUT /api/exams/:id/answers/:qid`**
- Body: `{ "option_id": 123, "is_doubtful": false }` (kirim `option_id: null` untuk mengosongkan pilihan).
- Response `200`: `{ "attempt_id": 10, "question_id": 45, "option_id": 123, "is_doubtful": false, "updated_at": "..." }`
- Jika waktu habis saat request dikirim, server otomatis memfinalisasi ujian dan mengembalikan `409 EXAM_EXPIRED` (FE harus mengalihkan siswa ke halaman hasil/riwayat).

**`POST /api/exams/:id/submit`**
- Response `200`: `ExamSubmitResult` (bersifat *idempotent*: jika dipanggil ulang setelah sudah submit, mengembalikan skor yang sama).

---

### 5.6 Riwayat & Pembahasan Ujian

| Method | Path | Akses | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/me/exams` | Login | Daftar riwayat ujian milik user aktif (terbaru di atas) |
| `GET` | `/api/exams/:id/review` | Pemilik attempt / Admin | Pembahasan lengkap (kunci `is_correct`, `explanation`, jawaban siswa) |

- Jika user memanggil `GET /api/exams/:id/review` saat ujian masih berlangsung (`submitted_at === null` & belum expired), server mengembalikan `403 EXAM_IN_PROGRESS`.

---

### 5.7 Dashboard Admin (Wajib `role === 'admin'`)

#### User Management
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/users` | Daftar semua user beserta `packages[{ package_id, package_name, expired_at }]` |
| `POST` | `/api/admin/users` | Buat user baru `{ name, email, password, role?, is_active?, packages?: [{ package_id, expired_at }] }` |
| `PUT` | `/api/admin/users/:id` | Ubah user (nama, email, status aktif, role, ganti daftar `packages`) |
| `POST` | `/api/admin/users/:id/reset-password` | Reset password `{ password }` |

#### Modul & Paket
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/modules` | Daftar seluruh modul (untuk pilihan checkbox paket & dropdown filter) |
| `GET` | `/api/admin/packages` | Daftar paket beserta `module_ids[]` |
| `POST` | `/api/admin/packages` | Buat paket `{ name, module_ids[] }` |
| `PUT` | `/api/admin/packages/:id` | Ubah paket `{ name?, module_ids? }` |
| `DELETE` | `/api/admin/packages/:id` | Hapus paket |

#### Media Upload, Materi & Kana
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `POST` | `/api/admin/uploads` | `multipart/form-data` field `file` (gambar PNG/JPG/WEBP/SVG/GIF atau audio MP3/WAV/OGG/M4A, maks 20MB) → `{ url, filename, mimetype, size }` |
| `GET` | `/api/admin/lessons?module_id=` | Daftar bab materi beserta `vocabularies[]` |
| `POST` | `/api/admin/lessons` | Buat bab `{ module_id, title, content, image_url?, audio_url?, sort_order?, vocabularies?: [{ kanji, furigana, meaning }] }` |
| `PUT` | `/api/admin/lessons/reorder` | Urutkan ulang bab `{ items: [{ id, sort_order }] }` |
| `PUT` | `/api/admin/lessons/:id` | Ubah bab & ganti `vocabularies` |
| `DELETE` | `/api/admin/lessons/:id` | Hapus bab |
| `PUT` | `/api/admin/kana/:id` | Perbarui `audio_url`, `stroke_url`, `romaji`, `row_group`, `sort_order` huruf kana |

#### Bank Soal & Impor Bulk (`.xlsx`, `.docx`, `.pdf`)
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/questions?module_id=&search=&page=&limit=` | Daftar soal terpaginasi beserta `options[]` |
| `POST` | `/api/admin/questions` | Buat soal `{ module_id, text, image_url?, explanation?, options: [{ text, is_correct }] }` (tepat 4 opsi, tepat 1 benar) |
| `PUT` | `/api/admin/questions/:id` | Ubah soal & 4 opsi |
| `DELETE` | `/api/admin/questions/:id` | Hapus soal |
| `GET` | `/api/admin/questions/template?format=xlsx\|txt` | Unduh template impor soal: Excel `.xlsx` (default) atau panduan teks `.txt` untuk format Word/PDF |
| `POST` | `/api/admin/questions/import` | `multipart/form-data`: `module_id` (wajib) + `file` (`.xlsx`, `.docx`, atau `.pdf`, maks **25MB**). Opsional: `source_label` (prefiks label sumber), `default_correct_option` (`A`/`B`/`C`/`D`, default `A` untuk Word/PDF tanpa kunci), `strict_answer_key` (`true`/`false`). Transaksional: jika ada 1 soal/baris invalid, seluruh batch di-*rollback* dan mengembalikan `422 IMPORT_VALIDATION_ERROR`. |

**Response `POST /api/admin/questions/import` (`201`):**
```json
{
  "imported_count": 167,
  "file_type": "pdf",
  "questions_with_explicit_key": 0,
  "questions_using_default_key": 167,
  "module_id": 4,
  "module_slug": "tg2-kenchiku"
}
```

**Format Standar Word (`.docx`) & PDF (`.pdf`):**
- **Header bab (opsional):** `BAB 1`, `BAB 2`, dst.
- **Awal soal:** `1:` / `1：` / `1.` / `Soal 1:`
- **Opsi berurutan:** `A.`–`D.` (tandai `*A.` atau `[BENAR]`/`(KUNCI)` di akhir opsi untuk kunci jawaban)
- **Metadata opsional:** `Jawaban: A` (atau `Kunci: A`), `Pembahasan: ...`, `Gambar: /uploads/...`
- **Format Excel (`.xlsx`):** kolom `text`, `image_url`, `option_a`, `option_b`, `option_c`, `option_d`, `correct_option` (`A`/`B`/`C`/`D`), `explanation`.

#### Setelan Ujian
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/exam-settings` | Daftar setelan ujian per bidang |
| `PUT` | `/api/admin/exam-settings/:moduleId` | Ubah `{ duration_minutes, pass_score, question_count, allow_retake }` |

#### Hasil Ujian & Ekspor Excel
| Method | Path | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/results?module_id=&user_id=&passed=&from=&to=` | Daftar nilai ujian siswa dengan filter |
| `GET` | `/api/admin/results/export?module_id=&user_id=&passed=&from=&to=` | Unduh laporan hasil ujian dalam format `.xlsx` (atau tambahkan `&format=csv` untuk CSV) |
