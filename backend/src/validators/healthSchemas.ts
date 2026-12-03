import { z } from 'zod';

export const healthProfileSchema = z
  .object({
    age: z.number().int('Age must be a whole number').min(10, 'Age must be at least 10').max(100, 'Age must be at most 100'),
    gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
    smokingStatus: z.enum(['never', 'former', 'current']),
    activityLevel: z.enum(['sedentary', 'light', 'moderate', 'active']),
    occupationExposure: z.enum(['indoor', 'mixed', 'outdoor', 'industrial']),
    outdoorHoursPerDay: z.number().min(0).max(24),
    hasAsthma: z.boolean(),
    hasCopd: z.boolean(),
    hasAllergies: z.boolean(),
    priorRespiratoryIssues: z.boolean(),
  })
  .strict();

export const createPredictionSchema = z
  .object({
    locationId: z.number().int().positive().optional(),
    symptoms: z
      .object({
        coughFrequency: z.number().int().min(0).max(3),   // 0 none, 1 occasional, 2 frequent, 3 persistent
        shortnessOfBreath: z.boolean(),
        wheezing: z.boolean(),
        chestDiscomfort: z.boolean(),
        recentSymptoms: z.boolean(),
      })
      .strict(),
  })
  .strict();

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const predictionHistoryQuerySchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  locationId: z.coerce.number().int().positive().optional(),
  riskCategory: z.enum(['low', 'moderate', 'high', 'very_high']).optional(),
  aqiCategory: z.enum(['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const predictionIdParamSchema = z.object({ id: z.string().uuid('Invalid prediction id') });
