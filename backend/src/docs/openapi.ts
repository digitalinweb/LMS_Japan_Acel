export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'LMS Bahasa Jepang Acel Chanel API',
    version: '1.0.0',
    description:
      'REST API untuk platform LMS Bahasa Jepang Acel Chanel (Hiragana, Katakana, Tokutei Ginou 2 Kenchiku & Doboku, Ujian 50 soal, dan Dashboard Admin). Autentikasi menggunakan cookie httpOnly (`acel_session`). Pastikan client FE menyertakan `credentials: "include"` / `withCredentials: true`.',
  },
  servers: [
    { url: '/api', description: 'API Base Path (via Vite Proxy / Nginx)' },
    { url: 'http://localhost:4000/api', description: 'Local Development Server' },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'acel_session',
        description: 'Cookie httpOnly yang diset oleh POST /auth/login.',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'MODULE_LOCKED' },
              message: { type: 'string', example: 'Modul ini tidak termasuk dalam paket aktif Anda.' },
              details: { nullable: true },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['student', 'admin'] },
          is_active: { type: 'boolean' },
        },
      },
      ModuleMenuItem: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          slug: { type: 'string' },
          name: { type: 'string' },
          parent_id: { type: 'integer', nullable: true },
          sort_order: { type: 'integer' },
          locked: { type: 'boolean' },
        },
      },
      KanaItem: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          type: { type: 'string', enum: ['hiragana', 'katakana'] },
          char: { type: 'string', example: 'あ' },
          romaji: { type: 'string', example: 'a' },
          audio_url: { type: 'string', nullable: true },
          stroke_url: { type: 'string', nullable: true },
          row_group: { type: 'string', example: 'a' },
          sort_order: { type: 'integer' },
        },
      },
    },
  },
  security: [{ cookieAuth: [] }],
  tags: [
    { name: 'System', description: 'Health check' },
    { name: 'Auth', description: 'Login, logout, dan cek sesi cookie httpOnly' },
    { name: 'Student', description: 'Menu modul, huruf kana, materi TG2, dan riwayat ujian' },
    { name: 'Exams', description: 'Mulai, lanjutkan, auto-save jawaban, submit, dan pembahasan ujian' },
    { name: 'Admin', description: 'CRUD user, paket, materi, soal, impor Excel, setelan ujian, hasil & ekspor' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        security: [],
        summary: 'Cek kesehatan server & database',
        responses: { 200: { description: 'Server sehat' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Login email & password (set cookie httpOnly)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'siswa@acelchanel.id' },
                  password: { type: 'string', example: 'Siswa123!' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Login berhasil' },
          401: { description: 'Email atau password salah' },
          403: { description: 'Akun nonaktif' },
          429: { description: 'Terlalu banyak percobaan login' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Hapus cookie sesi login',
        responses: { 200: { description: 'Logout berhasil' } },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ambil profil user aktif',
        responses: { 200: { description: 'Data user' }, 401: { description: 'Belum login' } },
      },
    },
    '/me/modules': {
      get: {
        tags: ['Student'],
        summary: 'Ambil daftar modul beserta status locked berdasarkan paket aktif',
        responses: { 200: { description: 'Daftar modul' } },
      },
    },
    '/kana': {
      get: {
        tags: ['Student'],
        summary: 'Ambil daftar huruf Hiragana atau Katakana',
        parameters: [
          {
            name: 'type',
            in: 'query',
            required: true,
            schema: { type: 'string', enum: ['hiragana', 'katakana'] },
          },
        ],
        responses: {
          200: { description: 'Daftar huruf kana' },
          403: { description: 'Modul terkunci' },
        },
      },
    },
    '/modules/{idOrSlug}/lessons': {
      get: {
        tags: ['Student'],
        summary: 'Ambil daftar bab materi & kosakata furigana',
        parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Daftar materi' }, 403: { description: 'Modul terkunci' } },
      },
    },
    '/modules/{idOrSlug}/exam-info': {
      get: {
        tags: ['Student'],
        summary: 'Ambil informasi setelan ujian & attempt aktif suatu bidang',
        parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Setelan ujian bidang' } },
      },
    },
    '/me/exams': {
      get: {
        tags: ['Student'],
        summary: 'Ambil riwayat ujian siswa',
        responses: { 200: { description: 'Daftar riwayat ujian' } },
      },
    },
    '/exams': {
      post: {
        tags: ['Exams'],
        summary: 'Mulai ujian baru atau lanjutkan ujian aktif (tanpa is_correct & explanation)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['module_id'],
                properties: {
                  module_id: { oneOf: [{ type: 'integer' }, { type: 'string' }], example: 'tg2-kenchiku' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Resume attempt aktif' }, 201: { description: 'Attempt baru dibuat' } },
      },
    },
    '/exams/{id}': {
      get: {
        tags: ['Exams'],
        summary: 'Lanjutkan sesi ujian (urutan soal & opsi identik, jawaban tersimpan)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'State sesi ujian' }, 409: { description: 'Ujian sudah habis/dikirim' } },
      },
    },
    '/exams/{id}/answers/{qid}': {
      put: {
        tags: ['Exams'],
        summary: 'Auto-save jawaban dan penanda ragu-ragu',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer' } },
          { name: 'qid', in: 'path', required: true, schema: { type: 'integer' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  option_id: { type: 'integer', nullable: true },
                  is_doubtful: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { 200: { description: 'Jawaban tersimpan' }, 409: { description: 'Waktu ujian habis' } },
      },
    },
    '/exams/{id}/submit': {
      post: {
        tags: ['Exams'],
        summary: 'Kirim ujian & hitung skor di server',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Skor dan status lulus' } },
      },
    },
    '/exams/{id}/review': {
      get: {
        tags: ['Exams'],
        summary: 'Lihat pembahasan ujian (hanya tersedia setelah submit)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'Pembahasan lengkap' }, 403: { description: 'Ujian belum selesai' } },
      },
    },
    '/admin/users': {
      get: { tags: ['Admin'], summary: 'Daftar semua user beserta paket', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Admin'], summary: 'Buat user baru', responses: { 201: { description: 'Created' } } },
    },
    '/admin/users/{id}': {
      put: {
        tags: ['Admin'],
        summary: 'Ubah user / status aktif / daftar paket',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/users/{id}/reset-password': {
      post: {
        tags: ['Admin'],
        summary: 'Reset password user',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/modules': {
      get: { tags: ['Admin'], summary: 'Daftar seluruh modul', responses: { 200: { description: 'OK' } } },
    },
    '/admin/packages': {
      get: { tags: ['Admin'], summary: 'Daftar paket', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Admin'], summary: 'Buat paket baru', responses: { 201: { description: 'Created' } } },
    },
    '/admin/packages/{id}': {
      put: {
        tags: ['Admin'],
        summary: 'Ubah paket',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Hapus paket',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/uploads': {
      post: {
        tags: ['Admin'],
        summary: 'Unggah file gambar atau audio (multipart/form-data field `file`)',
        responses: { 201: { description: 'URL file tersimpan' } },
      },
    },
    '/admin/lessons': {
      get: { tags: ['Admin'], summary: 'Daftar bab materi', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Admin'], summary: 'Tambah bab materi', responses: { 201: { description: 'Created' } } },
    },
    '/admin/lessons/reorder': {
      put: { tags: ['Admin'], summary: 'Urutkan ulang bab materi', responses: { 200: { description: 'OK' } } },
    },
    '/admin/lessons/{id}': {
      put: {
        tags: ['Admin'],
        summary: 'Ubah bab materi & kosakata',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Hapus bab materi',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/kana/{id}': {
      put: {
        tags: ['Admin'],
        summary: 'Perbarui audio_url/stroke_url/romaji huruf kana',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/questions': {
      get: { tags: ['Admin'], summary: 'Daftar bank soal (paginated)', responses: { 200: { description: 'OK' } } },
      post: { tags: ['Admin'], summary: 'Tambah soal (4 opsi, 1 benar)', responses: { 201: { description: 'Created' } } },
    },
    '/admin/questions/template': {
      get: {
        tags: ['Admin'],
        summary: 'Unduh template impor soal (xlsx atau panduan txt untuk Word/PDF)',
        parameters: [
          {
            name: 'format',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['xlsx', 'txt'], default: 'xlsx' },
          },
        ],
        responses: { 200: { description: 'File template (.xlsx atau .txt)' } },
      },
    },
    '/admin/questions/import': {
      post: {
        tags: ['Admin'],
        summary: 'Impor bulk soal dari Excel (.xlsx), Word (.docx), atau PDF (.pdf) secara transaksional',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['module_id', 'file'],
                properties: {
                  module_id: { type: 'string', example: 'tg2-kenchiku' },
                  file: { type: 'string', format: 'binary', description: 'File .xlsx, .docx, atau .pdf (maks 25MB)' },
                  source_label: { type: 'string', example: 'Gakka (学科)' },
                  default_correct_option: { type: 'string', enum: ['A', 'B', 'C', 'D'], default: 'A' },
                  strict_answer_key: { type: 'boolean', default: false },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Impor sukses beserta ringkasan file_type & jumlah kunci jawaban' },
          400: { description: 'Format file tidak didukung / tidak ada soal valid' },
          422: { description: 'Validasi baris/soal gagal (seluruh batch di-rollback)' },
        },
      },
    },
    '/admin/questions/{id}': {
      put: {
        tags: ['Admin'],
        summary: 'Ubah soal',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
      delete: {
        tags: ['Admin'],
        summary: 'Hapus soal',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/exam-settings': {
      get: { tags: ['Admin'], summary: 'Daftar setelan ujian per bidang', responses: { 200: { description: 'OK' } } },
    },
    '/admin/exam-settings/{moduleId}': {
      put: {
        tags: ['Admin'],
        summary: 'Perbarui setelan ujian bidang',
        parameters: [{ name: 'moduleId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/admin/results': {
      get: { tags: ['Admin'], summary: 'Daftar hasil ujian siswa (dengan filter)', responses: { 200: { description: 'OK' } } },
    },
    '/admin/results/export': {
      get: {
        tags: ['Admin'],
        summary: 'Ekspor hasil ujian ke Excel (.xlsx) atau CSV (?format=csv)',
        responses: { 200: { description: 'File unduhan' } },
      },
    },
  },
};
