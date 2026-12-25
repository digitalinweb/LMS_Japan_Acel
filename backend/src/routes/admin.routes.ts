import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { RequestHandler, Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { AppConfig } from '../config/env';
import { Database } from '../db/client';
import { requireRole } from '../middleware/auth';
import { getAllModules, resolveModule } from '../services/access.service';
import { AppError, asyncHandler, parsePositiveInt } from '../utils/errors';

const packageAssignmentSchema = z.object({
  package_id: z.number().int().positive(),
  expired_at: z.string().datetime({ offset: true }).nullable().optional(),
});

const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi.'),
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(6, 'Password minimal 6 karakter.'),
  role: z.enum(['student', 'admin']).optional().default('student'),
  is_active: z.boolean().optional().default(true),
  packages: z.array(packageAssignmentSchema).optional().default([]),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(1).optional(),
  email: z.string().trim().email().optional(),
  role: z.enum(['student', 'admin']).optional(),
  is_active: z.boolean().optional(),
  packages: z.array(packageAssignmentSchema).optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password baru minimal 6 karakter.'),
});

const createPackageSchema = z.object({
  name: z.string().trim().min(1, 'Nama paket wajib diisi.'),
  module_ids: z.array(z.number().int().positive()).default([]),
});

const updatePackageSchema = z.object({
  name: z.string().trim().min(1).optional(),
  module_ids: z.array(z.number().int().positive()).optional(),
});

const vocabularySchema = z.object({
  kanji: z.string().trim().min(1),
  furigana: z.string().trim().optional().default(''),
  meaning: z.string().trim().min(1),
  sort_order: z.number().int().optional(),
});

const createLessonSchema = z.object({
  module_id: z.number().int().positive(),
  title: z.string().trim().min(1, 'Judul bab wajib diisi.'),
  content: z.string().optional().default(''),
  image_url: z.string().trim().nullable().optional(),
  audio_url: z.string().trim().nullable().optional(),
  sort_order: z.number().int().optional().default(0),
  vocabularies: z.array(vocabularySchema).optional().default([]),
});

const updateLessonSchema = z.object({
  module_id: z.number().int().positive().optional(),
  title: z.string().trim().min(1).optional(),
  content: z.string().optional(),
  image_url: z.string().trim().nullable().optional(),
  audio_url: z.string().trim().nullable().optional(),
  sort_order: z.number().int().optional(),
  vocabularies: z.array(vocabularySchema).optional(),
});

const reorderLessonsSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.number().int().positive(),
        sort_order: z.number().int(),
      }),
    )
    .min(1),
});

const updateKanaSchema = z.object({
  romaji: z.string().trim().min(1).optional(),
  audio_url: z.string().trim().nullable().optional(),
  stroke_url: z.string().trim().nullable().optional(),
  row_group: z.string().trim().optional(),
  sort_order: z.number().int().optional(),
});

const questionOptionSchema = z.object({
  text: z.string().trim().min(1, 'Teks opsi wajib diisi.'),
  is_correct: z.boolean(),
});

const questionBodySchema = z
  .object({
    module_id: z.number().int().positive(),
    text: z.string().trim().min(1, 'Teks soal wajib diisi.'),
    image_url: z.string().trim().nullable().optional(),
    explanation: z.string().optional().default(''),
    options: z.array(questionOptionSchema).length(4, 'Soal wajib memiliki tepat 4 opsi.'),
  })
  .refine((data) => data.options.filter((o) => o.is_correct).length === 1, {
    message: 'Harus ada tepat 1 opsi yang ditandai sebagai kunci jawaban benar.',
    path: ['options'],
  });

const updateExamSettingsSchema = z.object({
  duration_minutes: z.number().int().min(1).max(360),
  pass_score: z.number().int().min(0).max(100),
  question_count: z.number().int().min(1).max(500),
  allow_retake: z.boolean(),
});

const ALLOWED_MEDIA_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/webm',
]);

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') return value.text.trim();
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim();
    }
    if ('result' in value && value.result !== undefined) return String(value.result).trim();
  }
  return '';
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createAdminRouter(
  db: Database,
  config: AppConfig,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  fs.mkdirSync(config.uploadDir, { recursive: true });

  const mediaUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
        const randomName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
        cb(null, randomName);
      },
    }),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MEDIA_MIMES.has(file.mimetype)) {
        cb(new AppError(400, 'INVALID_FILE', `Tipe file tidak didukung: ${file.mimetype}`));
        return;
      }
      cb(null, true);
    },
  });

  const excelUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (ext !== '.xlsx') {
        cb(new AppError(400, 'INVALID_FILE', 'File impor harus berformat .xlsx.'));
        return;
      }
      cb(null, true);
    },
  });

  // ── Media Upload ─────────────────────────────────────────────────────────────
  router.post(
    '/uploads',
    mediaUpload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        throw new AppError(400, 'INVALID_FILE', 'Field file wajib diisi.');
      }
      res.status(201).json({
        url: `/uploads/${req.file.filename}`,
        filename: req.file.filename,
        original_name: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
      });
    }),
  );

  // ── Modules ──────────────────────────────────────────────────────────────────
  router.get(
    '/modules',
    asyncHandler(async (_req, res) => {
      const modules = await getAllModules(db);
      res.json(modules);
    }),
  );

  // ── Users ────────────────────────────────────────────────────────────────────
  const fetchUserWithPackages = async (userId: number) => {
    const userRes = await db.query<{
      id: number;
      name: string;
      email: string;
      role: 'student' | 'admin';
      is_active: boolean;
      created_at: string | Date;
      updated_at: string | Date;
    }>(
      `SELECT id, name, email, role, is_active, created_at, updated_at FROM users WHERE id = $1`,
      [userId],
    );
    if (userRes.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'User tidak ditemukan.');
    }
    const pkgRes = await db.query<{
      package_id: number;
      package_name: string;
      expired_at: string | Date | null;
    }>(
      `SELECT up.package_id, p.name AS package_name, up.expired_at
       FROM user_packages up
       JOIN packages p ON p.id = up.package_id
       WHERE up.user_id = $1
       ORDER BY p.name ASC`,
      [userId],
    );
    const u = userRes.rows[0];
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      is_active: u.is_active,
      created_at: new Date(u.created_at).toISOString(),
      updated_at: new Date(u.updated_at).toISOString(),
      packages: pkgRes.rows.map((p) => ({
        package_id: p.package_id,
        package_name: p.package_name,
        expired_at: p.expired_at ? new Date(p.expired_at).toISOString() : null,
      })),
    };
  };

  router.get(
    '/users',
    asyncHandler(async (_req, res) => {
      const usersRes = await db.query<{
        id: number;
        name: string;
        email: string;
        role: 'student' | 'admin';
        is_active: boolean;
        created_at: string | Date;
        updated_at: string | Date;
      }>(
        `SELECT id, name, email, role, is_active, created_at, updated_at
         FROM users
         ORDER BY id ASC`,
      );

      const pkgsRes = await db.query<{
        user_id: number;
        package_id: number;
        package_name: string;
        expired_at: string | Date | null;
      }>(
        `SELECT up.user_id, up.package_id, p.name AS package_name, up.expired_at
         FROM user_packages up
         JOIN packages p ON p.id = up.package_id
         ORDER BY p.name ASC`,
      );

      const pkgMap = new Map<
        number,
        Array<{ package_id: number; package_name: string; expired_at: string | null }>
      >();
      for (const p of pkgsRes.rows) {
        const list = pkgMap.get(p.user_id) ?? [];
        list.push({
          package_id: p.package_id,
          package_name: p.package_name,
          expired_at: p.expired_at ? new Date(p.expired_at).toISOString() : null,
        });
        pkgMap.set(p.user_id, list);
      }

      res.json(
        usersRes.rows.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          is_active: u.is_active,
          created_at: new Date(u.created_at).toISOString(),
          updated_at: new Date(u.updated_at).toISOString(),
          packages: pkgMap.get(u.id) ?? [],
        })),
      );
    }),
  );

  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      const body = createUserSchema.parse(req.body);
      const email = body.email.toLowerCase();

      const existing = await db.query(`SELECT id FROM users WHERE email = $1`, [email]);
      if (existing.rows.length > 0) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar.');
      }

      const passwordHash = await bcrypt.hash(body.password, 10);

      const userId = await db.withTransaction(async (tx) => {
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO users (name, email, password_hash, role, is_active)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [body.name, email, passwordHash, body.role, body.is_active],
        );
        const newId = inserted.rows[0].id;
        for (const pkg of body.packages) {
          await tx.query(
            `INSERT INTO user_packages (user_id, package_id, expired_at)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, package_id) DO UPDATE SET expired_at = EXCLUDED.expired_at`,
            [newId, pkg.package_id, pkg.expired_at ?? null],
          );
        }
        return newId;
      });

      const created = await fetchUserWithPackages(userId);
      res.status(201).json(created);
    }),
  );

  router.put(
    '/users/:id',
    asyncHandler(async (req, res) => {
      const userId = parsePositiveInt(req.params.id, 'id');
      const body = updateUserSchema.parse(req.body);

      const existing = await db.query<{ id: number }>(`SELECT id FROM users WHERE id = $1`, [userId]);
      if (existing.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'User tidak ditemukan.');
      }

      if (body.email) {
        const dup = await db.query<{ id: number }>(
          `SELECT id FROM users WHERE email = $1 AND id <> $2`,
          [body.email.toLowerCase(), userId],
        );
        if (dup.rows.length > 0) {
          throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah digunakan oleh akun lain.');
        }
      }

      await db.withTransaction(async (tx) => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (body.name !== undefined) {
          params.push(body.name);
          sets.push(`name = $${params.length}`);
        }
        if (body.email !== undefined) {
          params.push(body.email.toLowerCase());
          sets.push(`email = $${params.length}`);
        }
        if (body.role !== undefined) {
          params.push(body.role);
          sets.push(`role = $${params.length}`);
        }
        if (body.is_active !== undefined) {
          params.push(body.is_active);
          sets.push(`is_active = $${params.length}`);
        }

        if (sets.length > 0) {
          sets.push('updated_at = NOW()');
          params.push(userId);
          await tx.query(
            `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length}`,
            params,
          );
        }

        if (body.packages !== undefined) {
          await tx.query(`DELETE FROM user_packages WHERE user_id = $1`, [userId]);
          for (const pkg of body.packages) {
            await tx.query(
              `INSERT INTO user_packages (user_id, package_id, expired_at)
               VALUES ($1, $2, $3)
               ON CONFLICT (user_id, package_id) DO UPDATE SET expired_at = EXCLUDED.expired_at`,
              [userId, pkg.package_id, pkg.expired_at ?? null],
            );
          }
        }
      });

      const updated = await fetchUserWithPackages(userId);
      res.json(updated);
    }),
  );

  router.post(
    '/users/:id/reset-password',
    asyncHandler(async (req, res) => {
      const userId = parsePositiveInt(req.params.id, 'id');
      const { password } = resetPasswordSchema.parse(req.body);
      const passwordHash = await bcrypt.hash(password, 10);

      const result = await db.query(
        `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 RETURNING id`,
        [passwordHash, userId],
      );
      if (result.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'User tidak ditemukan.');
      }
      res.json({ ok: true });
    }),
  );

  // ── Packages ─────────────────────────────────────────────────────────────────
  const fetchPackageById = async (packageId: number) => {
    const pkgRes = await db.query<{
      id: number;
      name: string;
      created_at: string | Date;
      updated_at: string | Date;
    }>(`SELECT id, name, created_at, updated_at FROM packages WHERE id = $1`, [packageId]);
    if (pkgRes.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Paket tidak ditemukan.');
    }
    const modRes = await db.query<{ module_id: number }>(
      `SELECT module_id FROM package_modules WHERE package_id = $1 ORDER BY module_id ASC`,
      [packageId],
    );
    const p = pkgRes.rows[0];
    return {
      id: p.id,
      name: p.name,
      module_ids: modRes.rows.map((r) => r.module_id),
      created_at: new Date(p.created_at).toISOString(),
      updated_at: new Date(p.updated_at).toISOString(),
    };
  };

  router.get(
    '/packages',
    asyncHandler(async (_req, res) => {
      const pkgRes = await db.query<{
        id: number;
        name: string;
        created_at: string | Date;
        updated_at: string | Date;
      }>(`SELECT id, name, created_at, updated_at FROM packages ORDER BY id ASC`);
      const modRes = await db.query<{ package_id: number; module_id: number }>(
        `SELECT package_id, module_id FROM package_modules ORDER BY module_id ASC`,
      );
      const map = new Map<number, number[]>();
      for (const row of modRes.rows) {
        const list = map.get(row.package_id) ?? [];
        list.push(row.module_id);
        map.set(row.package_id, list);
      }
      res.json(
        pkgRes.rows.map((p) => ({
          id: p.id,
          name: p.name,
          module_ids: map.get(p.id) ?? [],
          created_at: new Date(p.created_at).toISOString(),
          updated_at: new Date(p.updated_at).toISOString(),
        })),
      );
    }),
  );

  router.post(
    '/packages',
    asyncHandler(async (req, res) => {
      const body = createPackageSchema.parse(req.body);
      const pkgId = await db.withTransaction(async (tx) => {
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO packages (name) VALUES ($1) RETURNING id`,
          [body.name],
        );
        const newId = inserted.rows[0].id;
        for (const moduleId of Array.from(new Set(body.module_ids))) {
          await tx.query(
            `INSERT INTO package_modules (package_id, module_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [newId, moduleId],
          );
        }
        return newId;
      });
      res.status(201).json(await fetchPackageById(pkgId));
    }),
  );

  router.put(
    '/packages/:id',
    asyncHandler(async (req, res) => {
      const pkgId = parsePositiveInt(req.params.id, 'id');
      const body = updatePackageSchema.parse(req.body);

      const existing = await db.query(`SELECT id FROM packages WHERE id = $1`, [pkgId]);
      if (existing.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Paket tidak ditemukan.');
      }

      await db.withTransaction(async (tx) => {
        if (body.name !== undefined) {
          await tx.query(`UPDATE packages SET name = $1, updated_at = NOW() WHERE id = $2`, [
            body.name,
            pkgId,
          ]);
        }
        if (body.module_ids !== undefined) {
          await tx.query(`DELETE FROM package_modules WHERE package_id = $1`, [pkgId]);
          for (const moduleId of Array.from(new Set(body.module_ids))) {
            await tx.query(
              `INSERT INTO package_modules (package_id, module_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [pkgId, moduleId],
            );
          }
        }
      });

      res.json(await fetchPackageById(pkgId));
    }),
  );

  router.delete(
    '/packages/:id',
    asyncHandler(async (req, res) => {
      const pkgId = parsePositiveInt(req.params.id, 'id');
      const result = await db.query(`DELETE FROM packages WHERE id = $1 RETURNING id`, [pkgId]);
      if (result.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Paket tidak ditemukan.');
      }
      res.json({ ok: true });
    }),
  );

  // ── Lessons ──────────────────────────────────────────────────────────────────
  const fetchLessonById = async (lessonId: number) => {
    const lessonRes = await db.query<{
      id: number;
      module_id: number;
      title: string;
      content: string;
      image_url: string | null;
      audio_url: string | null;
      sort_order: number;
    }>(
      `SELECT id, module_id, title, content, image_url, audio_url, sort_order
       FROM lessons WHERE id = $1`,
      [lessonId],
    );
    if (lessonRes.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Materi tidak ditemukan.');
    }
    const vocabRes = await db.query<{
      id: number;
      kanji: string;
      furigana: string;
      meaning: string;
      sort_order: number;
    }>(
      `SELECT id, kanji, furigana, meaning, sort_order
       FROM lesson_vocabularies WHERE lesson_id = $1 ORDER BY sort_order ASC, id ASC`,
      [lessonId],
    );
    return {
      ...lessonRes.rows[0],
      vocabularies: vocabRes.rows,
    };
  };

  router.get(
    '/lessons',
    asyncHandler(async (req, res) => {
      const moduleFilter = req.query.module_id ? String(req.query.module_id) : null;
      const lessonsRes = moduleFilter
        ? await db.query<{
            id: number;
            module_id: number;
            title: string;
            content: string;
            image_url: string | null;
            audio_url: string | null;
            sort_order: number;
          }>(
            `SELECT id, module_id, title, content, image_url, audio_url, sort_order
             FROM lessons WHERE module_id = $1 ORDER BY sort_order ASC, id ASC`,
            [parsePositiveInt(moduleFilter, 'module_id')],
          )
        : await db.query<{
            id: number;
            module_id: number;
            title: string;
            content: string;
            image_url: string | null;
            audio_url: string | null;
            sort_order: number;
          }>(
            `SELECT id, module_id, title, content, image_url, audio_url, sort_order
             FROM lessons ORDER BY module_id ASC, sort_order ASC, id ASC`,
          );

      const lessonIds = lessonsRes.rows.map((l) => l.id);
      const vocabMap = new Map<
        number,
        Array<{ id: number; kanji: string; furigana: string; meaning: string; sort_order: number }>
      >();
      if (lessonIds.length > 0) {
        const placeholders = lessonIds.map((_, i) => `$${i + 1}`).join(', ');
        const vocabRes = await db.query<{
          id: number;
          lesson_id: number;
          kanji: string;
          furigana: string;
          meaning: string;
          sort_order: number;
        }>(
          `SELECT id, lesson_id, kanji, furigana, meaning, sort_order
           FROM lesson_vocabularies WHERE lesson_id IN (${placeholders})
           ORDER BY sort_order ASC, id ASC`,
          lessonIds,
        );
        for (const v of vocabRes.rows) {
          const list = vocabMap.get(v.lesson_id) ?? [];
          list.push({
            id: v.id,
            kanji: v.kanji,
            furigana: v.furigana,
            meaning: v.meaning,
            sort_order: v.sort_order,
          });
          vocabMap.set(v.lesson_id, list);
        }
      }

      res.json(
        lessonsRes.rows.map((l) => ({
          ...l,
          vocabularies: vocabMap.get(l.id) ?? [],
        })),
      );
    }),
  );

  router.post(
    '/lessons',
    asyncHandler(async (req, res) => {
      const body = createLessonSchema.parse(req.body);
      const lessonId = await db.withTransaction(async (tx) => {
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO lessons (module_id, title, content, image_url, audio_url, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [
            body.module_id,
            body.title,
            body.content,
            body.image_url ?? null,
            body.audio_url ?? null,
            body.sort_order,
          ],
        );
        const newId = inserted.rows[0].id;
        for (let i = 0; i < body.vocabularies.length; i++) {
          const v = body.vocabularies[i];
          await tx.query(
            `INSERT INTO lesson_vocabularies (lesson_id, kanji, furigana, meaning, sort_order)
             VALUES ($1, $2, $3, $4, $5)`,
            [newId, v.kanji, v.furigana, v.meaning, v.sort_order ?? i + 1],
          );
        }
        return newId;
      });
      res.status(201).json(await fetchLessonById(lessonId));
    }),
  );

  router.put(
    '/lessons/reorder',
    asyncHandler(async (req, res) => {
      const { items } = reorderLessonsSchema.parse(req.body);
      await db.withTransaction(async (tx) => {
        for (const item of items) {
          await tx.query(
            `UPDATE lessons SET sort_order = $1, updated_at = NOW() WHERE id = $2`,
            [item.sort_order, item.id],
          );
        }
      });
      res.json({ ok: true, updated: items.length });
    }),
  );

  router.put(
    '/lessons/:id',
    asyncHandler(async (req, res) => {
      const lessonId = parsePositiveInt(req.params.id, 'id');
      const body = updateLessonSchema.parse(req.body);

      const existing = await db.query(`SELECT id FROM lessons WHERE id = $1`, [lessonId]);
      if (existing.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Materi tidak ditemukan.');
      }

      await db.withTransaction(async (tx) => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (body.module_id !== undefined) {
          params.push(body.module_id);
          sets.push(`module_id = $${params.length}`);
        }
        if (body.title !== undefined) {
          params.push(body.title);
          sets.push(`title = $${params.length}`);
        }
        if (body.content !== undefined) {
          params.push(body.content);
          sets.push(`content = $${params.length}`);
        }
        if (body.image_url !== undefined) {
          params.push(body.image_url);
          sets.push(`image_url = $${params.length}`);
        }
        if (body.audio_url !== undefined) {
          params.push(body.audio_url);
          sets.push(`audio_url = $${params.length}`);
        }
        if (body.sort_order !== undefined) {
          params.push(body.sort_order);
          sets.push(`sort_order = $${params.length}`);
        }

        if (sets.length > 0) {
          sets.push('updated_at = NOW()');
          params.push(lessonId);
          await tx.query(
            `UPDATE lessons SET ${sets.join(', ')} WHERE id = $${params.length}`,
            params,
          );
        }

        if (body.vocabularies !== undefined) {
          await tx.query(`DELETE FROM lesson_vocabularies WHERE lesson_id = $1`, [lessonId]);
          for (let i = 0; i < body.vocabularies.length; i++) {
            const v = body.vocabularies[i];
            await tx.query(
              `INSERT INTO lesson_vocabularies (lesson_id, kanji, furigana, meaning, sort_order)
               VALUES ($1, $2, $3, $4, $5)`,
              [lessonId, v.kanji, v.furigana, v.meaning, v.sort_order ?? i + 1],
            );
          }
        }
      });

      res.json(await fetchLessonById(lessonId));
    }),
  );

  router.delete(
    '/lessons/:id',
    asyncHandler(async (req, res) => {
      const lessonId = parsePositiveInt(req.params.id, 'id');
      const result = await db.query(`DELETE FROM lessons WHERE id = $1 RETURNING id`, [lessonId]);
      if (result.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Materi tidak ditemukan.');
      }
      res.json({ ok: true });
    }),
  );

  // ── Kana Update ──────────────────────────────────────────────────────────────
  router.put(
    '/kana/:id',
    asyncHandler(async (req, res) => {
      const kanaId = parsePositiveInt(req.params.id, 'id');
      const body = updateKanaSchema.parse(req.body);

      const sets: string[] = [];
      const params: unknown[] = [];

      if (body.romaji !== undefined) {
        params.push(body.romaji);
        sets.push(`romaji = $${params.length}`);
      }
      if (body.audio_url !== undefined) {
        params.push(body.audio_url);
        sets.push(`audio_url = $${params.length}`);
      }
      if (body.stroke_url !== undefined) {
        params.push(body.stroke_url);
        sets.push(`stroke_url = $${params.length}`);
      }
      if (body.row_group !== undefined) {
        params.push(body.row_group);
        sets.push(`row_group = $${params.length}`);
      }
      if (body.sort_order !== undefined) {
        params.push(body.sort_order);
        sets.push(`sort_order = $${params.length}`);
      }

      if (sets.length === 0) {
        const cur = await db.query(
          `SELECT id, type, char, romaji, audio_url, stroke_url, row_group, sort_order FROM kana WHERE id = $1`,
          [kanaId],
        );
        if (cur.rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Huruf kana tidak ditemukan.');
        res.json(cur.rows[0]);
        return;
      }

      params.push(kanaId);
      const updated = await db.query(
        `UPDATE kana SET ${sets.join(', ')} WHERE id = $${params.length}
         RETURNING id, type, char, romaji, audio_url, stroke_url, row_group, sort_order`,
        params,
      );
      if (updated.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Huruf kana tidak ditemukan.');
      }
      res.json(updated.rows[0]);
    }),
  );

  // ── Questions & Excel Import ─────────────────────────────────────────────────
  const fetchQuestionById = async (questionId: number) => {
    const qRes = await db.query<{
      id: number;
      module_id: number;
      text: string;
      image_url: string | null;
      explanation: string;
    }>(
      `SELECT id, module_id, text, image_url, explanation FROM questions WHERE id = $1`,
      [questionId],
    );
    if (qRes.rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Soal tidak ditemukan.');
    }
    const oRes = await db.query<{
      id: number;
      text: string;
      is_correct: boolean;
      sort_order: number;
    }>(
      `SELECT id, text, is_correct, sort_order FROM options WHERE question_id = $1 ORDER BY sort_order ASC, id ASC`,
      [questionId],
    );
    return {
      ...qRes.rows[0],
      options: oRes.rows,
    };
  };

  router.get(
    '/questions/template',
    asyncHandler(async (_req, res) => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Template Soal');
      sheet.columns = [
        { header: 'text', key: 'text', width: 45 },
        { header: 'image_url', key: 'image_url', width: 25 },
        { header: 'option_a', key: 'option_a', width: 22 },
        { header: 'option_b', key: 'option_b', width: 22 },
        { header: 'option_c', key: 'option_c', width: 22 },
        { header: 'option_d', key: 'option_d', width: 22 },
        { header: 'correct_option', key: 'correct_option', width: 16 },
        { header: 'explanation', key: 'explanation', width: 40 },
      ];
      sheet.addRow({
        text: 'Arti dari istilah 足場 (あしば) adalah …',
        image_url: '',
        option_a: 'Perancah',
        option_b: 'Pondasi',
        option_c: 'Atap',
        option_d: 'Tulangan',
        correct_option: 'A',
        explanation: '足場 (あしば) berarti perancah / scaffolding.',
      });

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="template-impor-soal.xlsx"');
      res.send(Buffer.from(buffer));
    }),
  );

  router.post(
    '/questions/import',
    excelUpload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        throw new AppError(400, 'INVALID_FILE', 'File Excel (.xlsx) wajib diunggah pada field file.');
      }
      const rawModuleId = req.body?.module_id;
      if (!rawModuleId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Field module_id wajib diisi.');
      }
      const mod = await resolveModule(db, String(rawModuleId));

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(req.file.buffer as unknown as ArrayBuffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        throw new AppError(400, 'INVALID_FILE', 'Workbook Excel kosong.');
      }

      const headerRow = sheet.getRow(1);
      const headers = new Map<string, number>();
      headerRow.eachCell((cell, colNumber) => {
        const key = cellToString(cell.value).toLowerCase();
        if (key) headers.set(key, colNumber);
      });

      const requiredHeaders = [
        'text',
        'option_a',
        'option_b',
        'option_c',
        'option_d',
        'correct_option',
      ];
      const missingHeaders = requiredHeaders.filter((h) => !headers.has(h));
      if (missingHeaders.length > 0) {
        throw new AppError(
          422,
          'IMPORT_VALIDATION_ERROR',
          `Kolom wajib tidak ditemukan: ${missingHeaders.join(', ')}`,
          { missing_headers: missingHeaders },
        );
      }

      const parsedRows: Array<{
        text: string;
        image_url: string | null;
        options: string[];
        correctIndex: number;
        explanation: string;
      }> = [];
      const rowErrors: Array<{ row: number; message: string }> = [];

      const letterToIndex: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

      for (let r = 2; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const text = cellToString(row.getCell(headers.get('text')!).value);
        const optA = cellToString(row.getCell(headers.get('option_a')!).value);
        const optB = cellToString(row.getCell(headers.get('option_b')!).value);
        const optC = cellToString(row.getCell(headers.get('option_c')!).value);
        const optD = cellToString(row.getCell(headers.get('option_d')!).value);
        const correctRaw = cellToString(row.getCell(headers.get('correct_option')!).value).toUpperCase();
        const imageUrl = headers.has('image_url')
          ? cellToString(row.getCell(headers.get('image_url')!).value)
          : '';
        const explanation = headers.has('explanation')
          ? cellToString(row.getCell(headers.get('explanation')!).value)
          : '';

        // Skip completely empty trailing rows
        if (!text && !optA && !optB && !optC && !optD && !correctRaw) {
          continue;
        }

        if (!text) {
          rowErrors.push({ row: r, message: 'Kolom text tidak boleh kosong.' });
          continue;
        }
        if (!optA || !optB || !optC || !optD) {
          rowErrors.push({ row: r, message: 'Keempat opsi (option_a s.d. option_d) wajib diisi.' });
          continue;
        }
        if (!(correctRaw in letterToIndex)) {
          rowErrors.push({
            row: r,
            message: `Kolom correct_option harus A, B, C, atau D (diterima: "${correctRaw}").`,
          });
          continue;
        }

        parsedRows.push({
          text,
          image_url: imageUrl || null,
          options: [optA, optB, optC, optD],
          correctIndex: letterToIndex[correctRaw],
          explanation,
        });
      }

      if (rowErrors.length > 0) {
        throw new AppError(
          422,
          'IMPORT_VALIDATION_ERROR',
          `Terdapat ${rowErrors.length} baris tidak valid. Tidak ada data yang diimpor.`,
          { errors: rowErrors },
        );
      }

      if (parsedRows.length === 0) {
        throw new AppError(400, 'INVALID_FILE', 'Tidak ada baris soal untuk diimpor.');
      }

      await db.withTransaction(async (tx) => {
        for (const item of parsedRows) {
          const inserted = await tx.query<{ id: number }>(
            `INSERT INTO questions (module_id, text, image_url, explanation)
             VALUES ($1, $2, $3, $4)
             RETURNING id`,
            [mod.id, item.text, item.image_url, item.explanation],
          );
          const qId = inserted.rows[0].id;
          for (let i = 0; i < 4; i++) {
            await tx.query(
              `INSERT INTO options (question_id, text, is_correct, sort_order)
               VALUES ($1, $2, $3, $4)`,
              [qId, item.options[i], i === item.correctIndex, i + 1],
            );
          }
        }
      });

      res.status(201).json({
        imported_count: parsedRows.length,
        module_id: mod.id,
        module_slug: mod.slug,
      });
    }),
  );

  router.get(
    '/questions',
    asyncHandler(async (req, res) => {
      const page = req.query.page ? parsePositiveInt(String(req.query.page), 'page') : 1;
      const limit = Math.min(
        100,
        req.query.limit ? parsePositiveInt(String(req.query.limit), 'limit') : 20,
      );
      const offset = (page - 1) * limit;

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (req.query.module_id) {
        params.push(parsePositiveInt(String(req.query.module_id), 'module_id'));
        conditions.push(`module_id = $${params.length}`);
      }
      if (req.query.search && String(req.query.search).trim()) {
        params.push(`%${String(req.query.search).trim()}%`);
        conditions.push(`text ILIKE $${params.length}`);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM questions ${whereSql}`,
        params,
      );
      const total = Number(countRes.rows[0]?.count ?? 0);

      const qRes = await db.query<{
        id: number;
        module_id: number;
        text: string;
        image_url: string | null;
        explanation: string;
      }>(
        `SELECT id, module_id, text, image_url, explanation
         FROM questions ${whereSql}
         ORDER BY id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );

      const qIds = qRes.rows.map((q) => q.id);
      const optMap = new Map<
        number,
        Array<{ id: number; text: string; is_correct: boolean; sort_order: number }>
      >();
      if (qIds.length > 0) {
        const placeholders = qIds.map((_, i) => `$${i + 1}`).join(', ');
        const oRes = await db.query<{
          id: number;
          question_id: number;
          text: string;
          is_correct: boolean;
          sort_order: number;
        }>(
          `SELECT id, question_id, text, is_correct, sort_order
           FROM options WHERE question_id IN (${placeholders})
           ORDER BY sort_order ASC, id ASC`,
          qIds,
        );
        for (const o of oRes.rows) {
          const list = optMap.get(o.question_id) ?? [];
          list.push({
            id: o.id,
            text: o.text,
            is_correct: o.is_correct,
            sort_order: o.sort_order,
          });
          optMap.set(o.question_id, list);
        }
      }

      res.json({
        data: qRes.rows.map((q) => ({
          ...q,
          options: optMap.get(q.id) ?? [],
        })),
        pagination: {
          page,
          limit,
          total,
          total_pages: Math.ceil(total / limit),
        },
      });
    }),
  );

  router.post(
    '/questions',
    asyncHandler(async (req, res) => {
      const body = questionBodySchema.parse(req.body);
      const questionId = await db.withTransaction(async (tx) => {
        const inserted = await tx.query<{ id: number }>(
          `INSERT INTO questions (module_id, text, image_url, explanation)
           VALUES ($1, $2, $3, $4)
           RETURNING id`,
          [body.module_id, body.text, body.image_url ?? null, body.explanation],
        );
        const qId = inserted.rows[0].id;
        for (let i = 0; i < body.options.length; i++) {
          const opt = body.options[i];
          await tx.query(
            `INSERT INTO options (question_id, text, is_correct, sort_order)
             VALUES ($1, $2, $3, $4)`,
            [qId, opt.text, opt.is_correct, i + 1],
          );
        }
        return qId;
      });
      res.status(201).json(await fetchQuestionById(questionId));
    }),
  );

  router.put(
    '/questions/:id',
    asyncHandler(async (req, res) => {
      const questionId = parsePositiveInt(req.params.id, 'id');
      const body = questionBodySchema.parse(req.body);

      const existing = await db.query(`SELECT id FROM questions WHERE id = $1`, [questionId]);
      if (existing.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Soal tidak ditemukan.');
      }

      await db.withTransaction(async (tx) => {
        await tx.query(
          `UPDATE questions
           SET module_id = $1, text = $2, image_url = $3, explanation = $4, updated_at = NOW()
           WHERE id = $5`,
          [body.module_id, body.text, body.image_url ?? null, body.explanation, questionId],
        );
        await tx.query(`DELETE FROM options WHERE question_id = $1`, [questionId]);
        for (let i = 0; i < body.options.length; i++) {
          const opt = body.options[i];
          await tx.query(
            `INSERT INTO options (question_id, text, is_correct, sort_order)
             VALUES ($1, $2, $3, $4)`,
            [questionId, opt.text, opt.is_correct, i + 1],
          );
        }
      });

      res.json(await fetchQuestionById(questionId));
    }),
  );

  router.delete(
    '/questions/:id',
    asyncHandler(async (req, res) => {
      const questionId = parsePositiveInt(req.params.id, 'id');
      const result = await db.query(`DELETE FROM questions WHERE id = $1 RETURNING id`, [
        questionId,
      ]);
      if (result.rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Soal tidak ditemukan.');
      }
      res.json({ ok: true });
    }),
  );

  // ── Exam Settings ────────────────────────────────────────────────────────────
  router.get(
    '/exam-settings',
    asyncHandler(async (_req, res) => {
      const result = await db.query<{
        module_id: number;
        module_slug: string;
        module_name: string;
        duration_minutes: number;
        pass_score: number;
        question_count: number;
        allow_retake: boolean;
        updated_at: string | Date;
      }>(
        `SELECT es.module_id, m.slug AS module_slug, m.name AS module_name,
                es.duration_minutes, es.pass_score, es.question_count, es.allow_retake, es.updated_at
         FROM exam_settings es
         JOIN modules m ON m.id = es.module_id
         ORDER BY m.sort_order ASC, m.id ASC`,
      );
      res.json(
        result.rows.map((r) => ({
          ...r,
          updated_at: new Date(r.updated_at).toISOString(),
        })),
      );
    }),
  );

  router.put(
    '/exam-settings/:moduleId',
    asyncHandler(async (req, res) => {
      const mod = await resolveModule(db, req.params.moduleId);
      const body = updateExamSettingsSchema.parse(req.body);

      const result = await db.query<{
        module_id: number;
        duration_minutes: number;
        pass_score: number;
        question_count: number;
        allow_retake: boolean;
        updated_at: string | Date;
      }>(
        `INSERT INTO exam_settings (module_id, duration_minutes, pass_score, question_count, allow_retake, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (module_id) DO UPDATE
         SET duration_minutes = EXCLUDED.duration_minutes,
             pass_score = EXCLUDED.pass_score,
             question_count = EXCLUDED.question_count,
             allow_retake = EXCLUDED.allow_retake,
             updated_at = NOW()
         RETURNING module_id, duration_minutes, pass_score, question_count, allow_retake, updated_at`,
        [mod.id, body.duration_minutes, body.pass_score, body.question_count, body.allow_retake],
      );

      res.json({
        ...result.rows[0],
        module_slug: mod.slug,
        module_name: mod.name,
        updated_at: new Date(result.rows[0].updated_at).toISOString(),
      });
    }),
  );

  // ── Results & Export ─────────────────────────────────────────────────────────
  const queryResults = async (query: Record<string, unknown>) => {
    const conditions: string[] = ['ea.submitted_at IS NOT NULL'];
    const params: unknown[] = [];

    if (query.module_id) {
      params.push(parsePositiveInt(String(query.module_id), 'module_id'));
      conditions.push(`ea.module_id = $${params.length}`);
    }
    if (query.user_id) {
      params.push(parsePositiveInt(String(query.user_id), 'user_id'));
      conditions.push(`ea.user_id = $${params.length}`);
    }
    if (query.passed === 'true' || query.passed === 'false') {
      params.push(query.passed === 'true');
      conditions.push(`ea.passed = $${params.length}`);
    }
    if (query.from) {
      params.push(String(query.from));
      conditions.push(`ea.submitted_at >= $${params.length}::timestamptz`);
    }
    if (query.to) {
      params.push(String(query.to));
      conditions.push(`ea.submitted_at <= $${params.length}::timestamptz`);
    }

    const res = await db.query<{
      attempt_id: number;
      user_id: number;
      user_name: string;
      user_email: string;
      module_id: number;
      module_slug: string;
      module_name: string;
      started_at: string | Date;
      submitted_at: string | Date;
      score: number;
      passed: boolean;
      correct_count: number;
      total_questions: number;
      pass_score: number;
    }>(
      `SELECT ea.id AS attempt_id, ea.user_id, u.name AS user_name, u.email AS user_email,
              ea.module_id, m.slug AS module_slug, m.name AS module_name,
              ea.started_at, ea.submitted_at, ea.score, ea.passed,
              ea.correct_count, ea.total_questions, ea.pass_score_snapshot AS pass_score
       FROM exam_attempts ea
       JOIN users u ON u.id = ea.user_id
       JOIN modules m ON m.id = ea.module_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ea.submitted_at DESC, ea.id DESC`,
      params,
    );

    return res.rows.map((r) => ({
      attempt_id: r.attempt_id,
      user_id: r.user_id,
      user_name: r.user_name,
      user_email: r.user_email,
      module_id: r.module_id,
      module_slug: r.module_slug,
      module_name: r.module_name,
      started_at: new Date(r.started_at).toISOString(),
      submitted_at: new Date(r.submitted_at).toISOString(),
      score: r.score,
      passed: r.passed,
      correct_count: r.correct_count,
      total_questions: r.total_questions,
      pass_score: r.pass_score,
    }));
  };

  router.get(
    '/results',
    asyncHandler(async (req, res) => {
      const rows = await queryResults(req.query as Record<string, unknown>);
      res.json(rows);
    }),
  );

  router.get(
    '/results/export',
    asyncHandler(async (req, res) => {
      const rows = await queryResults(req.query as Record<string, unknown>);
      const format = String(req.query.format || 'xlsx').toLowerCase();

      if (format === 'csv') {
        const header = [
          'attempt_id',
          'user_name',
          'user_email',
          'module_name',
          'submitted_at',
          'correct_count',
          'total_questions',
          'score',
          'status',
        ].join(',');
        const lines = rows.map((r) =>
          [
            r.attempt_id,
            r.user_name,
            r.user_email,
            r.module_name,
            r.submitted_at,
            r.correct_count,
            r.total_questions,
            r.score,
            r.passed ? 'Lulus' : 'Belum lulus',
          ]
            .map(escapeCsvCell)
            .join(','),
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="hasil-ujian-lms-acel.csv"');
        res.send([header, ...lines].join('\n'));
        return;
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Hasil Ujian');
      sheet.columns = [
        { header: 'ID Attempt', key: 'attempt_id', width: 12 },
        { header: 'Nama Siswa', key: 'user_name', width: 24 },
        { header: 'Email', key: 'user_email', width: 28 },
        { header: 'Bidang', key: 'module_name', width: 20 },
        { header: 'Waktu Kirim', key: 'submitted_at', width: 26 },
        { header: 'Benar', key: 'correct_count', width: 10 },
        { header: 'Total Soal', key: 'total_questions', width: 12 },
        { header: 'Skor', key: 'score', width: 10 },
        { header: 'Batas Lulus', key: 'pass_score', width: 12 },
        { header: 'Status', key: 'status', width: 14 },
      ];
      for (const r of rows) {
        sheet.addRow({
          ...r,
          status: r.passed ? 'Lulus' : 'Belum lulus',
        });
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="hasil-ujian-lms-acel.xlsx"');
      res.send(Buffer.from(buffer));
    }),
  );

  return router;
}
