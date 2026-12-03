import { Router } from 'express';
import * as systemController from '../controllers/systemController';
import { asyncHandler } from '../utils/asyncHandler';

export const systemRoutes = Router();

systemRoutes.get('/health', systemController.health);
systemRoutes.get('/status', asyncHandler(systemController.status));
systemRoutes.get('/cron/refresh', asyncHandler(systemController.cronRefresh));
