import bcrypt from 'bcryptjs';
import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { AppConfig } from '../config/env';
import { Database } from '../db/client';
import {
  clearSessionCookie,
  setSessionCookie,
  signSessionToken,
} from '../middleware/auth';
import { AppError, asyncHandler } from '../utils/errors';

const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(1, 'Password wajib diisi.'),
});

export function createAuthRouter(
  db: Database,
  config: AppConfig,
  requireAuth: RequestHandler,
  loginRateLimiter: RequestHandler,
): Router {
  const router = Router();

  router.post(
    '/login',
    loginRateLimiter,
    asyncHandler(async (req, res) => {
      const parsed = loginSchema.parse(req.body);
      const email = parsed.email.toLowerCase();

      const result = await db.query<{
        id: number;
        name: string;
        email: string;
        password_hash: string;
        role: 'student' | 'admin';
        is_active: boolean;
      }>(
        `SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = $1`,
        [email],
      );

      if (result.rows.length === 0) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah.');
      }

      const userRow = result.rows[0];
      const passwordOk = await bcrypt.compare(parsed.password, userRow.password_hash);
      if (!passwordOk) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah.');
      }

      if (!userRow.is_active) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'Akun Anda nonaktif. Hubungi admin.');
      }

      const token = signSessionToken({ id: userRow.id, role: userRow.role }, config);
      setSessionCookie(res, token, config);

      res.json({
        user: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          role: userRow.role,
          is_active: userRow.is_active,
        },
      });
    }),
  );

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
