import { findHealthProfile, HealthProfileInput, toHealthProfileDto } from '../models/healthProfileModel';
import {
  findLatestPrediction,
  findPrediction,
  insertPrediction,
  listPredictions,
  PredictionFilters,
  PredictionRow,
  RiskCategory,
  Symptoms,
} from '../models/predictionModel';
import { getExposureAverages } from '../models/readingModel';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { AQI_CATEGORY_INFO, categoryForAqi } from './aqi/aqiCalculator';
import { getCurrent } from './airQualityService';
import { createRiskEstimateAlert } from './alertEngine';
import { MlFeatures, predictRisk } from './mlClient';
import { buildRecommendations, DISCLAIMER } from './recommendationService';

export const RISK_LABELS: Record<RiskCategory, string> = {
  low: 'Low', moderate: 'Moderate', high: 'High', very_high: 'Very High',
};

const round = (value: number | null | undefined, digits = 1) =>
  value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits));

/**
 * Runs a new risk estimate:
 *   health profile (stored) + symptoms (from the request) + environment (latest
 *   reading for the location, with 24-h / 8-h pollutant averages to match the
 *   training data) → ML service → stored with an exact snapshot of the inputs.
 */
export async function createPrediction(userId: string, input: { locationId?: number; symptoms: Symptoms }) {
  const profileRow = await findHealthProfile(userId);
  if (!profileRow) {
    throw AppError.conflict('Please complete your health profile before running a risk estimate.', 'PROFILE_REQUIRED');
  }
  const { updatedAt: _ignored, ...profile } = toHealthProfileDto(profileRow);

  const current = await getCurrent(userId, input.locationId);
  const reading = current.reading;
  const averages = await getExposureAverages(current.location.id, current.source, new Date(reading.observedAt));

  const features: MlFeatures = {
    age: profile.age,
    gender: profile.gender,
    smoking_status: profile.smokingStatus,
    activity_level: profile.activityLevel,
    occupation_exposure: profile.occupationExposure,
    outdoor_hours_per_day: profile.outdoorHoursPerDay,
    has_asthma: profile.hasAsthma,
    has_copd: profile.hasCopd,
    has_allergies: profile.hasAllergies,
    prior_respiratory_issues: profile.priorRespiratoryIssues,
    cough_frequency: input.symptoms.coughFrequency,
    shortness_of_breath: input.symptoms.shortnessOfBreath,
    wheezing: input.symptoms.wheezing,
    chest_discomfort: input.symptoms.chestDiscomfort,
    recent_symptoms: input.symptoms.recentSymptoms,
    aqi: reading.aqi,
    pm25: round(averages.pm25),
    pm10: round(averages.pm10),
    no2: round(averages.no2),
    so2: round(averages.so2),
    co: round(averages.co, 3),
    o3: round(averages.o3),
    temperature_c: reading.weather.temperatureC,
    humidity_pct: reading.weather.humidityPct,
    wind_speed_ms: reading.weather.windSpeedMs,
  };

  const ml = await predictRisk(features);

  const row = await insertPrediction({
    userId,
    locationId: current.location.id,
    readingId: reading.id,
    dataSource: current.source,
    symptoms: input.symptoms,
    profileSnapshot: profile as unknown as Record<string, unknown>,
    features: features as unknown as Record<string, unknown>,
    riskScore: ml.risk_score,
    riskCategory: ml.risk_category,
    probabilities: ml.probabilities,
    explanation: {
      method: ml.explanation.method,
      referenceScore: ml.explanation.reference_score,
      referenceDescription: ml.explanation.reference_description,
      note: ml.explanation.note,
      factors: ml.explanation.top_factors,
    },
    modelVersion: ml.model_version,
  });

  await createRiskEstimateAlert(userId, row, current.location.name)
    .catch((err) => logger.error('Could not create risk alert', err));

  return toPredictionDto(row);
}

export function toPredictionDto(row: PredictionRow) {
  const f = row.features;
  const aqi = typeof f.aqi === 'number' ? f.aqi : null;
  const aqiCategory = aqi === null ? null : categoryForAqi(aqi);
  const explanation = row.top_factors;

  return {
    id: row.id,
    createdAt: row.created_at.toISOString(),
    modelVersion: row.model_version,
    dataSource: row.data_source,
    location: row.location_id ? { id: row.location_id, name: row.location_name } : null,
    riskScore: row.risk_score,
    riskCategory: row.risk_category,
    riskCategoryLabel: RISK_LABELS[row.risk_category],
    probabilities: row.probabilities,
    explanation: {
      method: explanation.method,
      referenceScore: explanation.referenceScore,
      referenceDescription: explanation.referenceDescription,
      note: explanation.note,
      factors: explanation.factors.map((x) => ({
        key: x.key,
        label: x.label,
        direction: x.direction,
        sharePercent: x.share_percent,
        scoreChange: x.score_change,
        value: x.value,
        referenceValue: x.reference_value,
        statement: x.statement,
      })),
    },
    environment: {
      aqi,
      aqiCategory,
      aqiCategoryLabel: aqiCategory ? AQI_CATEGORY_INFO[aqiCategory].label : null,
      pm25: f.pm25, pm10: f.pm10, no2: f.no2, so2: f.so2, co: f.co, o3: f.o3,
      temperatureC: f.temperature_c, humidityPct: f.humidity_pct, windSpeedMs: f.wind_speed_ms,
      averaging: 'AQI and PM2.5/PM10/NO₂/SO₂ are 24-hour averages; CO and O₃ are 8-hour averages; weather is the latest reading.',
    },
    symptoms: row.symptoms,
    recommendations: buildRecommendations({
      riskCategory: row.risk_category,
      aqiCategory,
      profile: row.profile_snapshot as unknown as HealthProfileInput,
      symptoms: row.symptoms,
    }),
    disclaimer: DISCLAIMER,
  };
}

export function toPredictionSummary(row: PredictionRow) {
  return {
    id: row.id,
    createdAt: row.created_at.toISOString(),
    location: row.location_id ? { id: row.location_id, name: row.location_name } : null,
    dataSource: row.data_source,
    riskScore: row.risk_score,
    riskCategory: row.risk_category,
    riskCategoryLabel: RISK_LABELS[row.risk_category],
    aqi: row.features.aqi,
    pm25: row.features.pm25,
    modelVersion: row.model_version,
  };
}

export async function getPrediction(userId: string, id: string) {
  const row = await findPrediction(userId, id);
  if (!row) throw AppError.notFound('Prediction not found');
  return toPredictionDto(row);
}

export async function getLatestPrediction(userId: string) {
  const row = await findLatestPrediction(userId);
  return row ? toPredictionDto(row) : null;
}

export async function getPredictionHistory(userId: string, filters: PredictionFilters) {
  const { rows, total } = await listPredictions(userId, filters);
  return { predictions: rows.map(toPredictionSummary), total };
}
