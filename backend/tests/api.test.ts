import ExcelJS from 'exceljs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { AppConfig } from '../src/config/env';
import { createDatabase, Database } from '../src/db/client';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

describe('LMS Bahasa Jepang Acel Chanel — Backend API Integration Tests', () => {
  let db: Database;
  let uploadDir: string;
  let app: ReturnType<typeof createApp>;
  let config: AppConfig;

  const loginAs = async (email: string, password: string) => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email, password });
    return { agent, res };
  };

  beforeAll(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lms-acel-uploads-'));
    db = await createDatabase('pglite://memory');
    await runMigrations(db);
    await runSeed(db);

    config = {
      port: 0,
      nodeEnv: 'test',
      databaseUrl: 'pglite://memory',
      jwtSecret: 'test-jwt-secret-key-acel-chanel',
      jwtExpiresInHours: 24,
      cookieName: 'acel_session',
      cookieSecure: false,
      corsOrigins: ['http://localhost:5173'],
      uploadDir,
      loginRateLimitWindowMs: 60_000,
      loginRateLimitMax: 100,
    };

    app = createApp(db, config);
  });

  afterAll(async () => {
    await db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  it('health check & OpenAPI specification are accessible', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.db).toBe('pglite');

    const openapi = await request(app).get('/api/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe('3.0.3');
    expect(openapi.body.paths['/auth/login']).toBeDefined();
    expect(openapi.body.paths['/exams/{id}/submit']).toBeDefined();
  });

  it('authenticates users via httpOnly cookie, rejects bad password, and handles logout', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'siswa@acelchanel.id', password: 'WrongPassword!' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');

    const { agent, res } = await loginAs('siswa@acelchanel.id', 'Siswa123!');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('siswa@acelchanel.id');
    const cookies = res.headers['set-cookie'];
    expect(Array.isArray(cookies)).toBe(true);
    expect(cookies[0]).toMatch(/acel_session=/);
    expect(cookies[0]).toMatch(/HttpOnly/i);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('student');

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(200);

    const afterLogout = await agent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('enforces module access on server based on active packages', async () => {
    const { agent: kanaAgent } = await loginAs('kana@acelchanel.id', 'Siswa123!');

    const menuRes = await kanaAgent.get('/api/me/modules');
    expect(menuRes.status).toBe(200);
    const bySlug = new Map(menuRes.body.map((m: { slug: string; locked: boolean }) => [m.slug, m.locked]));
    expect(bySlug.get('hiragana')).toBe(false);
    expect(bySlug.get('katakana')).toBe(false);
    expect(bySlug.get('tg2')).toBe(true);
    expect(bySlug.get('tg2-kenchiku')).toBe(true);
    expect(bySlug.get('tg2-doboku')).toBe(true);

    // Allowed: Kana
    const hiraRes = await kanaAgent.get('/api/kana?type=hiragana');
    expect(hiraRes.status).toBe(200);
    expect(hiraRes.body).toHaveLength(46);
    expect(hiraRes.body[0]).toMatchObject({ char: 'あ', romaji: 'a', row_group: 'a', sort_order: 1 });

    const kataRes = await kanaAgent.get('/api/kana?type=katakana');
    expect(kataRes.status).toBe(200);
    expect(kataRes.body).toHaveLength(46);

    // Denied: TG2 lessons & exam
    const lockedLessons = await kanaAgent.get('/api/modules/tg2-kenchiku/lessons');
    expect(lockedLessons.status).toBe(403);
    expect(lockedLessons.body.error.code).toBe('MODULE_LOCKED');

    const lockedExam = await kanaAgent.post('/api/exams').send({ module_id: 'tg2-kenchiku' });
    expect(lockedExam.status).toBe(403);

    // Denied: Admin route
    const adminBlocked = await kanaAgent.get('/api/admin/users');
    expect(adminBlocked.status).toBe(403);
  });

  it('supports TG2 lessons with furigana vocabularies and full 50-question exam lifecycle without leaking answers', async () => {
    const { agent } = await loginAs('siswa@acelchanel.id', 'Siswa123!');

    const lessons = await agent.get('/api/modules/tg2-kenchiku/lessons');
    expect(lessons.status).toBe(200);
    expect(lessons.body.length).toBeGreaterThanOrEqual(2);
    expect(lessons.body[0].vocabularies.length).toBeGreaterThan(0);
    expect(lessons.body[0].vocabularies[0]).toHaveProperty('furigana');

    const info = await agent.get('/api/modules/tg2-kenchiku/exam-info');
    expect(info.status).toBe(200);
    expect(info.body.question_count).toBe(50);
    expect(info.body.available_questions).toBeGreaterThanOrEqual(50);

    // Start exam
    const startRes = await agent.post('/api/exams').send({ module_id: 'tg2-kenchiku' });
    expect(startRes.status).toBe(201);
    const attemptId: number = startRes.body.attempt_id;
    expect(startRes.body.questions).toHaveLength(50);
    expect(startRes.body.expires_at).toBeDefined();

    // Ensure no answer keys or explanations leaked
    for (const q of startRes.body.questions) {
      expect(q).not.toHaveProperty('explanation');
      expect(q.options).toHaveLength(4);
      for (const opt of q.options) {
        expect(opt).not.toHaveProperty('is_correct');
      }
    }

    // Cannot view review before submitting
    const earlyReview = await agent.get(`/api/exams/${attemptId}/review`);
    expect(earlyReview.status).toBe(403);
    expect(earlyReview.body.error.code).toBe('EXAM_IN_PROGRESS');

    // Save answer & doubtful flag
    const q0 = startRes.body.questions[0];
    const saveRes = await agent
      .put(`/api/exams/${attemptId}/answers/${q0.id}`)
      .send({ option_id: q0.options[0].id, is_doubtful: true });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.option_id).toBe(q0.options[0].id);
    expect(saveRes.body.is_doubtful).toBe(true);

    // Resume exam returns exact same question & option order and saved answer
    const resumeRes = await agent.get(`/api/exams/${attemptId}`);
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.questions.map((q: { id: number }) => q.id)).toEqual(
      startRes.body.questions.map((q: { id: number }) => q.id),
    );
    expect(resumeRes.body.questions[0].options.map((o: { id: number }) => o.id)).toEqual(
      q0.options.map((o: { id: number }) => o.id),
    );
    expect(resumeRes.body.answers[String(q0.id)]).toEqual({
      option_id: q0.options[0].id,
      is_doubtful: true,
    });

    // Calling POST /api/exams again resumes active attempt instead of creating a new one
    const resumeViaPost = await agent.post('/api/exams').send({ module_id: 'tg2-kenchiku' });
    expect(resumeViaPost.status).toBe(200);
    expect(resumeViaPost.body.attempt_id).toBe(attemptId);

    // Answer all 50 questions with the true correct option from DB to verify 100% score calculation
    const optCorrectRes = await db.query<{ question_id: number; id: number }>(
      `SELECT question_id, id FROM options WHERE is_correct = TRUE`,
    );
    const correctMap = new Map(optCorrectRes.rows.map((r) => [r.question_id, r.id]));
    for (const q of startRes.body.questions) {
      await agent
        .put(`/api/exams/${attemptId}/answers/${q.id}`)
        .send({ option_id: correctMap.get(q.id), is_doubtful: false });
    }

    // Submit exam
    const submitRes = await agent.post(`/api/exams/${attemptId}/submit`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.score).toBe(100);
    expect(submitRes.body.passed).toBe(true);
    expect(submitRes.body.correct_count).toBe(50);

    // Review now available with explanation & is_correct
    const reviewRes = await agent.get(`/api/exams/${attemptId}/review`);
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.score).toBe(100);
    expect(reviewRes.body.questions[0]).toHaveProperty('explanation');
    expect(reviewRes.body.questions[0].options.some((o: { is_correct: boolean }) => o.is_correct)).toBe(true);

    // History lists submitted attempt
    const historyRes = await agent.get('/api/me/exams');
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.some((h: { attempt_id: number; status: string }) => h.attempt_id === attemptId && h.status === 'submitted')).toBe(true);
  });

  it('handles partial sub-module access, expired packages, and immediate user deactivation', async () => {
    const { agent: adminAgent } = await loginAs('admin@acelchanel.id', 'Admin123!');
    const modsRes = await adminAgent.get('/api/admin/modules');
    const kenchiku = modsRes.body.find((m: { slug: string }) => m.slug === 'tg2-kenchiku');
    const doboku = modsRes.body.find((m: { slug: string }) => m.slug === 'tg2-doboku');

    // Create partial package containing ONLY tg2-kenchiku
    const pkgRes = await adminAgent
      .post('/api/admin/packages')
      .send({ name: 'Paket Kenchiku Only', module_ids: [kenchiku.id] });
    expect(pkgRes.status).toBe(201);

    // Create student assigned to partial package
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const userRes = await adminAgent.post('/api/admin/users').send({
      name: 'Siswa Kenchiku',
      email: 'kenchiku@acelchanel.id',
      password: 'Password123!',
      packages: [{ package_id: pkgRes.body.id, expired_at: futureIso }],
    });
    expect(userRes.status).toBe(201);
    const createdUserId: number = userRes.body.id;

    const { agent: studentAgent } = await loginAs('kenchiku@acelchanel.id', 'Password123!');
    const menu = await studentAgent.get('/api/me/modules');
    const bySlug = new Map(menu.body.map((m: { slug: string; locked: boolean }) => [m.slug, m.locked]));
    expect(bySlug.get('tg2')).toBe(false); // Parent menu unlocked because child is unlocked
    expect(bySlug.get('tg2-kenchiku')).toBe(false);
    expect(bySlug.get('tg2-doboku')).toBe(true); // Sibling stays locked

    expect((await studentAgent.get('/api/modules/tg2-kenchiku/lessons')).status).toBe(200);
    expect((await studentAgent.get(`/api/modules/${doboku.id}/lessons`)).status).toBe(403);

    // Expire the student's package -> access immediately locked
    const pastIso = new Date(Date.now() - 86_400_000).toISOString();
    await adminAgent.put(`/api/admin/users/${createdUserId}`).send({
      packages: [{ package_id: pkgRes.body.id, expired_at: pastIso }],
    });
    expect((await studentAgent.get('/api/modules/tg2-kenchiku/lessons')).status).toBe(403);

    // Deactivate student while session cookie is still present -> immediately 403
    await adminAgent.put(`/api/admin/users/${createdUserId}`).send({ is_active: false });
    expect((await studentAgent.get('/api/auth/me')).status).toBe(403);

    // Cannot login again while disabled
    const disabledLogin = await loginAs('kenchiku@acelchanel.id', 'Password123!');
    expect(disabledLogin.res.status).toBe(403);
    expect(disabledLogin.res.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('auto-submits expired exam timer and enforces allow_retake = false', async () => {
    const { agent: adminAgent } = await loginAs('admin@acelchanel.id', 'Admin123!');
    const { agent: studentAgent } = await loginAs('siswa@acelchanel.id', 'Siswa123!');

    // Disable retake on Doboku
    const updateSetting = await adminAgent.put('/api/admin/exam-settings/tg2-doboku').send({
      duration_minutes: 30,
      pass_score: 70,
      question_count: 10,
      allow_retake: false,
    });
    expect(updateSetting.status).toBe(200);

    // Start Doboku exam
    const startRes = await studentAgent.post('/api/exams').send({ module_id: 'tg2-doboku' });
    expect(startRes.status).toBe(201);
    expect(startRes.body.questions).toHaveLength(10);
    const attemptId: number = startRes.body.attempt_id;
    const firstQ = startRes.body.questions[0];

    // Force attempt to be expired in DB
    await db.query(
      `UPDATE exam_attempts SET expires_at = NOW() - INTERVAL '5 minutes' WHERE id = $1`,
      [attemptId],
    );

    // Saving answer now auto-submits and returns 409 EXAM_EXPIRED
    const saveAfterExpire = await studentAgent
      .put(`/api/exams/${attemptId}/answers/${firstQ.id}`)
      .send({ option_id: firstQ.options[0].id, is_doubtful: false });
    expect(saveAfterExpire.status).toBe(409);
    expect(saveAfterExpire.body.error.code).toBe('EXAM_EXPIRED');

    // Attempt is now submitted, so starting again with allow_retake = false is blocked (403)
    const retakeBlocked = await studentAgent.post('/api/exams').send({ module_id: 'tg2-doboku' });
    expect(retakeBlocked.status).toBe(403);
    expect(retakeBlocked.body.error.code).toBe('RETAKE_NOT_ALLOWED');
  });

  it('supports admin uploads, Excel template & transactional question import, and results export', async () => {
    const { agent: adminAgent } = await loginAs('admin@acelchanel.id', 'Admin123!');

    // Upload image
    const pngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const uploadRes = await adminAgent
      .post('/api/admin/uploads')
      .attach('file', pngBuffer, { filename: 'dot.png', contentType: 'image/png' });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.url).toMatch(/^\/uploads\/.+\.png$/);

    // Download template
    const tplRes = await adminAgent.get('/api/admin/questions/template');
    expect(tplRes.status).toBe(200);
    expect(tplRes.headers['content-type']).toMatch(/spreadsheetml/);

    // Invalid Excel import rolls back atomically (422)
    const badWb = new ExcelJS.Workbook();
    const badSheet = badWb.addWorksheet('Sheet1');
    badSheet.addRow([
      'text',
      'image_url',
      'option_a',
      'option_b',
      'option_c',
      'option_d',
      'correct_option',
      'explanation',
    ]);
    badSheet.addRow(['Soal valid', '', 'A', 'B', 'C', 'D', 'A', 'Penjelasan']);
    badSheet.addRow(['Soal invalid', '', 'A', 'B', 'C', 'D', 'Z', 'Harusnya gagal']);
    const badBuf = Buffer.from(await badWb.xlsx.writeBuffer());

    const modsRes = await adminAgent.get('/api/admin/modules');
    const kenchiku = modsRes.body.find((m: { slug: string }) => m.slug === 'tg2-kenchiku');
    const beforeCount = (
      await db.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM questions WHERE module_id = $1`, [kenchiku.id])
    ).rows[0].count;

    const badImport = await adminAgent
      .post('/api/admin/questions/import')
      .field('module_id', String(kenchiku.id))
      .attach('file', badBuf, {
        filename: 'bad.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    expect(badImport.status).toBe(422);
    expect(badImport.body.error.code).toBe('IMPORT_VALIDATION_ERROR');

    const afterBadCount = (
      await db.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM questions WHERE module_id = $1`, [kenchiku.id])
    ).rows[0].count;
    expect(afterBadCount).toBe(beforeCount);

    // Valid Excel import inserts rows atomically
    const goodWb = new ExcelJS.Workbook();
    const goodSheet = goodWb.addWorksheet('Sheet1');
    goodSheet.addRow([
      'text',
      'image_url',
      'option_a',
      'option_b',
      'option_c',
      'option_d',
      'correct_option',
      'explanation',
    ]);
    goodSheet.addRow(['Soal impor 1', uploadRes.body.url, 'Satu', 'Dua', 'Tiga', 'Empat', 'B', 'Penjelasan 1']);
    goodSheet.addRow(['Soal impor 2', '', 'Ya', 'Tidak', 'Mungkin', 'Belum', 'C', 'Penjelasan 2']);
    const goodBuf = Buffer.from(await goodWb.xlsx.writeBuffer());

    const goodImport = await adminAgent
      .post('/api/admin/questions/import')
      .field('module_id', String(kenchiku.id))
      .attach('file', goodBuf, {
        filename: 'good.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    expect(goodImport.status).toBe(201);
    expect(goodImport.body.imported_count).toBe(2);

    // Export results to xlsx and csv
    const exportXlsx = await adminAgent.get('/api/admin/results/export');
    expect(exportXlsx.status).toBe(200);
    expect(exportXlsx.headers['content-type']).toMatch(/spreadsheetml/);

    const exportCsv = await adminAgent.get('/api/admin/results/export?format=csv');
    expect(exportCsv.status).toBe(200);
    expect(exportCsv.headers['content-type']).toMatch(/text\/csv/);
    expect(exportCsv.text).toContain('attempt_id,user_name,user_email');
  });

  it('rate-limits repeated login attempts with HTTP 429', async () => {
    const strictApp = createApp(db, {
      ...config,
      loginRateLimitMax: 2,
      loginRateLimitWindowMs: 60_000,
    });

    await request(strictApp).post('/api/auth/login').send({ email: 'a@b.com', password: 'wrong' });
    await request(strictApp).post('/api/auth/login').send({ email: 'a@b.com', password: 'wrong' });
    const third = await request(strictApp)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'wrong' });

    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });
});
