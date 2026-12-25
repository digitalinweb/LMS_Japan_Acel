import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details ?? null,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input tidak valid.',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: {
        code: 'INVALID_FILE',
        message: err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran file melebihi batas maksimum.' : err.message,
        details: null,
      },
    });
    return;
  }

  const pgErr = err as { code?: string; detail?: string };
  if (pgErr?.code === '23505') {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'Data duplikat sudah ada di database.',
        details: pgErr.detail ?? null,
      },
    });
    return;
  }
  if (pgErr?.code === '23503') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Referensi data terkait tidak ditemukan.',
        details: pgErr.detail ?? null,
      },
    });
    return;
  }

  console.error('[API ERROR]', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Terjadi kesalahan pada server.',
      details: null,
    },
  });
}
