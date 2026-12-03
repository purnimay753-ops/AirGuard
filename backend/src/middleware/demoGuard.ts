import { RequestHandler } from 'express';
import { isDemoEmail } from '../services/demoAccountService';
import { AppError } from '../utils/AppError';

/** Blocks changes that would affect every visitor of the shared demo account. */
export const blockDemoAccount: RequestHandler = (req, _res, next) => {
  if (req.user && isDemoEmail(req.user.email)) {
    next(AppError.forbidden('This action is not available on the shared demo account. Create your own free account to do this.'));
    return;
  }
  next();
};
