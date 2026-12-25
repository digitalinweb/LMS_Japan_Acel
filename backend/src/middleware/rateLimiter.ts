import rateLimit from 'express-rate-limit';
import { AppConfig } from '../config/env';

export function createLoginRateLimiter(config: AppConfig) {
  return rateLimit({
    windowMs: config.loginRateLimitWindowMs,
    limit: config.loginRateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Terlalu banyak percobaan login. Silakan coba lagi beberapa saat lagi.',
          details: null,
        },
      });
    },
  });
}
