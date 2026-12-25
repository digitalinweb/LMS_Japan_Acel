import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppConfig } from '../config/env';
import { Database } from '../db/client';
import { AppError } from '../utils/errors';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'student' | 'admin';
  is_active: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface SessionPayload {
  sub: number;
  role: 'student' | 'admin';
}

export function signSessionToken(user: Pick<AuthUser, 'id' | 'role'>, config: AppConfig): string {
  const payload: SessionPayload = { sub: user.id, role: user.role };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: `${config.jwtExpiresInHours}h`,
  });
}

export function setSessionCookie(res: Response, token: string, config: AppConfig): void {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.jwtExpiresInHours * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function createRequireAuth(db: Database, config: AppConfig) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = req.cookies?.[config.cookieName];
      if (!token || typeof token !== 'string') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.');
      }

      let decoded: SessionPayload;
      try {
        decoded = jwt.verify(token, config.jwtSecret) as unknown as SessionPayload;
      } catch {
        throw new AppError(401, 'UNAUTHENTICATED', 'Sesi tidak valid atau sudah berakhir.');
      }

      const result = await db.query<AuthUser>(
        `SELECT id, name, email, role, is_active FROM users WHERE id = $1`,
        [decoded.sub],
      );
      if (result.rows.length === 0) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Akun tidak ditemukan.');
      }

      const user = result.rows[0];
      if (!user.is_active) {
        throw new AppError(403, 'ACCOUNT_DISABLED', 'Akun Anda telah dinonaktifkan. Hubungi admin.');
      }

      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(role: 'admin' | 'student') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Silakan login terlebih dahulu.'));
      return;
    }
    if (req.user.role !== role) {
      next(new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki hak akses untuk fitur ini.'));
      return;
    }
    next();
  };
}
