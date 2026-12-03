import type {
  AqiCategory,
  Alert,
  AirQualityHistory,
  AuthResult,
  CurrentAirQuality,
  Distribution,
  GeocodingResult,
  HealthProfile,
  HistoryRange,
  HourlyPattern,
  Location,
  ModelInfo,
  Prediction,
  PredictionSummary,
  RiskCategory,
  Settings,
  Symptoms,
  SystemStatus,
  User,
} from '../types/api';
import { request } from './api';

type Signal = AbortSignal | undefined;

export const authApi = {
  login: (email: string, password: string) =>
    request<AuthResult>('/auth/login', { method: 'POST', body: { email, password } }).then((r) => r.data),
  register: (email: string, password: string, displayName?: string) =>
    request<AuthResult>('/auth/register', { method: 'POST', body: { email, password, displayName: displayName || undefined } })
      .then((r) => r.data),
  demo: () => request<AuthResult>('/auth/demo', { method: 'POST' }).then((r) => r.data),
  me: (signal?: Signal) => request<{ user: User }>('/auth/me', { signal }).then((r) => r.data.user),
  deleteAccount: (password: string) => request<void>('/auth/account', { method: 'DELETE', body: { password } }),
};

export const settingsApi = {
  get: (signal?: Signal) => request<{ settings: Settings }>('/settings', { signal }).then((r) => r.data.settings),
  update: (update: Partial<Omit<Settings, 'updatedAt'>>) =>
    request<{ settings: Settings }>('/settings', { method: 'PUT', body: update }).then((r) => r.data.settings),
};

export const locationsApi = {
  list: (signal?: Signal) => request<{ locations: Location[] }>('/locations', { signal }).then((r) => r.data.locations),
  search: (q: string, signal?: Signal) =>
    request<{ results: GeocodingResult[] }>('/locations/search', { query: { q }, signal }).then((r) => r.data.results),
  add: (location: Omit<GeocodingResult, 'countryCode'>) =>
    request<{ location: Location }>('/locations', { method: 'POST', body: location }).then((r) => r.data.location),
};

export const airQualityApi = {
  current: (locationId: number | undefined, signal?: Signal) =>
    request<CurrentAirQuality>('/air-quality/current', { query: { locationId }, signal }).then((r) => r.data),
  history: (locationId: number | undefined, range: HistoryRange, signal?: Signal) =>
    request<AirQualityHistory>('/air-quality/history', { query: { locationId, range }, signal }).then((r) => r.data),
  distribution: (locationId: number | undefined, days: 7 | 30 | 90, signal?: Signal) =>
    request<Distribution>('/analytics/distribution', { query: { locationId, days }, signal }).then((r) => r.data),
  hourlyPattern: (locationId: number | undefined, days: 7 | 30 | 90, signal?: Signal) =>
    request<HourlyPattern>('/analytics/hourly-pattern', { query: { locationId, days }, signal }).then((r) => r.data),
};

export const healthApi = {
  getProfile: (signal?: Signal) =>
    request<{ profile: HealthProfile | null }>('/health-profile', { signal }).then((r) => r.data.profile),
  saveProfile: (profile: Omit<HealthProfile, 'updatedAt'>) =>
    request<{ profile: HealthProfile }>('/health-profile', { method: 'PUT', body: profile }).then((r) => r.data.profile),
};

export interface PredictionHistoryFilters {
  from?: string;
  to?: string;
  locationId?: number;
  riskCategory?: RiskCategory;
  aqiCategory?: AqiCategory;
  limit?: number;
  offset?: number;
}

export const predictionsApi = {
  create: (symptoms: Symptoms, locationId?: number) =>
    request<{ prediction: Prediction }>('/predictions', { method: 'POST', body: { symptoms, locationId } })
      .then((r) => r.data.prediction),
  latest: (signal?: Signal) =>
    request<{ prediction: Prediction | null }>('/predictions/latest', { signal }).then((r) => r.data.prediction),
  byId: (id: string, signal?: Signal) =>
    request<{ prediction: Prediction }>(`/predictions/${id}`, { signal }).then((r) => r.data.prediction),
  history: (filters: PredictionHistoryFilters, signal?: Signal) =>
    request<{ predictions: PredictionSummary[] }>('/predictions/history', { query: { ...filters }, signal })
      .then((r) => ({ predictions: r.data.predictions, total: r.meta?.total ?? 0 })),
};

export const alertsApi = {
  list: (query: { unread?: boolean; severity?: string; limit?: number; offset?: number }, signal?: Signal) =>
    request<{ alerts: Alert[] }>('/alerts', { query, signal })
      .then((r) => ({ alerts: r.data.alerts, total: r.meta?.total ?? 0, unread: r.meta?.unread ?? 0 })),
  markRead: (id: string) => request<void>(`/alerts/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => request<{ updated: number }>('/alerts/read-all', { method: 'PATCH' }),
};

export const systemApi = {
  status: (signal?: Signal) => request<SystemStatus>('/system/status', { signal }).then((r) => r.data),
  modelInfo: (signal?: Signal) => request<ModelInfo>('/analytics/model', { signal }).then((r) => r.data),
};
