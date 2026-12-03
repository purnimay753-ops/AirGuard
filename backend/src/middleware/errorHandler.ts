import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { formatZodIssues } from './validate';

// Error codes/messages that mean "the database is unreachable", not "bad query".
const DB_CONNECTION_CODES = new Set([
  'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN',
  '57P01', '57P03', '08000', '08001', '08003', '08006', '3D000', '28P01',
]);

function isDatabaseConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; errors?: unknown[] };
  if (e.code && DB_CONNECTION_CODES.has(e.code)) return true;
  if (Array.isArray(e.errors) && e.errors.some(isDatabaseConnectionError)) return true; // AggregateError
  return /timeout exceeded when trying to connect|Connection terminated/i.test(e.message ?? '');
}

/**
 * Central error handler. Every response has the shape
 *   { error: { code, message, details? } }
 * Stack traces are logged on the server and never sent to clients.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: formatZodIssues(err) },
    });
    return;
  }

  // Malformed JSON body from express.json()
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } });
    return;
  }

  if (isDatabaseConnectionError(err)) {
    logger.error(`Database unavailable during ${req.method} ${req.originalUrl}`, err);
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'The service is temporarily unavailable. Please try again in a moment.',
      },
    });
    return;
  }

  logger.error(`Unhandled error during ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' },
  });
};
