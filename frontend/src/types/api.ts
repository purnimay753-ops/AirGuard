// Types mirroring the backend's JSON responses.

export type DataSource = 'live' | 'demo';
export type ThemePreference = 'system' | 'light' | 'dark';
export type AqiCategory = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very_poor' | 'severe';
export type RiskCategory = 'low' | 'moderate' | 'high' | 'very_high';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type HistoryRange = '24h' | '7d' | '30d';

export interface User {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
  isDemo: boolean;
}

export interface AuthResult {
  user: User;
  token: string;
  expiresIn: string;
}

export interface Location {
  id: number;
  name: string;
  state: string | null;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface GeocodingResult extends Omit<Location, 'id'> {
  countryCode: string | null;
}

export interface Settings {
  dataMode: DataSource;
  defaultLocationId: number | null;
  theme: ThemePreference;
  aqiAlertThreshold: number;
  alertsEnabled: boolean;
  updatedAt: string;
}

export interface Pollutants {
  pm25: number | null;
  pm10: number | null;
  co: number | null;
  no2: number | null;
  so2: number | null;
  o3: number | null;
}

export interface Weather {
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedMs: number | null;
  pressureHpa: number | null;
}

export interface Reading {
  id: number;
  locationId: number;
  source: DataSource;
  provider: string;
  observedAt: string;
  fetchedAt: string;
  aqi: number | null;
  aqiCategory: AqiCategory | null;
  aqiCategoryLabel: string | null;
  dominantPollutant: string | null;
  pollutants: Pollutants;
  weather: Weather;
}

export interface CurrentAirQuality {
  location: Location;
  source: DataSource;
  reading: Reading;
  category: { key: AqiCategory; label: string; range: string; healthStatement: string };
  freshness: {
    observedAt: string;
    fetchedAt: string;
    stale: boolean;
    providerError: string | null;
    nextScheduledFetchAt: string | null;
    updateIntervalMinutes: number;
  };
  notice: string;
}

export interface HistoryPoint {
  time: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedMs: number | null;
}

export interface AirQualityHistory {
  location: Location;
  source: DataSource;
  range: HistoryRange;
  bucketMinutes: number;
  points: HistoryPoint[];
  notice: string;
}

export interface Distribution {
  location: Location;
  source: DataSource;
  days: number;
  basis: string;
  totalDays: number;
  categories: { key: AqiCategory; label: string; days: number; percentage: number }[];
  daily: { day: string; avgAqi: number | null; maxAqi: number | null; avgPm25: number | null; readings: number; category: AqiCategory | null }[];
}

export interface HourlyPattern {
  location: Location;
  source: DataSource;
  days: number;
  timezone: string;
  hours: { hour: number; avgAqi: number | null; avgPm25: number | null; samples: number }[];
}

export interface HealthProfile {
  age: number;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  smokingStatus: 'never' | 'former' | 'current';
  activityLevel: 'sedentary' | 'light' | 'moderate' | 'active';
  occupationExposure: 'indoor' | 'mixed' | 'outdoor' | 'industrial';
  outdoorHoursPerDay: number;
  hasAsthma: boolean;
  hasCopd: boolean;
  hasAllergies: boolean;
  priorRespiratoryIssues: boolean;
  updatedAt?: string;
}

export interface Symptoms {
  coughFrequency: number;
  shortnessOfBreath: boolean;
  wheezing: boolean;
  chestDiscomfort: boolean;
  recentSymptoms: boolean;
}

export interface Factor {
  key: string;
  label: string;
  direction: 'increased' | 'decreased';
  sharePercent: number;
  scoreChange: number;
  value: string;
  referenceValue: string;
  statement: string;
}

export interface Recommendation {
  id: string;
  category: 'activity' | 'protection' | 'health' | 'monitoring';
  text: string;
}

export interface Prediction {
  id: string;
  createdAt: string;
  modelVersion: string;
  dataSource: DataSource;
  location: { id: number; name: string | null } | null;
  riskScore: number;
  riskCategory: RiskCategory;
  riskCategoryLabel: string;
  probabilities: Record<RiskCategory, number>;
  explanation: {
    method: string;
    referenceScore: number;
    referenceDescription: string;
    note: string;
    factors: Factor[];
  };
  environment: {
    aqi: number | null;
    aqiCategory: AqiCategory | null;
    aqiCategoryLabel: string | null;
    pm25: number | null;
    pm10: number | null;
    no2: number | null;
    so2: number | null;
    co: number | null;
    o3: number | null;
    temperatureC: number | null;
    humidityPct: number | null;
    windSpeedMs: number | null;
    averaging: string;
  };
  symptoms: Symptoms;
  recommendations: {
    headline: string;
    items: Recommendation[];
    seekCareNotice: string | null;
    disclaimer: string;
  };
  disclaimer: string;
}

export interface PredictionSummary {
  id: string;
  createdAt: string;
  location: { id: number; name: string | null } | null;
  dataSource: DataSource;
  riskScore: number;
  riskCategory: RiskCategory;
  riskCategoryLabel: string;
  aqi: number | null;
  pm25: number | null;
  modelVersion: string;
}

export interface Alert {
  id: string;
  type: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  location: { id: number; name: string | null } | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface SystemStatus {
  api: 'up';
  database: 'up' | 'down';
  mlService: 'up' | 'degraded' | 'down';
  modelVersion: string | null;
}

export interface ModelMetrics {
  accuracy: number;
  balanced_accuracy: number;
  precision_macro: number;
  recall_macro: number;
  f1_macro: number;
  roc_auc_ovr_macro: number;
  off_by_two_or_more_rate: number;
}

export interface ModelInfo {
  model_version: string;
  algorithm: string;
  serving?: string;
  best_params: Record<string, number | string | null>;
  calibration: string;
  decision_rule: string;
  trained_at: string;
  classes: RiskCategory[];
  dataset: { name: string; synthetic: boolean; rows_used: number; cleaning_report: { rows_in: number; class_counts: Record<string, number>; missing_values_per_column: Record<string, number> } };
  selection_rule: string;
  comparison: { name: string; display_name: string; selected: boolean; cv_f1_macro: { mean: number; std: number }; test: ModelMetrics; test_recall_very_high: number }[];
  validation_choices: { calibration: string; decision_rule: string };
  final_test_metrics: ModelMetrics & {
    per_class: Record<string, { precision: number; recall: number; 'f1-score': number; support: number }>;
    confusion_matrix: number[][];
  };
  permutation_importance: { feature: string; mean: number; std: number }[];
  engineered_features: Record<string, string>;
  limitations: string[];
}
