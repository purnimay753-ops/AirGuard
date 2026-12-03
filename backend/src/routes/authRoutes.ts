import { Router } from 'express';
import * as authController from '../controllers/authController';
import { blockDemoAccount } from '../middleware/demoGuard';
import { authLimiter } from '../middleware/rateLimiters';
import { requireAuth } from '../middleware/requireAuth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { deleteAccountSchema, loginSchema, registerSchema } from '../validators/authSchemas';

export const authRoutes = Router();

authRoutes.post('/register', authLimiter, validate({ body: registerSchema }), asyncHandler(authController.register));
authRoutes.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(authController.login));
authRoutes.post('/demo', authLimiter, asyncHandler(authController.demo));
authRoutes.get('/me', requireAuth, asyncHandler(authController.me));
authRoutes.delete(
  '/account',
  requireAuth,
  blockDemoAccount,
  authLimiter,
  validate({ body: deleteAccountSchema }),
  asyncHandler(authController.deleteAccount),
);
