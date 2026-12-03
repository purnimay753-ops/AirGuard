import { RequestHandler } from 'express';
import { ZodError, ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError';

export interface FieldIssue {
  field: string;
  message: string;
}

export function formatZodIssues(error: ZodError): FieldIssue[] {
  return error.issues.map((issue) => ({ field: issue.path.join('.') || '(root)', message: issue.message }));
}

interface RequestSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/**
 * Validates and *replaces* req.body / req.query / req.params with the parsed
 * (typed, defaulted, stripped-of-unknown-keys) values.
 */
export const validate =
  (schemas: RequestSchemas): RequestHandler =>
  (req, _res, next) => {
    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        next(AppError.badRequest('Invalid input', formatZodIssues(result.error)));
        return;
      }
      (req as unknown as Record<string, unknown>)[key] = result.data;
    }
    next();
  };
