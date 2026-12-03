import { fetchJson } from '../../utils/http';
import { logger } from '../../utils/logger';
import { DAY_MS } from '../../utils/time';
import { AirQualityProvider, LocationRef, RawReading } from './types';

/**
 * LIVE provider: Open-Meteo (https://open-meteo.com), free, no API key.
 *
 * Honesty notes shown in the UI/report:
 *  - Air-quality values come from the CAMS atmospheric model (~11–40 km grid),
 *    NOT from a ground monitoring station.
 *  - Data is hourly. We fetch periodically, but a new value appears at most once an hour.
 */
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const MAX_PAST_DAYS = 92;

interface HourlyResponse {
  hourly: { time: string[] } & Record<string, (number | null)[] | string[]>;
}

const round = (value: number | null | undefined, digits: number) =>
  value == null || !Number.isFinite(value) ? null : Number(value.toFixed(digits));

function buildUrl(base: string, location: LocationRef, hourly: string[], pastDays: number, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    hourly: hourly.join(','),
    past_days: String(pastDays),
    forecast_days: '1',
    timezone: 'UTC',
    ...extra,
  });
  return `${base}?${params.toString()}`;
}

function series(response: HourlyResponse, key: string): (number | null)[] {
  return (response.hourly[key] as (number | null)[] | undefined) ?? [];
}

export const openMeteoProvider: AirQualityProvider = {
  source: 'live',
  name: 'open-meteo',
  resolutionMinutes: 60,

  async getReadings(location, from, to) {
    const pastDays = Math.min(MAX_PAST_DAYS, Math.ceil((Date.now() - from.getTime()) / DAY_MS) + 1);

    const airUrl = buildUrl(AIR_QUALITY_URL, location,
      ['pm10', 'pm2_5', 'carbon_monoxide', 'nitrogen_dioxide', 'sulphur_dioxide', 'ozone'], pastDays);
    const weatherUrl = buildUrl(WEATHER_URL, location,
      ['temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'surface_pressure'], pastDays, { wind_speed_unit: 'ms' });

    // Air quality is required; weather is optional (readings are still useful without it).
    const [air, weather] = await Promise.allSettled([
      fetchJson<HourlyResponse>(airUrl, { serviceName: 'Open-Meteo air-quality API' }),
      fetchJson<HourlyResponse>(weatherUrl, { serviceName: 'Open-Meteo weather API' }),
    ]);
    if (air.status === 'rejected') throw air.reason;

    const weatherByTime = new Map<string, number>();
    if (weather.status === 'fulfilled') {
      weather.value.hourly.time.forEach((t, i) => weatherByTime.set(t, i));
    } else {
      logger.warn(`Weather data unavailable for ${location.name}; storing air-quality only`, weather.reason);
    }
    const w = weather.status === 'fulfilled' ? weather.value : null;

    const readings: RawReading[] = [];
    air.value.hourly.time.forEach((time, i) => {
      const observedAt = new Date(`${time}:00Z`);
      if (observedAt < from || observedAt > to) return;

      const pm25 = round(series(air.value, 'pm2_5')[i], 1);
      const pm10 = round(series(air.value, 'pm10')[i], 1);
      if (pm25 === null && pm10 === null) return; // model output not yet available for this hour

      const coUg = series(air.value, 'carbon_monoxide')[i];
      const wi = weatherByTime.get(time);
      readings.push({
        observedAt,
        pm25,
        pm10,
        co: coUg == null ? null : round(coUg / 1000, 3), // µg/m³ → mg/m³ (CPCB unit for CO)
        no2: round(series(air.value, 'nitrogen_dioxide')[i], 1),
        so2: round(series(air.value, 'sulphur_dioxide')[i], 1),
        o3: round(series(air.value, 'ozone')[i], 1),
        temperatureC: w && wi !== undefined ? round(series(w, 'temperature_2m')[wi], 1) : null,
        humidityPct: w && wi !== undefined ? round(series(w, 'relative_humidity_2m')[wi], 0) : null,
        windSpeedMs: w && wi !== undefined ? round(series(w, 'wind_speed_10m')[wi], 1) : null,
        pressureHpa: w && wi !== undefined ? round(series(w, 'surface_pressure')[wi], 1) : null,
      });
    });
    return readings;
  },
};
