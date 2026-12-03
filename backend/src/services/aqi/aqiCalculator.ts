/**
 * Indian National Air Quality Index (NAQI) — CPCB method.
 *
 * 1. Average each pollutant over its standard period:
 *      PM2.5, PM10, NO2, SO2 → 24-hour mean
 *      CO, O3                → 8-hour mean
 * 2. Convert each average to a sub-index by linear interpolation between
 *    concentration breakpoints and AQI band limits.
 * 3. AQI = the highest sub-index ("dominant pollutant"), and is only reported
 *    when at least 3 pollutants are available, including PM2.5 or PM10.
 *
 * Implementation notes (documented in docs/ml.md and the report):
 *  - Breakpoints are used in continuous form (e.g. 30 → 60 instead of 31 → 60)
 *    so that fractional concentrations such as 30.5 never fall into a gap.
 *    This changes results by at most ~1 AQI point.
 *  - CPCB's top band (401–500) is open-ended ("250+" for PM2.5). We assume an
 *    upper concentration for interpolation and clamp AQI at 500.
 *  - Units: µg/m³ for all pollutants except CO in mg/m³.
 */

export type Pollutant = 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3';
export type AqiCategory = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very_poor' | 'severe';

export const POLLUTANTS: Pollutant[] = ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'];

const AQI_BAND_LIMITS = [0, 50, 100, 200, 300, 400, 500];

// Concentration breakpoints for the 6 bands. The last value is our assumed cap.
export const CONCENTRATION_BREAKPOINTS: Record<Pollutant, number[]> = {
  pm25: [0, 30, 60, 90, 120, 250, 380],
  pm10: [0, 50, 100, 250, 350, 430, 600],
  no2: [0, 40, 80, 180, 280, 400, 800],
  so2: [0, 40, 80, 380, 800, 1600, 2400],
  co: [0, 1, 2, 10, 17, 34, 50],
  o3: [0, 50, 100, 168, 208, 748, 1000],
};

export const AVERAGING_HOURS: Record<Pollutant, 8 | 24> = {
  pm25: 24, pm10: 24, no2: 24, so2: 24, co: 8, o3: 8,
};

/** CPCB's published category names and associated health statements. */
export const AQI_CATEGORY_INFO: Record<AqiCategory, { label: string; range: string; healthStatement: string }> = {
  good: { label: 'Good', range: '0–50', healthStatement: 'Minimal impact.' },
  satisfactory: { label: 'Satisfactory', range: '51–100', healthStatement: 'Minor breathing discomfort to sensitive people.' },
  moderate: {
    label: 'Moderate',
    range: '101–200',
    healthStatement: 'Breathing discomfort to people with lung disease such as asthma, and to people with heart disease, children and older adults.',
  },
  poor: { label: 'Poor', range: '201–300', healthStatement: 'Breathing discomfort to most people on prolonged exposure.' },
  very_poor: { label: 'Very Poor', range: '301–400', healthStatement: 'Respiratory illness on prolonged exposure.' },
  severe: { label: 'Severe', range: '401–500', healthStatement: 'Affects healthy people and seriously impacts those with existing diseases.' },
};

export type PollutantValues = Partial<Record<Pollutant, number | null>>;

export interface AqiResult {
  aqi: number;
  category: AqiCategory;
  dominantPollutant: Pollutant;
  subIndices: PollutantValues;
}

export function subIndex(pollutant: Pollutant, concentration: number | null | undefined): number | null {
  if (concentration == null || !Number.isFinite(concentration) || concentration < 0) return null;
  const bp = CONCENTRATION_BREAKPOINTS[pollutant];
  if (concentration >= bp[bp.length - 1]) return 500;
  for (let i = 0; i < bp.length - 1; i++) {
    if (concentration <= bp[i + 1]) {
      const [cLow, cHigh] = [bp[i], bp[i + 1]];
      const [iLow, iHigh] = [AQI_BAND_LIMITS[i], AQI_BAND_LIMITS[i + 1]];
      return Math.round(iLow + ((concentration - cLow) * (iHigh - iLow)) / (cHigh - cLow));
    }
  }
  return 500;
}

export function categoryForAqi(aqi: number): AqiCategory {
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'satisfactory';
  if (aqi <= 200) return 'moderate';
  if (aqi <= 300) return 'poor';
  if (aqi <= 400) return 'very_poor';
  return 'severe';
}

/** AQI from already-averaged concentrations. Returns null if CPCB's data rule is not met. */
export function computeAqi(averages: PollutantValues): AqiResult | null {
  const subIndices: PollutantValues = {};
  let best: { pollutant: Pollutant; value: number } | null = null;
  let available = 0;

  for (const pollutant of POLLUTANTS) {
    const value = subIndex(pollutant, averages[pollutant]);
    subIndices[pollutant] = value;
    if (value === null) continue;
    available++;
    if (!best || value > best.value) best = { pollutant, value };
  }

  const hasParticulate = subIndices.pm25 != null || subIndices.pm10 != null;
  if (!best || available < 3 || !hasParticulate) return null;

  return { aqi: best.value, category: categoryForAqi(best.value), dominantPollutant: best.pollutant, subIndices };
}

export interface ConcentrationPoint extends PollutantValues {
  observedAt: Date;
}

// Minimum distinct hours of data inside a window (CPCB requires 16 of 24 hours).
const MIN_COVERAGE_HOURS: Record<8 | 24, number> = { 24: 16, 8: 6 };
const HOUR_MS = 3_600_000;

/**
 * Computes AQI for every point of a time series using trailing windows
 * (t − 24 h, t] and (t − 8 h, t]. Works for any sampling resolution
 * (hourly live data, 10-minute demo data). Points must be sorted ascending.
 * Returns null where the window does not yet have enough coverage.
 */
export function computeAqiSeries(points: ConcentrationPoint[]): (AqiResult | null)[] {
  const times = points.map((p) => p.observedAt.getTime());
  const windowStart: Record<8 | 24, number> = { 8: 0, 24: 0 };

  return points.map((_, i) => {
    const now = times[i];
    const averages: PollutantValues = {};

    for (const hours of [24, 8] as const) {
      while (times[windowStart[hours]] <= now - hours * HOUR_MS) windowStart[hours]++;
    }

    for (const pollutant of POLLUTANTS) {
      const hours = AVERAGING_HOURS[pollutant];
      let sum = 0;
      let count = 0;
      const hoursCovered = new Set<number>();
      for (let j = windowStart[hours]; j <= i; j++) {
        const value = points[j][pollutant];
        if (value == null || !Number.isFinite(value)) continue;
        sum += value;
        count++;
        hoursCovered.add(Math.floor(times[j] / HOUR_MS));
      }
      averages[pollutant] = hoursCovered.size >= MIN_COVERAGE_HOURS[hours] ? sum / count : null;
    }
    return computeAqi(averages);
  });
}
