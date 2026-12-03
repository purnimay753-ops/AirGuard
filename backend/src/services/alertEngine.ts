import { AlertSeverity, AlertType, createAlertIfNew } from '../models/alertModel';
import { getLatestReading, getMeanPm25, getReadingAtOrBefore } from '../models/readingModel';
import { PredictionRow } from '../models/predictionModel';
import { findAlertSubscribers, getSettings } from '../models/settingsModel';
import { HOUR_MS, localDateKey } from '../utils/time';
import { AQI_CATEGORY_INFO, AqiCategory } from './aqi/aqiCalculator';
import { DataSource, LocationRef } from './providers/types';

/**
 * Rule-based alerting on the latest stored reading. (Alerts are deterministic
 * rules on purpose: they must be predictable and explainable. The ML model is
 * used for the personal risk estimate, not for these environmental alerts.)
 *
 * Who receives them: users whose default location is this location, whose
 * selected data mode matches, and who have alerts enabled.
 *
 * Deduplication keys make each alert fire at most once per period
 * (per day for thresholds, per 6 h / 3 h for spikes / deterioration).
 */

const PM25_SPIKE_MIN = 60;          // µg/m³: upper limit of CPCB "Satisfactory" for PM2.5
const PM25_SPIKE_RATIO = 1.8;       // current value vs trailing 24-h mean
const RAPID_RISE_AQI = 50;          // AQI points
const RAPID_RISE_WINDOW_MS = 3 * HOUR_MS;

interface Candidate {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  dedupeKey: string;
}

/** Alert after a High / Very High model-estimated risk (at most once per category per day). */
export async function createRiskEstimateAlert(userId: string, prediction: PredictionRow, locationName: string): Promise<boolean> {
  if (prediction.risk_category !== 'high' && prediction.risk_category !== 'very_high') return false;
  const settings = await getSettings(userId);
  if (!settings.alerts_enabled) return false;

  const label = prediction.risk_category === 'very_high' ? 'Very High' : 'High';
  const day = localDateKey(prediction.created_at, 'Asia/Kolkata');
  return createAlertIfNew({
    userId,
    locationId: prediction.location_id,
    type: 'high_risk_estimate',
    severity: prediction.risk_category === 'very_high' ? 'critical' : 'warning',
    title: `${label} respiratory risk estimate`,
    message: `Your latest model-estimated respiratory risk is ${label} (score ${prediction.risk_score}) for ${locationName}. ` +
      'See the recommendations on the Health Risk page. This is an estimate, not a medical diagnosis.',
    metadata: { predictionId: prediction.id, riskScore: prediction.risk_score, riskCategory: prediction.risk_category },
    dedupeKey: `risk:${prediction.risk_category}:${day}`,
  });
}

export async function evaluateAlerts(location: LocationRef, source: DataSource): Promise<number> {
  const subscribers = await findAlertSubscribers(location.id, source);
  if (subscribers.length === 0) return 0;

  const latest = await getLatestReading(location.id, source);
  if (!latest || latest.aqi === null || !latest.aqi_category) return 0;

  const aqi = latest.aqi;
  const category = AQI_CATEGORY_INFO[latest.aqi_category as AqiCategory];
  const observed = latest.observed_at;
  const day = localDateKey(observed, location.timezone);
  const time = new Intl.DateTimeFormat('en-IN', { timeZone: location.timezone, hour: 'numeric', minute: '2-digit' }).format(observed);
  const scope = `${location.id}:${source}`;
  const base = { aqi, category: latest.aqi_category, observedAt: observed.toISOString(), source };

  const shared: Candidate[] = [];

  // 1. AQI thresholds (only the higher one for a given reading)
  if (aqi > 200) {
    shared.push({
      type: 'aqi_threshold_200',
      severity: aqi > 300 ? 'critical' : 'warning',
      title: `AQI above 200 in ${location.name}`,
      message: `Estimated AQI reached ${aqi} (${category.label}) at ${time}. CPCB guidance: ${category.healthStatement} ` +
        'Consider limiting prolonged or strenuous outdoor activity.',
      metadata: base,
      dedupeKey: `aqi200:${scope}:${day}`,
    });
  } else if (aqi > 100) {
    shared.push({
      type: 'aqi_threshold_100',
      severity: 'info',
      title: `AQI above 100 in ${location.name}`,
      message: `Estimated AQI reached ${aqi} (${category.label}) at ${time}. Sensitive groups may want to reduce prolonged outdoor exertion.`,
      metadata: base,
      dedupeKey: `aqi100:${scope}:${day}`,
    });
  }

  // 2. PM2.5 spike relative to the past 24 hours
  if (latest.pm25 !== null && latest.pm25 >= PM25_SPIKE_MIN) {
    const mean24h = await getMeanPm25(location.id, source, new Date(observed.getTime() - 24 * HOUR_MS), observed);
    if (mean24h && latest.pm25 >= PM25_SPIKE_RATIO * mean24h) {
      shared.push({
        type: 'pm25_spike',
        severity: 'warning',
        title: `PM2.5 unusually high in ${location.name}`,
        message: `PM2.5 is ${latest.pm25} µg/m³, about ${(latest.pm25 / mean24h).toFixed(1)}× the average of the past 24 hours (${mean24h.toFixed(1)} µg/m³).`,
        metadata: { ...base, pm25: latest.pm25, mean24h: Number(mean24h.toFixed(1)) },
        dedupeKey: `pm25spike:${scope}:${Math.floor(observed.getTime() / (6 * HOUR_MS))}`,
      });
    }
  }

  // 3. Sudden deterioration
  const earlier = await getReadingAtOrBefore(location.id, source, new Date(observed.getTime() - RAPID_RISE_WINDOW_MS));
  if (earlier?.aqi != null && aqi - earlier.aqi >= RAPID_RISE_AQI) {
    shared.push({
      type: 'rapid_deterioration',
      severity: 'warning',
      title: `Air quality worsening quickly in ${location.name}`,
      message: `Estimated AQI rose from ${earlier.aqi} to ${aqi} in about 3 hours.`,
      metadata: { ...base, previousAqi: earlier.aqi, previousObservedAt: earlier.observed_at.toISOString() },
      dedupeKey: `rapid:${scope}:${Math.floor(observed.getTime() / RAPID_RISE_WINDOW_MS)}`,
    });
  }

  let created = 0;
  for (const subscriber of subscribers) {
    const candidates = [...shared];

    // 4. User's personal threshold (if different from the built-in 100/200)
    const threshold = subscriber.aqi_alert_threshold;
    if (threshold !== 100 && threshold !== 200 && aqi > threshold) {
      candidates.push({
        type: 'aqi_custom_threshold',
        severity: 'warning',
        title: `AQI above your limit of ${threshold}`,
        message: `Estimated AQI in ${location.name} is ${aqi} (${category.label}), above the alert level you set (${threshold}).`,
        metadata: { ...base, threshold },
        dedupeKey: `aqiCustom${threshold}:${scope}:${day}`,
      });
    }

    for (const c of candidates) {
      if (await createAlertIfNew({ ...c, userId: subscriber.user_id, locationId: location.id })) created++;
    }
  }
  return created;
}
