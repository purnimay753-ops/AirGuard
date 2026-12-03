import path from 'node:path';
import { config } from 'dotenv';
import { z } from 'zod';

// Load backend/.env first, then the monorepo root .env (first value wins).
config({ path: [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../.env')] });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid postgres connection URL'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  // local  = run the exported model inside this backend (used on Vercel)
  // remote = call the Python FastAPI service at ML_SERVICE_URL
  ML_PROVIDER: z.enum(['local', 'remote']).default('local'),
  ML_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  ML_SERVICE_TOKEN: z.string().min(16, 'ML_SERVICE_TOKEN must be at least 16 characters').optional()
    .or(z.literal('').transform(() => undefined)),
  ML_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(8000),
  AQ_FETCH_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(60).default(10),
  // Serverless (Vercel): small connection pool, cron secret, demo account
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(process.env.VERCEL ? 3 : 10),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters').optional()
    .or(z.literal('').transform(() => undefined)),
  DEMO_ACCOUNT_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Fail fast: a server with missing secrets must not start.
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Copy .env.example to .env and fill in the values.');
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
  isProduction: parsed.data.NODE_ENV === 'production',
  isServerless: Boolean(process.env.VERCEL),
};
