import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const resolvedNodeEnv = process.env.NODE_ENV || 'development';
const envFiles = [
  `.env.${resolvedNodeEnv}.local`,
  `.env.${resolvedNodeEnv}`,
  '.env.local',
  '.env',
];

for (const file of envFiles) {
  const fullPath = path.resolve(process.cwd(), file);
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath, override: false });
  }
}

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    return val.toLowerCase() === 'true' || val === '1';
  });

// Optional local Postgres override for development without editing Neon credentials in .env
if (
  (process.env.NODE_ENV || 'development') !== 'production' &&
  process.env.USE_LOCAL_DB?.toLowerCase() === 'true' &&
  process.env.LOCAL_DATABASE_URL?.trim()
) {
  process.env.DATABASE_URL = process.env.LOCAL_DATABASE_URL.trim();
  process.env.DATABASE_URL_UNPOOLED =
    process.env.LOCAL_DATABASE_URL_UNPOOLED?.trim() || process.env.LOCAL_DATABASE_URL.trim();
}

if (!process.env.DATABASE_URL_UNPOOLED && process.env.DATABASE_URL) {
  process.env.DATABASE_URL_UNPOOLED = process.env.DATABASE_URL;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    APP_NAME: z.string().min(1).default('Ledgerly API'),
    PUBLIC_URL: z.string().url().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    TZ: z.string().default('Asia/Kolkata'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    DATABASE_URL_UNPOOLED: z.string().min(1).optional(),
    USE_LOCAL_DB: booleanFromEnv.default(false),
    LOCAL_DATABASE_URL: z.string().optional(),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),

    CORS_ORIGIN: z.string().default('http://localhost:5173'),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(300),
    AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    ENABLE_CRON_JOBS: booleanFromEnv.default(true),
    STOCK_MORNING_CRON: z.string().default('0 9 * * *'),
    STOCK_EVENING_CRON: z.string().default('0 16 * * *'),
    MF_NAV_CRON: z.string().default('0 23 * * *'),
    RECURRING_TX_CRON: z.string().default('15 0 * * *'),
    PRICE_FETCH_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      const insecureMarkers = ['replace-with', 'dev-access-secret', 'dev-refresh-secret'];
      if (insecureMarkers.some((marker) => val.JWT_ACCESS_SECRET.includes(marker))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'Production JWT_ACCESS_SECRET cannot use a placeholder or dev secret',
        });
      }
      if (insecureMarkers.some((marker) => val.JWT_REFRESH_SECRET.includes(marker))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'Production JWT_REFRESH_SECRET cannot use a placeholder or dev secret',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Environment validation failed. Check your .env file.');
}

export const env = parsed.data;
export type EnvConfig = typeof env;
