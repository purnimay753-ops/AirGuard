import { z } from 'zod';
import { isValidTimeZone } from '../utils/time';

const locationId = z.coerce.number().int().positive('locationId must be a positive integer');

export const locationQuerySchema = z.object({
  locationId: locationId.optional(),
});

export const locationIdParamSchema = z.object({
  locationId,
});

export const historyQuerySchema = z.object({
  locationId: locationId.optional(),
  range: z.enum(['24h', '7d', '30d']).default('24h'),
});

export const analyticsQuerySchema = z.object({
  locationId: locationId.optional(),
  days: z.enum(['7', '30', '90']).default('30').transform(Number),
});

export const locationSearchSchema = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(80),
});

export const addLocationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  state: z.string().trim().max(100).nullable().default(null),
  country: z.string().trim().min(1).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().refine(isValidTimeZone, 'Unknown time zone'),
});

export const updateSettingsSchema = z
  .object({
    dataMode: z.enum(['live', 'demo']),
    defaultLocationId: locationId.nullable(),
    theme: z.enum(['system', 'light', 'dark']),
    aqiAlertThreshold: z.number().int().min(50).max(500),
    alertsEnabled: z.boolean(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one setting to update');

export const alertsQuerySchema = z.object({
  unread: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  severity: z.enum(['info', 'warning', 'critical']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const alertIdParamSchema = z.object({
  id: z.string().uuid('Invalid alert id'),
});
