import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const parseNumber = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true' || value === '1';
};

export interface AppConfig {
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInHours: number;
  cookieName: string;
  cookieSecure: boolean;
  corsOrigins: string[];
  uploadDir: string;
  loginRateLimitWindowMs: number;
  loginRateLimitMax: number;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const corsRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const corsOrigins = corsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: parseNumber(process.env.PORT, 4000),
    nodeEnv,
    databaseUrl: process.env.DATABASE_URL || 'pglite://./data/pglite',
    jwtSecret: process.env.JWT_SECRET || 'dev-only-change-in-production-acel-secret',
    jwtExpiresInHours: parseNumber(process.env.JWT_EXPIRES_IN_HOURS, 168),
    cookieName: process.env.COOKIE_NAME || 'acel_session',
    cookieSecure: parseBoolean(process.env.COOKIE_SECURE, nodeEnv === 'production'),
    corsOrigins,
    uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads'),
    loginRateLimitWindowMs: parseNumber(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    loginRateLimitMax: parseNumber(process.env.LOGIN_RATE_LIMIT_MAX, 10),
  };
}
