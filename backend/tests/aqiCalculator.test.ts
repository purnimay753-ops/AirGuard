import { describe, expect, it } from 'vitest';
import { categoryForAqi, computeAqi, computeAqiSeries, subIndex } from '../src/services/aqi/aqiCalculator';

describe('CPCB sub-index', () => {
  it('maps breakpoint edges to band limits', () => {
    expect(subIndex('pm25', 0)).toBe(0);
    expect(subIndex('pm25', 30)).toBe(50);
    expect(subIndex('pm25', 60)).toBe(100);
    expect(subIndex('pm25', 90)).toBe(200);
    expect(subIndex('pm10', 100)).toBe(100);
    expect(subIndex('pm10', 250)).toBe(200);
    expect(subIndex('co', 2)).toBe(100);
  });

  it('interpolates linearly inside a band', () => {
    // PM2.5 75 µg/m³ is halfway between 60 (AQI 100) and 90 (AQI 200)
    expect(subIndex('pm25', 75)).toBe(150);
    // PM10 175 is halfway between 100 (100) and 250 (200)
    expect(subIndex('pm10', 175)).toBe(150);
  });

  it('has no gaps for fractional values at band edges', () => {
    expect(subIndex('pm25', 30.5)).toBe(51);
  });

  it('clamps at 500 and rejects invalid input', () => {
    expect(subIndex('pm25', 1000)).toBe(500);
    expect(subIndex('pm25', -1)).toBeNull();
    expect(subIndex('pm25', null)).toBeNull();
    expect(subIndex('pm25', Number.NaN)).toBeNull();
  });
});

describe('AQI categories', () => {
  it('follows CPCB band limits', () => {
    expect(categoryForAqi(50)).toBe('good');
    expect(categoryForAqi(51)).toBe('satisfactory');
    expect(categoryForAqi(101)).toBe('moderate');
    expect(categoryForAqi(201)).toBe('poor');
    expect(categoryForAqi(301)).toBe('very_poor');
    expect(categoryForAqi(401)).toBe('severe');
  });
});

describe('computeAqi', () => {
  it('takes the maximum sub-index and reports the dominant pollutant', () => {
    const result = computeAqi({ pm25: 75, pm10: 120, no2: 30, so2: 10, co: 0.8, o3: 40 });
    expect(result?.aqi).toBe(150);
    expect(result?.dominantPollutant).toBe('pm25');
    expect(result?.category).toBe('moderate');
  });

  it('requires at least 3 pollutants including PM2.5 or PM10', () => {
    expect(computeAqi({ pm25: 50, no2: 20 })).toBeNull();
    expect(computeAqi({ no2: 20, so2: 10, o3: 30 })).toBeNull();
    expect(computeAqi({ pm10: 80, no2: 20, so2: 10 })).not.toBeNull();
  });
});

describe('computeAqiSeries', () => {
  const hourly = (hours: number, pm25: number) =>
    Array.from({ length: hours }, (_, h) => ({
      observedAt: new Date(Date.UTC(2026, 0, 1, h)),
      pm25, pm10: pm25 * 1.5, no2: 20, so2: 10, co: 0.8, o3: 30,
    }));

  it('returns null until 16 hours of data are available, then a value', () => {
    const series = computeAqiSeries(hourly(30, 45));
    expect(series[14]).toBeNull();
    expect(series[15]?.aqi).toBe(75); // 16th hour: PM2.5 45 → AQI 75
  });

  it('uses a 24-hour average, so one hourly spike only moves AQI a little', () => {
    const points = hourly(48, 30);
    points[47] = { ...points[47], pm25: 270, pm10: 300 };
    const last = computeAqiSeries(points)[47]!;
    // 24-h mean PM2.5 = (23×30 + 270)/24 = 40 → AQI ≈ 67, not 400+
    expect(last.aqi).toBe(67);
  });
});
