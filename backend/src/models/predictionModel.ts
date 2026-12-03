import { query } from '../config/db';
import { DataSource } from '../services/providers/types';

export type RiskCategory = 'low' | 'moderate' | 'high' | 'very_high';

export interface Symptoms {
  coughFrequency: number;
  shortnessOfBreath: boolean;
  wheezing: boolean;
  chestDiscomfort: boolean;
  recentSymptoms: boolean;
}

export interface ExplanationFactor {
  key: string;
  label: string;
  log_odds_effect: number;
  share_percent: number;
  score_change: number;
  direction: 'increased' | 'decreased';
  value: string;
  reference_value: string;
  statement: string;
}

export interface StoredExplanation {
  method: string;
  referenceScore: number;
  referenceDescription: string;
  note: string;
  factors: ExplanationFactor[];
}

export interface PredictionRow {
  id: string;
  user_id: string;
  location_id: number | null;
  location_name: string | null;
  reading_id: number | null;
  data_source: DataSource;
  symptoms: Symptoms;
  profile_snapshot: Record<string, unknown>;
  features: Record<string, number | string | boolean | null>;
  risk_score: number;
  risk_category: RiskCategory;
  probabilities: Record<RiskCategory, number>;
  top_factors: StoredExplanation;
  model_version: string;
  created_at: Date;
}

export interface NewPrediction {
  userId: string;
  locationId: number;
  readingId: number;
  dataSource: DataSource;
  symptoms: Symptoms;
  profileSnapshot: Record<string, unknown>;
  features: Record<string, unknown>;
  riskScore: number;
  riskCategory: RiskCategory;
  probabilities: Record<string, number>;
  explanation: StoredExplanation;
  modelVersion: string;
}

const SELECT_WITH_LOCATION = `SELECT p.*, l.name AS location_name FROM predictions p LEFT JOIN locations l ON l.id = p.location_id`;

export async function insertPrediction(p: NewPrediction): Promise<PredictionRow> {
  const { rows } = await query<{ id: string }>(
    `INSERT INTO predictions (user_id, location_id, reading_id, data_source, symptoms, profile_snapshot, features,
       risk_score, risk_category, probabilities, top_factors, model_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id`,
    [p.userId, p.locationId, p.readingId, p.dataSource, JSON.stringify(p.symptoms), JSON.stringify(p.profileSnapshot),
      JSON.stringify(p.features), p.riskScore, p.riskCategory, JSON.stringify(p.probabilities),
      JSON.stringify(p.explanation), p.modelVersion],
  );
  return (await findPrediction(p.userId, rows[0].id))!;
}

/** Scoped by user id: another user's prediction behaves exactly like a missing one. */
export async function findPrediction(userId: string, id: string): Promise<PredictionRow | null> {
  const { rows } = await query<PredictionRow>(`${SELECT_WITH_LOCATION} WHERE p.user_id = $1 AND p.id = $2`, [userId, id]);
  return rows[0] ?? null;
}

export async function findLatestPrediction(userId: string): Promise<PredictionRow | null> {
  const { rows } = await query<PredictionRow>(
    `${SELECT_WITH_LOCATION} WHERE p.user_id = $1 ORDER BY p.created_at DESC LIMIT 1`, [userId]);
  return rows[0] ?? null;
}

// CPCB AQI ranges, used to filter estimates by the air quality they were made in.
const AQI_RANGES: Record<string, [number, number]> = {
  good: [0, 50], satisfactory: [51, 100], moderate: [101, 200], poor: [201, 300], very_poor: [301, 400], severe: [401, 500],
};

export interface PredictionFilters {
  aqiCategory?: keyof typeof AQI_RANGES;
  from?: string;
  to?: string;
  locationId?: number;
  riskCategory?: RiskCategory;
  limit: number;
  offset: number;
}

export async function listPredictions(userId: string, f: PredictionFilters) {
  const conditions = ['p.user_id = $1'];
  const params: unknown[] = [userId];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    conditions.push(sql.replace('?', `$${params.length}`));
  };
  if (f.from) add('p.created_at >= ?::date', f.from);
  if (f.to) add("p.created_at < (?::date + interval '1 day')", f.to);
  if (f.locationId) add('p.location_id = ?', f.locationId);
  if (f.riskCategory) add('p.risk_category = ?', f.riskCategory);
  if (f.aqiCategory) {
    const [low, high] = AQI_RANGES[f.aqiCategory];
    add("(p.features->>'aqi')::numeric >= ?", low);
    add("(p.features->>'aqi')::numeric <= ?", high);
  }
  const where = conditions.join(' AND ');

  const { rows } = await query<PredictionRow>(
    `${SELECT_WITH_LOCATION} WHERE ${where} ORDER BY p.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, f.limit, f.offset],
  );
  const { rows: count } = await query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM predictions p WHERE ${where}`, params);
  return { rows, total: count[0].n };
}
