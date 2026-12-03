import { env } from '../config/env';
import { registerActiveModel } from '../models/mlModelRegistry';
import { ExplanationFactor, RiskCategory } from '../models/predictionModel';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { MODEL, predictLocalWithExplanation } from './localRiskModel';

/** Exactly the fields the ML service's PredictionInput accepts (snake_case, as in training). */
export interface MlFeatures {
  age: number;
  gender: string;
  smoking_status: string;
  activity_level: string;
  occupation_exposure: string;
  outdoor_hours_per_day: number;
  has_asthma: boolean;
  has_copd: boolean;
  has_allergies: boolean;
  prior_respiratory_issues: boolean;
  cough_frequency: number;
  shortness_of_breath: boolean;
  wheezing: boolean;
  chest_discomfort: boolean;
  recent_symptoms: boolean;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  wind_speed_ms: number | null;
}

export interface MlPrediction {
  risk_score: number;
  risk_category: RiskCategory;
  probabilities: Record<RiskCategory, number>;
  model_version: string;
  explanation: {
    method: string;
    reference_score: number;
    reference_description: string;
    top_factors: ExplanationFactor[];
    note: string;
  };
  disclaimer: string;
}

const UNAVAILABLE_MESSAGE =
  'The risk estimation service is temporarily unavailable. Air-quality monitoring still works; please try the risk estimate again shortly.';

async function callMl<T>(path: string, init: RequestInit = {}, timeoutMs = env.ML_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${env.ML_SERVICE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(env.ML_SERVICE_TOKEN ? { 'X-Internal-Token': env.ML_SERVICE_TOKEN } : {}),
      },
    });
  } catch (err) {
    logger.warn(`ML service unreachable at ${env.ML_SERVICE_URL}${path}: ${err instanceof Error ? err.message : err}`);
    throw new AppError(503, 'ML_SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }

  if (res.ok) return (await res.json()) as T;

  const body = await res.text();
  if (res.status === 503) throw new AppError(503, 'ML_MODEL_NOT_LOADED', 'The risk model is not loaded yet. Please try again later.');
  if (res.status === 401) {
    logger.error('ML service rejected the internal token. Check ML_SERVICE_TOKEN matches in both services.');
    throw new AppError(503, 'ML_SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
  }
  if (res.status === 422) {
    // Our backend validated the input, so this means the two services disagree on the schema: a bug.
    throw new Error(`ML service rejected the feature payload: ${body.slice(0, 500)}`);
  }
  logger.error(`ML service error ${res.status}: ${body.slice(0, 300)}`);
  throw new AppError(503, 'ML_SERVICE_UNAVAILABLE', UNAVAILABLE_MESSAGE);
}

export async function predictRisk(features: MlFeatures): Promise<MlPrediction> {
  if (env.ML_PROVIDER === 'local') return predictLocalWithExplanation(features);
  return callMl<MlPrediction>('/predict', { method: 'POST', body: JSON.stringify(features) });
}

let modelInfoCache: { expires: number; value: unknown } | null = null;
const MODEL_INFO_TTL_MS = 5 * 60 * 1000;

export async function getModelInfo(): Promise<Record<string, unknown>> {
  if (env.ML_PROVIDER === 'local') return MODEL.model_card;
  if (modelInfoCache && modelInfoCache.expires > Date.now()) return modelInfoCache.value as Record<string, unknown>;
  const value = await callMl<Record<string, unknown>>('/model-info');
  modelInfoCache = { expires: Date.now() + MODEL_INFO_TTL_MS, value };
  return value;
}

export async function getMlHealth(): Promise<{ status: 'up' | 'degraded' | 'down'; modelVersion: string | null }> {
  if (env.ML_PROVIDER === 'local') return { status: 'up', modelVersion: MODEL.model_version };
  try {
    const health = await callMl<{ model_loaded: boolean; model_version: string | null }>('/health', {}, 2000);
    return { status: health.model_loaded ? 'up' : 'degraded', modelVersion: health.model_version };
  } catch {
    return { status: 'down', modelVersion: null };
  }
}

/** Copies the served model's metadata into the ml_models table (for the report / audit trail). */
export async function syncModelRegistry(): Promise<void> {
  try {
    const info = await getModelInfo();
    const dataset = info.dataset as { name: string };
    await registerActiveModel({
      version: String(info.model_version),
      algorithm: String(info.algorithm),
      datasetName: dataset.name,
      metrics: info.final_test_metrics,
      trainedAt: String(info.trained_at),
    });
    logger.info(`ML model registered: ${info.model_version} (${info.algorithm})`);
  } catch (err) {
    logger.warn(`Could not sync ML model registry: ${err instanceof Error ? err.message : err}`);
  }
}
