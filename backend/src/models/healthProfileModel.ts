import { query } from '../config/db';

export type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type SmokingStatus = 'never' | 'former' | 'current';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active';
export type OccupationExposure = 'indoor' | 'mixed' | 'outdoor' | 'industrial';

export interface HealthProfileRow {
  user_id: string;
  age: number;
  gender: Gender;
  smoking_status: SmokingStatus;
  activity_level: ActivityLevel;
  occupation_exposure: OccupationExposure;
  outdoor_hours_per_day: number;
  has_asthma: boolean;
  has_copd: boolean;
  has_allergies: boolean;
  prior_respiratory_issues: boolean;
  updated_at: Date;
}

export interface HealthProfileInput {
  age: number;
  gender: Gender;
  smokingStatus: SmokingStatus;
  activityLevel: ActivityLevel;
  occupationExposure: OccupationExposure;
  outdoorHoursPerDay: number;
  hasAsthma: boolean;
  hasCopd: boolean;
  hasAllergies: boolean;
  priorRespiratoryIssues: boolean;
}

export interface HealthProfileDto extends HealthProfileInput {
  updatedAt: string;
}

export const toHealthProfileDto = (row: HealthProfileRow): HealthProfileDto => ({
  age: row.age,
  gender: row.gender,
  smokingStatus: row.smoking_status,
  activityLevel: row.activity_level,
  occupationExposure: row.occupation_exposure,
  outdoorHoursPerDay: row.outdoor_hours_per_day,
  hasAsthma: row.has_asthma,
  hasCopd: row.has_copd,
  hasAllergies: row.has_allergies,
  priorRespiratoryIssues: row.prior_respiratory_issues,
  updatedAt: row.updated_at.toISOString(),
});

export async function findHealthProfile(userId: string): Promise<HealthProfileRow | null> {
  const { rows } = await query<HealthProfileRow>('SELECT * FROM health_profiles WHERE user_id = $1', [userId]);
  return rows[0] ?? null;
}

export async function upsertHealthProfile(userId: string, p: HealthProfileInput): Promise<HealthProfileRow> {
  const { rows } = await query<HealthProfileRow>(
    `INSERT INTO health_profiles (user_id, age, gender, smoking_status, activity_level, occupation_exposure,
       outdoor_hours_per_day, has_asthma, has_copd, has_allergies, prior_respiratory_issues)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (user_id) DO UPDATE SET
       age = EXCLUDED.age, gender = EXCLUDED.gender, smoking_status = EXCLUDED.smoking_status,
       activity_level = EXCLUDED.activity_level, occupation_exposure = EXCLUDED.occupation_exposure,
       outdoor_hours_per_day = EXCLUDED.outdoor_hours_per_day, has_asthma = EXCLUDED.has_asthma,
       has_copd = EXCLUDED.has_copd, has_allergies = EXCLUDED.has_allergies,
       prior_respiratory_issues = EXCLUDED.prior_respiratory_issues, updated_at = now()
     RETURNING *`,
    [userId, p.age, p.gender, p.smokingStatus, p.activityLevel, p.occupationExposure, p.outdoorHoursPerDay,
      p.hasAsthma, p.hasCopd, p.hasAllergies, p.priorRespiratoryIssues],
  );
  return rows[0];
}
