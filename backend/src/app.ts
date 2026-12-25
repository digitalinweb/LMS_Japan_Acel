import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Express } from 'express';
import fs from 'fs';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { AppConfig } from './config/env';
import { Database } from './db/client';
import { openApiSpec } from './docs/openapi';
import { createRequireAuth } from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { createLoginRateLimiter } from './middleware/rateLimiter';
import { createAdminRouter } from './routes/admin.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createExamRouter } from './routes/exam.routes';
import { createStudentRouter } from './routes/student.routes';
import { AppError } from './utils/errors';

export function createApp(db: Database, config: AppConfig): Express {
  const app = express();

  fs.mkdirSync(config.uploadDir, { recursive: true });

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_FORBIDDEN', 'Origin tidak diizinkan oleh CORS.'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // Static media files (gambar & audio)
  app.use('/uploads', express.static(config.uploadDir));

  // Health Check
  app.get('/api/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({
        status: 'ok',
        db: db.kind,
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'error',
        db: db.kind,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // OpenAPI & Swagger UI for FE integration
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, {
    customSiteTitle: 'LMS Acel Chanel — API Docs',
  }));

  const requireAuth = createRequireAuth(db, config);
  const loginRateLimiter = createLoginRateLimiter(config);

  app.use('/api/auth', createAuthRouter(db, config, requireAuth, loginRateLimiter));
  app.use('/api', createStudentRouter(db, requireAuth));
  app.use('/api/exams', createExamRouter(db, requireAuth));
  app.use('/api/admin', createAdminRouter(db, config, requireAuth));

  // 404 fallback
  app.use('/api/*', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));
  });

  app.use(errorHandler);

  return app;
}
