import crypto from 'node:crypto';
import { Request, Response } from 'express';
import { deleteExpiredRateLimits } from '../middleware/postgresRateLimitStore';
import { runRefreshCycle } from '../services/scheduler';
import { AppError } from '../utils/AppError';
import { isDatabaseReachable } from '../config/db';
import { env } from '../config/env';
import { providerHealth } from '../services/airQualityService';
import { getMlHealth } from '../services/mlClient';
import { schedulerState } from '../services/schedulerState';

/**
 * Daily maintenance, called by Vercel Cron (vercel.json). On serverless hosting there is no
 * always-on process, so this replaces the in-process scheduler: it refreshes every tracked
 * city (and backfills history for new ones) and clears expired rate-limit counters.
 * Vercel sends "Authorization: Bearer <CRON_SECRET>" automatically.
 */
export async function cronRefresh(req: Request, res: Response) {
  if (!env.CRON_SECRET) throw AppError.notFound('Cron is not configured');
  const header = req.headers.authorization ?? '';
  const expected = `Bearer ${env.CRON_SECRET}`;
  const ok = header.length === expected.length && crypto.timingSafeEqual(Buffer.from(header), Buffer.from(expected));
  if (!ok) throw AppError.unauthorized('Invalid cron secret');

  const started = Date.now();
  const stats = await runRefreshCycle();
  const expiredRateLimits = await deleteExpiredRateLimits();
  res.json({ data: { stats, expiredRateLimits, seconds: Math.round((Date.now() - started) / 100) / 10 } });
}

/** Liveness probe: the process is up. */
export function health(_req: Request, res: Response) {
  res.json({ data: { status: 'ok', time: new Date().toISOString() } });
}

/** Dependency status, shown as a banner in the UI. The ML service is added in Phase 4. */
export async function status(_req: Request, res: Response) {
  const [databaseUp, ml] = await Promise.all([isDatabaseReachable(), getMlHealth()]);
  const database = databaseUp ? 'up' : 'down';
  res.status(databaseUp ? 200 : 503).json({
    data: {
      api: 'up',
      database,
      mlService: ml.status,
      modelVersion: ml.modelVersion,
      providers: providerHealth,
      mlProvider: env.ML_PROVIDER,
      hosting: env.isServerless ? 'serverless (data refreshes on demand + daily cron)' : 'server (background scheduler)',
      scheduler: {
        started: schedulerState.started,
        running: schedulerState.running,
        intervalMinutes: env.AQ_FETCH_INTERVAL_MINUTES,
        lastRunFinishedAt: schedulerState.lastRunFinishedAt?.toISOString() ?? null,
        nextRunAt: schedulerState.nextRunAt?.toISOString() ?? null,
      },
      checkedAt: new Date().toISOString(),
    },
  });
}
