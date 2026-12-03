import { Router } from 'express';
import * as aq from '../controllers/airQualityController';
import * as alerts from '../controllers/alertController';
import * as health from '../controllers/healthController';
import * as locations from '../controllers/locationController';
import * as settings from '../controllers/settingsController';
import { requireAuth } from '../middleware/requireAuth';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import {
  addLocationSchema,
  alertIdParamSchema,
  alertsQuerySchema,
  analyticsQuerySchema,
  historyQuerySchema,
  locationIdParamSchema,
  locationQuerySchema,
  locationSearchSchema,
  updateSettingsSchema,
} from '../validators/airQualitySchemas';

// --- /api/air-quality ---  (static paths before the /:locationId parameter route)
export const airQualityRoutes = Router();
airQualityRoutes.use(requireAuth);
airQualityRoutes.get('/current', validate({ query: locationQuerySchema }), asyncHandler(aq.current));
airQualityRoutes.get('/history', validate({ query: historyQuerySchema }), asyncHandler(aq.history));
airQualityRoutes.get('/:locationId', validate({ params: locationIdParamSchema }), asyncHandler(aq.byLocation));

// --- /api/weather ---
export const weatherRoutes = Router();
weatherRoutes.use(requireAuth);
weatherRoutes.get('/current', validate({ query: locationQuerySchema }), asyncHandler(aq.weather));

// --- /api/analytics ---
export const analyticsRoutes = Router();
analyticsRoutes.use(requireAuth);
analyticsRoutes.get('/distribution', validate({ query: analyticsQuerySchema }), asyncHandler(aq.distribution));
analyticsRoutes.get('/hourly-pattern', validate({ query: analyticsQuerySchema }), asyncHandler(aq.hourlyPattern));
analyticsRoutes.get('/model', asyncHandler(health.modelInfo));

// --- /api/locations ---
export const locationRoutes = Router();
locationRoutes.use(requireAuth);
locationRoutes.get('/', asyncHandler(locations.list));
locationRoutes.get('/search', validate({ query: locationSearchSchema }), asyncHandler(locations.search));
locationRoutes.post('/', validate({ body: addLocationSchema }), asyncHandler(locations.add));

// --- /api/settings ---
export const settingsRoutes = Router();
settingsRoutes.use(requireAuth);
settingsRoutes.get('/', asyncHandler(settings.get));
settingsRoutes.put('/', validate({ body: updateSettingsSchema }), asyncHandler(settings.update));

// --- /api/alerts ---
export const alertRoutes = Router();
alertRoutes.use(requireAuth);
alertRoutes.get('/', validate({ query: alertsQuerySchema }), asyncHandler(alerts.list));
alertRoutes.patch('/read-all', asyncHandler(alerts.markAllRead));
alertRoutes.patch('/:id/read', validate({ params: alertIdParamSchema }), asyncHandler(alerts.markRead));
