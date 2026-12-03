/** "3 minutes ago", "just now", "2 hours ago", "in 5 minutes". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const diffSeconds = Math.round((now - new Date(iso).getTime()) / 1000);
  const future = diffSeconds < 0;
  const s = Math.abs(diffSeconds);
  if (s < 45) return future ? 'in a few seconds' : 'just now';
  const units: [number, string][] = [[60, 'minute'], [3600, 'hour'], [86400, 'day']];
  let value = Math.round(s / 60);
  let unit = 'minute';
  for (const [size, name] of units) {
    if (s >= size) {
      value = Math.round(s / size);
      unit = name;
    }
  }
  const text = `${value} ${unit}${value === 1 ? '' : 's'}`;
  return future ? `in ${text}` : `${text} ago`;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatTime(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone });
}

export function formatDateTime(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone,
  });
}

export function formatDate(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
}

/** Axis tick for time-series charts: hour for 24 h, day for longer ranges. */
export function chartTick(iso: string, range: '24h' | '7d' | '30d', timeZone?: string): string {
  const d = new Date(iso);
  if (range === '24h') return d.toLocaleTimeString('en-IN', { hour: 'numeric', timeZone });
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone });
}

/** Readable names for model inputs and alert types (fallback: Title Case). */
const LABELS: Record<string, string> = {
  aqi: 'AQI', pm25: 'PM2.5', pm10: 'PM10', no2: 'NO₂', so2: 'SO₂', co: 'CO', o3: 'O₃',
  temperature_c: 'Temperature', humidity_pct: 'Humidity', wind_speed_ms: 'Wind speed',
  outdoor_hours_per_day: 'Outdoor hours', has_asthma: 'Asthma history', has_copd: 'COPD history',
  has_allergies: 'Allergies', prior_respiratory_issues: 'Previous respiratory problems',
  occupation_exposure: 'Occupational exposure', smoking_status: 'Smoking status', activity_level: 'Activity level',
  cough_frequency: 'Cough frequency', shortness_of_breath: 'Shortness of breath',
  aqi_threshold_100: 'AQI above 100', aqi_threshold_200: 'AQI above 200', aqi_custom_threshold: 'Personal AQI limit',
  pm25_spike: 'PM2.5 spike', rapid_deterioration: 'Rapid deterioration', high_risk_estimate: 'High risk estimate',
};

export function label(key: string): string {
  return LABELS[key] ?? titleCase(key);
}

export function titleCase(text: string): string {
  return text.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
