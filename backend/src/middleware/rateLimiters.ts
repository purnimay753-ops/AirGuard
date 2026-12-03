import rateLimit, { Options } from 'express-rate-limit';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { PostgresRateLimitStore } from './postgresRateLimitStore';

function limiter(windowMs: number, limit: number, message: string, store?: PostgresRateLimitStore) {
  const options: Partial<Options> = {
    windowMs,
    limit,
    standardHeaders: 'draft-7', // sends RateLimit-* headers
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', message)),
    ...(store
      ? {
        store,
        // If the database is briefly unreachable, let the request through (it will fail
        // on its own database call with a clear 503) rather than wrongly rate-limiting it.
        passOnStoreError: true,
      }
      : {}),
  };
  return rateLimit(options);
}

/**
 * Applied to every /api route. A dashboard page makes ~9 requests on load and
 * polls a few endpoints every minute, so the limit must comfortably exceed
 * normal use while still stopping scripted abuse. Kept in memory: it is only a
 * coarse safety net and must not add a database write to every request.
 */
export const globalLimiter = limiter(15 * 60 * 1000, 1000, 'Too many requests. Please slow down and try again shortly.');

/** Brute-force protection for login/register. Shared across instances via PostgreSQL. */
export const authLimiter = limiter(60 * 1000, 5, 'Too many login attempts. Please wait a minute and try again.',
  new PostgresRateLimitStore('auth'));

/** ML predictions are comparatively expensive. Shared across instances via PostgreSQL. */
export const predictionLimiter = limiter(60 * 1000, 20, 'Too many prediction requests. Please wait a minute.',
  new PostgresRateLimitStore('predict'));

logger.debug('Rate limiters configured (auth/predict: PostgreSQL store, global: memory)');
