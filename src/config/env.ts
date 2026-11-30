import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(7),
  // AES-256-GCM key: exactly 32 bytes, base64 encoded (spec 15.5)
  SETTINGS_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'Must be 32 bytes, base64 encoded (openssl rand -base64 32)'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  PORTAL_BASE_DOMAIN: z.string().default('yourhms.com'),
  UPLOAD_DIR: z.string().default('uploads'),
  SEED_SUPERADMIN_NAME: z.string().optional(),
  SEED_SUPERADMIN_EMAIL: z.string().email().optional(),
  SEED_SUPERADMIN_MOBILE: z.string().optional(),
  SEED_SMTP_HOST: z.string().optional(),
  SEED_SMTP_PORT: z.coerce.number().optional(),
  SEED_SMTP_SECURE: z.string().optional(),
  SEED_SMTP_USER: z.string().optional(),
  SEED_SMTP_PASS: z.string().optional(),
  SEED_SMTP_FROM: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  // Development only: turn rate limits off for API test runs (ignored in production)
  DISABLE_RATE_LIMITS: z.enum(['true', 'false']).default('false'),
});

// CORS_ORIGIN (singular) is accepted for older .env files; spec 15.5 names it CORS_ORIGINS
const parsed = envSchema.safeParse({
  ...process.env,
  CORS_ORIGINS: process.env.CORS_ORIGINS ?? process.env.CORS_ORIGIN,
});

if (!parsed.success) {
  // Logger is not available yet; print and stop
  /* eslint-disable no-console */
  console.error('❌ Invalid environment variables:');
  console.error(parsed.error.flatten().fieldErrors);
  /* eslint-enable no-console */
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
