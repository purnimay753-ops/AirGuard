import type { AqiCategory, RiskCategory } from '../types/api';

/**
 * CPCB AQI category colours (official scheme: green → maroon), with text
 * colours chosen for readable contrast on each background.
 */
export const AQI_CATEGORIES: Record<AqiCategory, { label: string; range: string; color: string; text: string }> = {
  good: { label: 'Good', range: '0–50', color: '#1f9d55', text: '#ffffff' },
  satisfactory: { label: 'Satisfactory', range: '51–100', color: '#8cc63f', text: '#1a2e05' },
  moderate: { label: 'Moderate', range: '101–200', color: '#f2c200', text: '#3d2e00' },
  poor: { label: 'Poor', range: '201–300', color: '#f28c1e', text: '#3b1d00' },
  very_poor: { label: 'Very Poor', range: '301–400', color: '#d93a2b', text: '#ffffff' },
  severe: { label: 'Severe', range: '401–500', color: '#8b1c1c', text: '#ffffff' },
};

export const AQI_ORDER: AqiCategory[] = ['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe'];

/** Band limits used to shade AQI charts. */
export const AQI_BANDS: { key: AqiCategory; from: number; to: number }[] = [
  { key: 'good', from: 0, to: 50 },
  { key: 'satisfactory', from: 50, to: 100 },
  { key: 'moderate', from: 100, to: 200 },
  { key: 'poor', from: 200, to: 300 },
  { key: 'very_poor', from: 300, to: 400 },
  { key: 'severe', from: 400, to: 500 },
];

export function categoryForAqi(aqi: number): AqiCategory {
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'satisfactory';
  if (aqi <= 200) return 'moderate';
  if (aqi <= 300) return 'poor';
  if (aqi <= 400) return 'very_poor';
  return 'severe';
}

export const RISK_CATEGORIES: Record<RiskCategory, { label: string; range: string; color: string; text: string }> = {
  low: { label: 'Low', range: '0–30', color: '#1f9d55', text: '#ffffff' },
  moderate: { label: 'Moderate', range: '31–60', color: '#f2c200', text: '#3d2e00' },
  high: { label: 'High', range: '61–80', color: '#f28c1e', text: '#3b1d00' },
  very_high: { label: 'Very High', range: '81–100', color: '#d93a2b', text: '#ffffff' },
};

export const RISK_ORDER: RiskCategory[] = ['low', 'moderate', 'high', 'very_high'];

export interface PollutantMeta {
  key: 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3';
  label: string;
  name: string;
  unit: string;
  color: string;
  averaging: string;
}

/** Display metadata for pollutants (chart colours are distinguishable in both themes). */
export const POLLUTANTS: PollutantMeta[] = [
  { key: 'pm25', label: 'PM2.5', name: 'Fine particulate matter', unit: 'µg/m³', color: '#6366f1', averaging: '24-h' },
  { key: 'pm10', label: 'PM10', name: 'Coarse particulate matter', unit: 'µg/m³', color: '#0ea5e9', averaging: '24-h' },
  { key: 'no2', label: 'NO₂', name: 'Nitrogen dioxide', unit: 'µg/m³', color: '#f59e0b', averaging: '24-h' },
  { key: 'so2', label: 'SO₂', name: 'Sulphur dioxide', unit: 'µg/m³', color: '#a855f7', averaging: '24-h' },
  { key: 'co', label: 'CO', name: 'Carbon monoxide', unit: 'mg/m³', color: '#64748b', averaging: '8-h' },
  { key: 'o3', label: 'O₃', name: 'Ozone', unit: 'µg/m³', color: '#14b8a6', averaging: '8-h' },
];

export const POLLUTANT_LABEL: Record<string, string> = Object.fromEntries(POLLUTANTS.map((p) => [p.key, p.label]));
