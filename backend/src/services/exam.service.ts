import { Database } from '../db/client';
import { AuthUser } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { assertModuleContentAccess } from './access.service';

export interface SnapshotQuestion {
  question_id: number;
  option_ids: number[];
}

interface ExamAttemptRow {
  id: number;
  user_id: number;
  module_id: number;
  module_slug: string;
  module_name: string;
  started_at: string | Date;
  expires_at: string | Date;
  submitted_at: string | Date | null;
  score: number | null;
  passed: boolean | null;
  correct_count: number | null;
  total_questions: number;
  pass_score_snapshot: number;
  question_snapshot: SnapshotQuestion[] | string;
}

interface ExamSettingRow {
  module_id: number;
  duration_minutes: number;
  pass_score: number;
  question_count: number;
  allow_retake: boolean;
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function parseSnapshot(raw: SnapshotQuestion[] | string): SnapshotQuestion[] {
  if (typeof raw === 'string') {
    return JSON.parse(raw) as SnapshotQuestion[];
  }
  return raw;
}

function toIso(value: string | Date | null): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function getExamSettingsForModule(
  db: Database,
  moduleId: number,
): Promise<ExamSettingRow> {
  const result = await db.query<ExamSettingRow>(
    `SELECT module_id, duration_minutes, pass_score, question_count, allow_retake
     FROM exam_settings
     WHERE module_id = $1`,
    [moduleId],
  );
  if (result.rows.length > 0) {
    return result.rows[0];
  }
  return {
    module_id: moduleId,
    duration_minutes: 60,
    pass_score: 65,
    question_count: 50,
    allow_retake: true,
  };
}

async function fetchAttemptById(db: Database, attemptId: number): Promise<ExamAttemptRow> {
  const result = await db.query<ExamAttemptRow>(
    `SELECT ea.id, ea.user_id, ea.module_id, m.slug AS module_slug, m.name AS module_name,
            ea.started_at, ea.expires_at, ea.submitted_at, ea.score, ea.passed,
            ea.correct_count, ea.total_questions, ea.pass_score_snapshot, ea.question_snapshot
     FROM exam_attempts ea
     JOIN modules m ON m.id = ea.module_id
     WHERE ea.id = $1`,
    [attemptId],
  );
  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Sesi ujian tidak ditemukan.');
  }
  return result.rows[0];
}

function assertAttemptOwnerOrAdmin(attempt: ExamAttemptRow, user: AuthUser): void {
  if (user.role !== 'admin' && attempt.user_id !== user.id) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses ke sesi ujian ini.');
  }
}

export async function finalizeAttempt(db: Database, attempt: ExamAttemptRow): Promise<{
  attempt_id: number;
  score: number;
  passed: boolean;
  correct_count: number;
  total_questions: number;
  pass_score: number;
  submitted_at: string;
}> {
  if (attempt.submitted_at !== null) {
    return {
      attempt_id: attempt.id,
      score: attempt.score ?? 0,
      passed: Boolean(attempt.passed),
      correct_count: attempt.correct_count ?? 0,
      total_questions: attempt.total_questions,
      pass_score: attempt.pass_score_snapshot,
      submitted_at: toIso(attempt.submitted_at)!,
    };
  }

  const snapshot = parseSnapshot(attempt.question_snapshot);
  const totalQuestions = snapshot.length || attempt.total_questions;

  const correctResult = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM exam_answers ans
     JOIN options opt ON opt.id = ans.option_id AND opt.question_id = ans.question_id
     WHERE ans.attempt_id = $1
       AND opt.is_correct = TRUE`,
    [attempt.id],
  );

  const correctCount = Number(correctResult.rows[0]?.count ?? 0);
  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const passed = score >= attempt.pass_score_snapshot;

  const updated = await db.query<{ submitted_at: string | Date }>(
    `UPDATE exam_attempts
     SET submitted_at = NOW(), score = $1, passed = $2, correct_count = $3
     WHERE id = $4 AND submitted_at IS NULL
     RETURNING submitted_at`,
    [score, passed, correctCount, attempt.id],
  );

  if (updated.rows.length === 0) {
    const refreshed = await fetchAttemptById(db, attempt.id);
    return finalizeAttempt(db, refreshed);
  }

  return {
    attempt_id: attempt.id,
    score,
    passed,
    correct_count: correctCount,
    total_questions: totalQuestions,
    pass_score: attempt.pass_score_snapshot,
    submitted_at: toIso(updated.rows[0].submitted_at)!,
  };
}

export async function finalizeExpiredAttemptsForUser(db: Database, userId: number): Promise<void> {
  const expired = await db.query<{ id: number }>(
    `SELECT id FROM exam_attempts
     WHERE user_id = $1 AND submitted_at IS NULL AND expires_at <= NOW()`,
    [userId],
  );
  for (const row of expired.rows) {
    const attempt = await fetchAttemptById(db, row.id);
    await finalizeAttempt(db, attempt);
  }
}

async function buildSessionPayload(db: Database, attempt: ExamAttemptRow) {
  const snapshot = parseSnapshot(attempt.question_snapshot);
  const questionIds = snapshot.map((s) => s.question_id);

  let questionRows: Array<{ id: number; text: string; image_url: string | null }> = [];
  let optionRows: Array<{ id: number; question_id: number; text: string }> = [];

  if (questionIds.length > 0) {
    const qPlaceholders = questionIds.map((_, i) => `$${i + 1}`).join(', ');
    const qRes = await db.query<{ id: number; text: string; image_url: string | null }>(
      `SELECT id, text, image_url FROM questions WHERE id IN (${qPlaceholders})`,
      questionIds,
    );
    questionRows = qRes.rows;

    // Strictly omit is_correct and explanation!
    const oRes = await db.query<{ id: number; question_id: number; text: string }>(
      `SELECT id, question_id, text FROM options WHERE question_id IN (${qPlaceholders})`,
      questionIds,
    );
    optionRows = oRes.rows;
  }

  const questionMap = new Map(questionRows.map((q) => [q.id, q]));
  const optionMap = new Map(optionRows.map((o) => [o.id, o]));

  const questions = snapshot
    .map((entry) => {
      const q = questionMap.get(entry.question_id);
      if (!q) return null;
      return {
        id: q.id,
        text: q.text,
        image_url: q.image_url,
        options: entry.option_ids
          .map((optId) => optionMap.get(optId))
          .filter((o): o is { id: number; question_id: number; text: string } => Boolean(o))
          .map((o) => ({ id: o.id, text: o.text })),
      };
    })
    .filter((q): q is NonNullable<typeof q> => q !== null);

  const answersRes = await db.query<{
    question_id: number;
    option_id: number | null;
    is_doubtful: boolean;
  }>(
    `SELECT question_id, option_id, is_doubtful FROM exam_answers WHERE attempt_id = $1`,
    [attempt.id],
  );

  const answers: Record<string, { option_id: number | null; is_doubtful: boolean }> = {};
  for (const row of answersRes.rows) {
    answers[String(row.question_id)] = {
      option_id: row.option_id,
      is_doubtful: row.is_doubtful,
    };
  }

  return {
    attempt_id: attempt.id,
    module_id: attempt.module_id,
    module_slug: attempt.module_slug,
    module_name: attempt.module_name,
    started_at: toIso(attempt.started_at)!,
    expires_at: toIso(attempt.expires_at)!,
    server_time: new Date().toISOString(),
    total_questions: questions.length,
    questions,
    answers,
  };
}

export async function startOrResumeExam(
  db: Database,
  user: AuthUser,
  moduleIdOrSlug: string | number,
) {
  const mod = await assertModuleContentAccess(db, user, moduleIdOrSlug);
  await finalizeExpiredAttemptsForUser(db, user.id);

  // Resume active attempt if still valid
  const activeRes = await db.query<{ id: number }>(
    `SELECT id FROM exam_attempts
     WHERE user_id = $1 AND module_id = $2 AND submitted_at IS NULL AND expires_at > NOW()
     ORDER BY started_at DESC LIMIT 1`,
    [user.id, mod.id],
  );
  if (activeRes.rows.length > 0) {
    const attempt = await fetchAttemptById(db, activeRes.rows[0].id);
    const payload = await buildSessionPayload(db, attempt);
    return { resumed: true, session: payload };
  }

  const settings = await getExamSettingsForModule(db, mod.id);

  if (!settings.allow_retake && user.role !== 'admin') {
    const prevRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM exam_attempts
       WHERE user_id = $1 AND module_id = $2 AND submitted_at IS NOT NULL`,
      [user.id, mod.id],
    );
    if (Number(prevRes.rows[0].count) > 0) {
      throw new AppError(403, 'RETAKE_NOT_ALLOWED', 'Ujian untuk bidang ini tidak dapat diulang.');
    }
  }

  const qRes = await db.query<{ id: number }>(
    `SELECT id FROM questions WHERE module_id = $1 ORDER BY id ASC`,
    [mod.id],
  );
  if (qRes.rows.length === 0) {
    throw new AppError(400, 'NO_QUESTIONS', 'Belum ada soal pada bank soal bidang ini.');
  }

  const chosenQuestions = fisherYatesShuffle(qRes.rows.map((q) => q.id)).slice(
    0,
    Math.min(settings.question_count, qRes.rows.length),
  );

  const qPlaceholders = chosenQuestions.map((_, i) => `$${i + 1}`).join(', ');
  const oRes = await db.query<{ id: number; question_id: number }>(
    `SELECT id, question_id FROM options WHERE question_id IN (${qPlaceholders})`,
    chosenQuestions,
  );

  const optionsByQuestion = new Map<number, number[]>();
  for (const row of oRes.rows) {
    const list = optionsByQuestion.get(row.question_id) ?? [];
    list.push(row.id);
    optionsByQuestion.set(row.question_id, list);
  }

  const snapshot: SnapshotQuestion[] = chosenQuestions.map((questionId) => ({
    question_id: questionId,
    option_ids: fisherYatesShuffle(optionsByQuestion.get(questionId) ?? []),
  }));

  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + settings.duration_minutes * 60 * 1000);

  const inserted = await db.query<{ id: number }>(
    `INSERT INTO exam_attempts
       (user_id, module_id, started_at, expires_at, total_questions, pass_score_snapshot, question_snapshot)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      user.id,
      mod.id,
      startedAt.toISOString(),
      expiresAt.toISOString(),
      snapshot.length,
      settings.pass_score,
      JSON.stringify(snapshot),
    ],
  );

  const attempt = await fetchAttemptById(db, inserted.rows[0].id);
  const payload = await buildSessionPayload(db, attempt);
  return { resumed: false, session: payload };
}

export async function getExamSession(db: Database, user: AuthUser, attemptId: number) {
  const attempt = await fetchAttemptById(db, attemptId);
  assertAttemptOwnerOrAdmin(attempt, user);

  if (attempt.submitted_at !== null) {
    throw new AppError(409, 'EXAM_ALREADY_SUBMITTED', 'Ujian ini sudah dikirim. Buka pembahasan untuk melihat hasil.');
  }

  if (new Date(attempt.expires_at).getTime() <= Date.now()) {
    const result = await finalizeAttempt(db, attempt);
    throw new AppError(409, 'EXAM_EXPIRED', 'Waktu ujian sudah habis dan jawaban telah dikirim otomatis.', result);
  }

  return buildSessionPayload(db, attempt);
}

export async function saveExamAnswer(
  db: Database,
  user: AuthUser,
  attemptId: number,
  questionId: number,
  optionId: number | null,
  isDoubtful: boolean,
) {
  const attempt = await fetchAttemptById(db, attemptId);
  if (attempt.user_id !== user.id) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses untuk mengubah jawaban sesi ujian ini.');
  }

  if (attempt.submitted_at !== null) {
    throw new AppError(409, 'EXAM_ALREADY_SUBMITTED', 'Ujian ini sudah dikirim.');
  }

  if (new Date(attempt.expires_at).getTime() <= Date.now()) {
    const result = await finalizeAttempt(db, attempt);
    throw new AppError(409, 'EXAM_EXPIRED', 'Waktu ujian telah habis dan jawaban telah dikirim otomatis.', result);
  }

  const snapshot = parseSnapshot(attempt.question_snapshot);
  const entry = snapshot.find((s) => s.question_id === questionId);
  if (!entry) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Soal tidak termasuk dalam sesi ujian ini.');
  }

  if (optionId !== null && !entry.option_ids.includes(optionId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Opsi jawaban tidak valid untuk soal ini.');
  }

  const res = await db.query<{
    attempt_id: number;
    question_id: number;
    option_id: number | null;
    is_doubtful: boolean;
    updated_at: string | Date;
  }>(
    `INSERT INTO exam_answers (attempt_id, question_id, option_id, is_doubtful, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (attempt_id, question_id) DO UPDATE
     SET option_id = EXCLUDED.option_id,
         is_doubtful = EXCLUDED.is_doubtful,
         updated_at = NOW()
     RETURNING attempt_id, question_id, option_id, is_doubtful, updated_at`,
    [attemptId, questionId, optionId, isDoubtful],
  );

  const saved = res.rows[0];
  return {
    attempt_id: saved.attempt_id,
    question_id: saved.question_id,
    option_id: saved.option_id,
    is_doubtful: saved.is_doubtful,
    updated_at: toIso(saved.updated_at)!,
  };
}

export async function submitExam(db: Database, user: AuthUser, attemptId: number) {
  const attempt = await fetchAttemptById(db, attemptId);
  if (attempt.user_id !== user.id) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses untuk mengirim sesi ujian ini.');
  }
  return finalizeAttempt(db, attempt);
}

export async function getExamReview(db: Database, user: AuthUser, attemptId: number) {
  let attempt = await fetchAttemptById(db, attemptId);
  assertAttemptOwnerOrAdmin(attempt, user);

  if (attempt.submitted_at === null && new Date(attempt.expires_at).getTime() <= Date.now()) {
    await finalizeAttempt(db, attempt);
    attempt = await fetchAttemptById(db, attemptId);
  }

  if (attempt.submitted_at === null) {
    throw new AppError(403, 'EXAM_IN_PROGRESS', 'Pembahasan baru tersedia setelah ujian selesai dikirim.');
  }

  const snapshot = parseSnapshot(attempt.question_snapshot);
  const questionIds = snapshot.map((s) => s.question_id);

  let questionRows: Array<{
    id: number;
    text: string;
    image_url: string | null;
    explanation: string;
  }> = [];
  let optionRows: Array<{
    id: number;
    question_id: number;
    text: string;
    is_correct: boolean;
  }> = [];

  if (questionIds.length > 0) {
    const qPlaceholders = questionIds.map((_, i) => `$${i + 1}`).join(', ');
    const qRes = await db.query<{
      id: number;
      text: string;
      image_url: string | null;
      explanation: string;
    }>(
      `SELECT id, text, image_url, explanation FROM questions WHERE id IN (${qPlaceholders})`,
      questionIds,
    );
    questionRows = qRes.rows;

    const oRes = await db.query<{
      id: number;
      question_id: number;
      text: string;
      is_correct: boolean;
    }>(
      `SELECT id, question_id, text, is_correct FROM options WHERE question_id IN (${qPlaceholders})`,
      questionIds,
    );
    optionRows = oRes.rows;
  }

  const answersRes = await db.query<{
    question_id: number;
    option_id: number | null;
    is_doubtful: boolean;
  }>(
    `SELECT question_id, option_id, is_doubtful FROM exam_answers WHERE attempt_id = $1`,
    [attempt.id],
  );

  const qMap = new Map(questionRows.map((q) => [q.id, q]));
  const oMap = new Map(optionRows.map((o) => [o.id, o]));
  const aMap = new Map(answersRes.rows.map((a) => [a.question_id, a]));

  const questions = snapshot
    .map((entry) => {
      const q = qMap.get(entry.question_id);
      if (!q) return null;
      const ans = aMap.get(entry.question_id);
      const options = entry.option_ids
        .map((optId) => oMap.get(optId))
        .filter((o): o is NonNullable<typeof o> => Boolean(o))
        .map((o) => ({ id: o.id, text: o.text, is_correct: o.is_correct }));
      const selectedId = ans?.option_id ?? null;
      const selectedOpt = options.find((o) => o.id === selectedId);
      return {
        id: q.id,
        text: q.text,
        image_url: q.image_url,
        explanation: q.explanation,
        selected_option_id: selectedId,
        is_doubtful: Boolean(ans?.is_doubtful),
        is_answered_correctly: Boolean(selectedOpt?.is_correct),
        options,
      };
    })
    .filter((q): q is NonNullable<typeof q> => q !== null);

  return {
    attempt_id: attempt.id,
    module_id: attempt.module_id,
    module_slug: attempt.module_slug,
    module_name: attempt.module_name,
    started_at: toIso(attempt.started_at)!,
    submitted_at: toIso(attempt.submitted_at)!,
    score: attempt.score ?? 0,
    passed: Boolean(attempt.passed),
    correct_count: attempt.correct_count ?? 0,
    total_questions: attempt.total_questions,
    pass_score: attempt.pass_score_snapshot,
    questions,
  };
}
