import { Router } from 'express';
import * as health from '../controllers/healthController';
import { blockDemoAccount } from '../middleware/demoGuard';
import { predictionLimiter } from '../middleware/rateLimiters';
import { requireAuth } from '../middleware/requireAuth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  createPredictionSchema,
  healthProfileSchema,
  predictionHistoryQuerySchema,
  predictionIdParamSchema,
} from '../validators/healthSchemas';

// --- /api/health-profile ---  (POST and PUT both create-or-replace)
export const healthProfileRoutes = Router();
healthProfileRoutes.use(requireAuth);
healthProfileRoutes.get('/', asyncHandler(health.getProfile));
healthProfileRoutes.post('/', blockDemoAccount, validate({ body: healthProfileSchema }), asyncHandler(health.saveProfile));
healthProfileRoutes.put('/', blockDemoAccount, validate({ body: healthProfileSchema }), asyncHandler(health.saveProfile));

// --- /api/predictions ---  (static paths before /:id)
export const predictionRoutes = Router();
predictionRoutes.use(requireAuth);
predictionRoutes.post('/', predictionLimiter, validate({ body: createPredictionSchema }), asyncHandler(health.createPrediction));
predictionRoutes.get('/history', validate({ query: predictionHistoryQuerySchema }), asyncHandler(health.predictionHistory));
predictionRoutes.get('/latest', asyncHandler(health.latestPrediction));
predictionRoutes.get('/:id', validate({ params: predictionIdParamSchema }), asyncHandler(health.predictionById));
