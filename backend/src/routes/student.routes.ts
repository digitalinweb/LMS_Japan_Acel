import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { Database } from '../db/client';
import { assertModuleContentAccess, getUserModulesMenu } from '../services/access.service';
import { finalizeExpiredAttemptsForUser, getExamSettingsForModule } from '../services/exam.service';
import { asyncHandler } from '../utils/errors';

const kanaQuerySchema = z.object({
  type: z.enum(['hiragana', 'katakana']),
});

export function createStudentRouter(db: Database, requireAuth: RequestHandler): Router {
  const router = Router();

  router.get(
    '/me/modules',
    requireAuth,
    asyncHandler(async (req, res) => {
      const modules = await getUserModulesMenu(db, req.user!);
      res.json(modules);
    }),
  );

  router.get(
    '/kana',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { type } = kanaQuerySchema.parse(req.query);
      await assertModuleContentAccess(db, req.user!, type);

      const result = await db.query(
        `SELECT id, type, char, romaji, audio_url, stroke_url, row_group, sort_order
         FROM kana
         WHERE type = $1
         ORDER BY sort_order ASC, id ASC`,
        [type],
      );
      res.json(result.rows);
    }),
  );

  router.get(
    '/modules/:idOrSlug/lessons',
    requireAuth,
    asyncHandler(async (req, res) => {
      const mod = await assertModuleContentAccess(db, req.user!, req.params.idOrSlug);

      const lessonsRes = await db.query<{
        id: number;
        module_id: number;
        title: string;
        content: string;
        image_url: string | null;
        audio_url: string | null;
        sort_order: number;
      }>(
        `SELECT id, module_id, title, content, image_url, audio_url, sort_order
         FROM lessons
         WHERE module_id = $1
         ORDER BY sort_order ASC, id ASC`,
        [mod.id],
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
           FROM lesson_vocabularies
           WHERE lesson_id IN (${placeholders})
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
        lessonsRes.rows.map((lesson) => ({
          ...lesson,
          vocabularies: vocabMap.get(lesson.id) ?? [],
        })),
      );
    }),
  );

  router.get(
    '/modules/:idOrSlug/exam-info',
    requireAuth,
    asyncHandler(async (req, res) => {
      const mod = await assertModuleContentAccess(db, req.user!, req.params.idOrSlug);
      await finalizeExpiredAttemptsForUser(db, req.user!.id);

      const settings = await getExamSettingsForModule(db, mod.id);
      const countRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM questions WHERE module_id = $1`,
        [mod.id],
      );
      const activeRes = await db.query<{ id: number; expires_at: string | Date }>(
        `SELECT id, expires_at FROM exam_attempts
         WHERE user_id = $1 AND module_id = $2 AND submitted_at IS NULL AND expires_at > NOW()
         ORDER BY started_at DESC LIMIT 1`,
        [req.user!.id, mod.id],
      );

      res.json({
        module_id: mod.id,
        module_slug: mod.slug,
        module_name: mod.name,
        duration_minutes: settings.duration_minutes,
        pass_score: settings.pass_score,
        question_count: settings.question_count,
        allow_retake: settings.allow_retake,
        available_questions: Number(countRes.rows[0]?.count ?? 0),
        active_attempt_id: activeRes.rows[0]?.id ?? null,
        active_expires_at: activeRes.rows[0]
          ? new Date(activeRes.rows[0].expires_at).toISOString()
          : null,
      });
    }),
  );

  router.get(
    '/me/exams',
    requireAuth,
    asyncHandler(async (req, res) => {
      await finalizeExpiredAttemptsForUser(db, req.user!.id);

      const result = await db.query<{
        attempt_id: number;
        module_id: number;
        module_slug: string;
        module_name: string;
        started_at: string | Date;
        expires_at: string | Date;
        submitted_at: string | Date | null;
        score: number | null;
        passed: boolean | null;
        total_questions: number;
        correct_count: number | null;
      }>(
        `SELECT ea.id AS attempt_id, ea.module_id, m.slug AS module_slug, m.name AS module_name,
                ea.started_at, ea.expires_at, ea.submitted_at, ea.score, ea.passed,
                ea.total_questions, ea.correct_count
         FROM exam_attempts ea
         JOIN modules m ON m.id = ea.module_id
         WHERE ea.user_id = $1
         ORDER BY ea.started_at DESC, ea.id DESC`,
        [req.user!.id],
      );

      res.json(
        result.rows.map((row) => ({
          attempt_id: row.attempt_id,
          module_id: row.module_id,
          module_slug: row.module_slug,
          module_name: row.module_name,
          started_at: new Date(row.started_at).toISOString(),
          expires_at: new Date(row.expires_at).toISOString(),
          submitted_at: row.submitted_at ? new Date(row.submitted_at).toISOString() : null,
          score: row.score,
          passed: row.passed,
          total_questions: row.total_questions,
          correct_count: row.correct_count,
          status: row.submitted_at ? 'submitted' : 'in_progress',
        })),
      );
    }),
  );

  return router;
}
