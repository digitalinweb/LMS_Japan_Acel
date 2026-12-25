import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { Database } from '../db/client';
import {
  getExamReview,
  getExamSession,
  saveExamAnswer,
  startOrResumeExam,
  submitExam,
} from '../services/exam.service';
import { asyncHandler, parsePositiveInt } from '../utils/errors';

const startExamSchema = z.object({
  module_id: z.union([z.number().int().positive(), z.string().min(1)]),
});

const saveAnswerSchema = z.object({
  option_id: z.number().int().positive().nullable().optional(),
  is_doubtful: z.boolean().optional(),
});

export function createExamRouter(db: Database, requireAuth: RequestHandler): Router {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { module_id } = startExamSchema.parse(req.body);
      const { resumed, session } = await startOrResumeExam(db, req.user!, module_id);
      res.status(resumed ? 200 : 201).json(session);
    }),
  );

  router.get(
    '/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attemptId = parsePositiveInt(req.params.id, 'id');
      const session = await getExamSession(db, req.user!, attemptId);
      res.json(session);
    }),
  );

  router.put(
    '/:id/answers/:qid',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attemptId = parsePositiveInt(req.params.id, 'id');
      const questionId = parsePositiveInt(req.params.qid, 'qid');
      const body = saveAnswerSchema.parse(req.body ?? {});

      const saved = await saveExamAnswer(
        db,
        req.user!,
        attemptId,
        questionId,
        body.option_id ?? null,
        Boolean(body.is_doubtful),
      );
      res.json(saved);
    }),
  );

  router.post(
    '/:id/submit',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attemptId = parsePositiveInt(req.params.id, 'id');
      const result = await submitExam(db, req.user!, attemptId);
      res.json(result);
    }),
  );

  router.get(
    '/:id/review',
    requireAuth,
    asyncHandler(async (req, res) => {
      const attemptId = parsePositiveInt(req.params.id, 'id');
      const review = await getExamReview(db, req.user!, attemptId);
      res.json(review);
    }),
  );

  return router;
}
