import { Router } from 'express';
import {
  airQualityRoutes,
  alertRoutes,
  analyticsRoutes,
  locationRoutes,
  settingsRoutes,
  weatherRoutes,
} from './airQualityRoutes';
import { authRoutes } from './authRoutes';
import { healthProfileRoutes, predictionRoutes } from './healthRoutes';
import { systemRoutes } from './systemRoutes';

/** Mounts every feature router under /api. */
export const apiRouter = Router();

apiRouter.use('/auth', authRoutes);
apiRouter.use('/system', systemRoutes);
apiRouter.use('/locations', locationRoutes);
apiRouter.use('/settings', settingsRoutes);
apiRouter.use('/air-quality', airQualityRoutes);
apiRouter.use('/weather', weatherRoutes);
apiRouter.use('/analytics', analyticsRoutes);
apiRouter.use('/alerts', alertRoutes);
apiRouter.use('/health-profile', healthProfileRoutes);
apiRouter.use('/predictions', predictionRoutes);
