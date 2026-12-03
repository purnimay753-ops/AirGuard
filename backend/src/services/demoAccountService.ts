import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../config/db';
import { env } from '../config/env';
import { upsertHealthProfile } from '../models/healthProfileModel';
import { createUser, findUserByEmail, UserRow } from '../models/userModel';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { createPrediction } from './predictionService';

/**
 * Shared, read-mostly demo account so evaluators can explore without registering.
 *
 * Security:
 *  - The email uses the reserved ".invalid" domain and normal registration refuses it,
 *    so nobody can register this address and have the demo button log into their account.
 *  - Its password is random and never stored or shown; the only way in is /auth/demo.
 *  - Profile changes and account deletion are blocked (see middleware/demoGuard.ts).
 */
export const DEMO_EMAIL = 'demo@airguard.invalid';

export const isDemoEmail = (email: string) => email.toLowerCase() === DEMO_EMAIL;

const DEMO_PROFILE = {
  age: 42, gender: 'female' as const, smokingStatus: 'never' as const, activityLevel: 'moderate' as const,
  occupationExposure: 'mixed' as const, outdoorHoursPerDay: 3, hasAsthma: true, hasCopd: false,
  hasAllergies: true, priorRespiratoryIssues: false,
};

// A few example estimates in different cities so History/Health Risk are not empty.
const DEMO_ESTIMATES = [
  { city: 'Bengaluru', symptoms: { coughFrequency: 0, shortnessOfBreath: false, wheezing: false, chestDiscomfort: false, recentSymptoms: false } },
  { city: 'Mumbai', symptoms: { coughFrequency: 1, shortnessOfBreath: false, wheezing: true, chestDiscomfort: false, recentSymptoms: false } },
  { city: 'Delhi', symptoms: { coughFrequency: 2, shortnessOfBreath: true, wheezing: true, chestDiscomfort: false, recentSymptoms: true } },
];

async function createDemoUser(): Promise<UserRow> {
  const unusablePassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  try {
    return await createUser(DEMO_EMAIL, unusablePassword, 'Demo user');
  } catch (err) {
    // Two first-time demo logins at the same moment: the other one created it.
    if ((err as { code?: string }).code === '23505') return (await findUserByEmail(DEMO_EMAIL))!;
    throw err;
  }
}

/** Returns the demo user, creating and seeding it on first use. */
export async function getOrCreateDemoUser(): Promise<UserRow> {
  if (!env.DEMO_ACCOUNT_ENABLED) throw AppError.notFound('The demo account is not available');

  const user = (await findUserByEmail(DEMO_EMAIL)) ?? (await createDemoUser());
  const { rows } = await query<{ n: number }>('SELECT COUNT(*)::int AS n FROM predictions WHERE user_id = $1', [user.id]);
  if (rows[0].n > 0) return user;

  await upsertHealthProfile(user.id, DEMO_PROFILE);
  await query(
    `UPDATE user_settings SET data_mode = 'demo',
       default_location_id = (SELECT id FROM locations WHERE name = 'Delhi' ORDER BY id LIMIT 1)
     WHERE user_id = $1`,
    [user.id],
  );
  for (const estimate of DEMO_ESTIMATES) {
    const { rows: loc } = await query<{ id: number }>('SELECT id FROM locations WHERE name = $1 ORDER BY id LIMIT 1', [estimate.city]);
    if (!loc[0]) continue;
    try {
      await createPrediction(user.id, { locationId: loc[0].id, symptoms: estimate.symptoms });
    } catch (err) {
      logger.warn(`Could not seed demo estimate for ${estimate.city}: ${err instanceof Error ? err.message : err}`);
    }
  }
  logger.info('Demo account created and seeded');
  return user;
}
