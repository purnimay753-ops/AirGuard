import { RequestHandler } from 'express';
import { verifyAccessToken } from '../services/authService';
import { AppError } from '../utils/AppError';

/**
 * Protects a route: expects `Authorization: Bearer <jwt>`.
 * On success sets req.user = { id, email }. Controllers then use req.user.id
 * in every query, so users can only ever reach their own data.
 */
export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    next(AppError.unauthorized('Please log in to continue'));
    return;
  }
  try {
    req.user = verifyAccessToken(header.slice('Bearer '.length).trim());
    next();
  } catch (err) {
    next(err);
  }
};
