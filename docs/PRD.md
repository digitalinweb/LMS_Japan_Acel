# PRD — LMS Bahasa Jepang Acel Chanel

> Diarsipkan dari dokumen sumber `PRD — LMS Bahasa Jepang Acel Chanel.pdf` (Draf v0.1, 24 Desember 2026) dan `Wireframe LMS Acel Chanel.html`.

## 1. Ringkasan

LMS berbasis web untuk belajar **Hiragana**, **Katakana**, dan **Tokutei Ginou 2 (特定技能2号)** bidang konstruksi. Akun tidak bisa didaftarkan sendiri: admin membuat akun dengan email, password, dan paket. Tampilan direncanakan mengikuti gaya Acel Chanel yang ada (tema gelap, kartu menu).

## 2. Tujuan

- Siswa bisa belajar huruf kana lewat materi, latihan menulis, kuis, dan audio.
- Siswa bisa mempelajari materi TG2 sesuai bidang yang dipilih, lalu mengikuti ujian 50 soal.
- Admin bisa mengelola user, paket, materi, dan soal tanpa mengubah kode.

## 3. Peran Pengguna

| Peran | Value DB | Hak Akses |
| :--- | :--- | :--- |
| Siswa | `student` | Login, membuka modul sesuai paket, belajar, ujian, melihat riwayat nilai & pembahasan |
| Admin | `admin` | Mengelola user, paket, materi, soal, setelan ujian, dan melihat/mengekspor hasil ujian |

## 4. Alur Utama

1. Admin membuat akun siswa dan memilih paket beserta masa berlakunya.
2. Siswa login dan melihat menu; modul di luar paket tampil terkunci (`locked: true`).
3. Hiragana / Katakana: pilih Huruf Dasar, Latihan Menulis, Kuis, atau Audio.
4. TG2: pilih **Kenchiku (建築)** atau **Doboku (土木)**, lalu pilih Materi atau Ujian.
5. Setelah ujian, siswa melihat skor, status lulus, dan pembahasan lengkap.

## 5. Kebutuhan Fungsional

### 5.1 Autentikasi
- Login dengan email dan password; **tidak ada registrasi publik**.
- Admin bisa mereset password dan menonaktifkan akun (`is_active = false`).
- Akses modul **wajib diperiksa di server**, bukan hanya disembunyikan di tampilan.

### 5.2 Hiragana dan Katakana
Keduanya memakai struktur data dan API yang sama (`GET /api/kana?type=hiragana|katakana`), hanya datanya yang berbeda:
- **Huruf Dasar:** tabel huruf beserta romaji (`row_group`, `sort_order`).
- **Latihan Menulis:** kanvas dengan contoh urutan goresan (`stroke_url`), bisa dihapus dan diulang. Penilaian goresan otomatis tidak masuk versi awal.
- **Kuis:** pilihan ganda menebak bacaan (dibuat di sisi FE dari data kana; skor tidak disimpan ke server).
- **Audio Pelafalan:** klik huruf untuk mendengar suaranya (`audio_url`, dapat fallback ke `SpeechSynthesis` `ja-JP` di browser bila file audio belum diunggah).

### 5.3 Tokutei Ginou 2
- Pilihan bidang awal: **Kenchiku (建築)** dan **Doboku (土木)**. Materi dan bank soal terpisah per bidang.
- Materi: daftar bab terurut berisi teks, gambar, audio (opsional), dan kosakata (`kanji`, `furigana`, `meaning`).

### 5.4 Ujian
- 50 soal pilihan ganda, diambil acak dari bank soal bidang terpilih; urutan opsi diacak.
- Terdapat timer (mengikuti `expires_at` dari server), navigasi nomor soal, penanda ragu-ragu (`is_doubtful`), dan konfirmasi sebelum kirim.
- Jawaban tersimpan otomatis (`PUT /api/exams/:id/answers/:qid`); jika halaman tertutup, ujian bisa dilanjutkan (`GET /api/exams/:id`) selama waktu masih ada dengan urutan soal & opsi yang **identik**.
- Waktu habis berarti jawaban terkirim otomatis (penilaian dilakukan di server).
- Kunci jawaban (`is_correct`) dan pembahasan (`explanation`) **dilarang dikirim sebelum ujian dikirim**.
- Default asumsi: durasi **60 menit**, jumlah soal **50**, batas lulus **65**, **boleh diulang**. Keempatnya bisa diubah admin per bidang melalui `exam_settings`.

### 5.5 Dashboard Admin
- **User:** tambah, ubah, nonaktifkan; isi nama, email, password, reset password, daftar paket & masa berlaku (`expired_at`).
- **Paket:** nama dan daftar modul yang terbuka (`module_ids`).
- **Materi:** tambah, ubah, hapus, urutkan bab, kelola kosakata furigana, unggah gambar dan audio.
- **Soal:** CRUD soal (teks/gambar, 4 opsi, kunci, pembahasan), unduh template, dan impor dari Excel (`.xlsx`).
- **Hasil:** nilai ujian per siswa dengan filter, bisa diekspor ke Excel (`.xlsx`).
- **Setelan Ujian:** konfigurasi jumlah soal, durasi (menit), batas lulus, dan boleh ulang per bidang.

## 6. Kebutuhan Non-Fungsional

- Responsif, nyaman dipakai di ponsel (implementasi UI oleh tim Frontend/UI-UX).
- Password di-hash (`bcryptjs`), sesi lewat cookie `httpOnly`, percobaan login dibatasi (`429`).
- Teks Jepang tampil benar (UTF-8), dengan dukungan furigana.
- Backup database harian (skrip tersedia di `devops/scripts/`).

## 7. Di Luar Cakupan Versi Awal

Pembayaran online, sertifikat, JLPT, Tokutei Ginou 1, panduan visa, dan terjemahan dokumen.

## 8. Referensi Desain Awal (Untuk Tim UI/UX)

Palet tema gelap pada wireframe awal yang dapat dijadikan referensi:
- Background utama: `#182230`
- Card / Surface: `#223043`
- Border / Line: `#3a4b63`
- Text utama: `#eef2f7`, Muted text: `#a7b6ca`
- Accent utama: `#f2b84b`
- Highlight / Contract: `#7fd6c2`
- Font Jepang fallback: `system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`

## 9. Keputusan Teknis atas Pertanyaan Terbuka (v0.1)

| Pertanyaan Terbuka | Resolusi Arsitektur Backend |
| :--- | :--- |
| Apakah bidang *Lifeline & Setsubi (ライフライン・設備)* ikut dimasukkan? | Seed awal memuat **Kenchiku** dan **Doboku**. Tabel `modules` bersifat hierarkis & dinamis sehingga bidang baru dapat ditambahkan tanpa mengubah kode/skema. |
| Paket apa saja yang dijual dan apakah ada masa berlaku? | Disediakan 3 paket seed (`Paket Kana`, `Paket TG2 Konstruksi`, `Paket Lengkap`). Masa berlaku (`user_packages.expired_at`) didukung penuh (nullable = selamanya). |
| Berapa durasi ujian dan batas lulus? | Default `50` soal, `60` menit, batas lulus `65`, `allow_retake = true`. Dapat diubah kapan saja oleh admin lewat `/api/admin/exam-settings`. |
| Siapa penyedia materi, soal, dan audio? | Disediakan data seed awal (46 Hiragana, 46 Katakana, bab contoh & 55 soal per bidang TG2). Admin dapat mengunggah media, mengedit bab, dan mengimpor soal via Excel. |
| Melanjutkan website lama atau bangun ulang? | Dibangun sebagai repositori terpisah (`backend/`, `frontend/`, `devops/`, `docs/`) dengan API REST terdokumentasi di OpenAPI/Swagger. |
