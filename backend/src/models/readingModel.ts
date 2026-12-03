import { query } from '../config/db';
import { AqiCategory, AQI_CATEGORY_INFO } from '../services/aqi/aqiCalculator';
import { DataSource, RawReading } from '../services/providers/types';

export interface ReadingRow {
  id: number;
  location_id: number;
  source: DataSource;
  provider: string;
  observed_at: Date;
  fetched_at: Date;
  pm25: number | null;
  pm10: number | null;
  co: number | null;
  no2: number | null;
  so2: number | null;
  o3: number | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  wind_speed_ms: number | null;
  pressure_hpa: number | null;
  aqi: number | null;
  aqi_category: AqiCategory | null;
  dominant_pollutant: string | null;
}

export interface ReadingDto {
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
  pollutants: { pm25: number | null; pm10: number | null; co: number | null; no2: number | null; so2: number | null; o3: number | null };
  weather: { temperatureC: number | null; humidityPct: number | null; windSpeedMs: number | null; pressureHpa: number | null };
}

export function toReadingDto(row: ReadingRow): ReadingDto {
  return {
    id: row.id,
    locationId: row.location_id,
    source: row.source,
    provider: row.provider,
    observedAt: row.observed_at.toISOString(),
    fetchedAt: row.fetched_at.toISOString(),
    aqi: row.aqi,
    aqiCategory: row.aqi_category,
    aqiCategoryLabel: row.aqi_category ? AQI_CATEGORY_INFO[row.aqi_category].label : null,
    dominantPollutant: row.dominant_pollutant,
    pollutants: { pm25: row.pm25, pm10: row.pm10, co: row.co, no2: row.no2, so2: row.so2, o3: row.o3 },
    weather: {
      temperatureC: row.temperature_c,
      humidityPct: row.humidity_pct,
      windSpeedMs: row.wind_speed_ms,
      pressureHpa: row.pressure_hpa,
    },
  };
}

export interface ReadingToStore extends RawReading {
  aqi: number | null;
  aqiCategory: AqiCategory | null;
  dominantPollutant: string | null;
}

const CHUNK_SIZE = 1000;

/**
 * Bulk insert-or-update. Re-fetching the same hour (providers may revise recent
 * values) updates the row instead of creating a duplicate.
 */
export async function upsertReadings(locationId: number, source: DataSource, provider: string, readings: ReadingToStore[]) {
  for (let i = 0; i < readings.length; i += CHUNK_SIZE) {
    const chunk = readings.slice(i, i + CHUNK_SIZE).map((r) => ({
      observed_at: r.observedAt.toISOString(),
      pm25: r.pm25, pm10: r.pm10, co: r.co, no2: r.no2, so2: r.so2, o3: r.o3,
      temperature_c: r.temperatureC, humidity_pct: r.humidityPct, wind_speed_ms: r.windSpeedMs, pressure_hpa: r.pressureHpa,
      aqi: r.aqi, aqi_category: r.aqiCategory, dominant_pollutant: r.dominantPollutant,
    }));
    await query(
      `INSERT INTO aq_readings (location_id, source, provider, observed_at, fetched_at,
         pm25, pm10, co, no2, so2, o3, temperature_c, humidity_pct, wind_speed_ms, pressure_hpa,
         aqi, aqi_category, dominant_pollutant)
       SELECT $1, $2::data_mode, $3, x.observed_at, now(),
         x.pm25, x.pm10, x.co, x.no2, x.so2, x.o3, x.temperature_c, x.humidity_pct, x.wind_speed_ms, x.pressure_hpa,
         x.aqi, x.aqi_category::aqi_category, x.dominant_pollutant
       FROM jsonb_to_recordset($4::jsonb) AS x(
         observed_at timestamptz, pm25 numeric, pm10 numeric, co numeric, no2 numeric, so2 numeric, o3 numeric,
         temperature_c numeric, humidity_pct numeric, wind_speed_ms numeric, pressure_hpa numeric,
         aqi smallint, aqi_category text, dominant_pollutant text)
       ON CONFLICT (location_id, source, observed_at) DO UPDATE SET
         fetched_at = now(), provider = EXCLUDED.provider,
         pm25 = EXCLUDED.pm25, pm10 = EXCLUDED.pm10, co = EXCLUDED.co, no2 = EXCLUDED.no2,
         so2 = EXCLUDED.so2, o3 = EXCLUDED.o3, temperature_c = EXCLUDED.temperature_c,
         humidity_pct = EXCLUDED.humidity_pct, wind_speed_ms = EXCLUDED.wind_speed_ms,
         pressure_hpa = EXCLUDED.pressure_hpa, aqi = EXCLUDED.aqi,
         aqi_category = EXCLUDED.aqi_category, dominant_pollutant = EXCLUDED.dominant_pollutant`,
      [locationId, source, provider, JSON.stringify(chunk)],
    );
  }
}

/** Latest reading that has an AQI value. */
export async function getLatestReading(locationId: number, source: DataSource): Promise<ReadingRow | null> {
  const { rows } = await query<ReadingRow>(
    `SELECT * FROM aq_readings
     WHERE location_id = $1 AND source = $2 AND aqi IS NOT NULL
     ORDER BY observed_at DESC LIMIT 1`,
    [locationId, source],
  );
  return rows[0] ?? null;
}

export async function getFreshness(locationId: number, source: DataSource) {
  const { rows } = await query<{ latest_observed: Date | null; latest_fetched: Date | null }>(
    `SELECT MAX(observed_at) AS latest_observed, MAX(fetched_at) AS latest_fetched
     FROM aq_readings WHERE location_id = $1 AND source = $2`,
    [locationId, source],
  );
  return { latestObservedAt: rows[0].latest_observed, latestFetchedAt: rows[0].latest_fetched };
}

/** Most recent reading at or before `at` (used to detect rapid deterioration). */
export async function getReadingAtOrBefore(locationId: number, source: DataSource, at: Date): Promise<ReadingRow | null> {
  const { rows } = await query<ReadingRow>(
    `SELECT * FROM aq_readings
     WHERE location_id = $1 AND source = $2 AND observed_at <= $3 AND aqi IS NOT NULL
     ORDER BY observed_at DESC LIMIT 1`,
    [locationId, source, at],
  );
  return rows[0] ?? null;
}

export async function getMeanPm25(locationId: number, source: DataSource, from: Date, to: Date): Promise<number | null> {
  const { rows } = await query<{ mean: number | null }>(
    `SELECT AVG(pm25)::float AS mean FROM aq_readings
     WHERE location_id = $1 AND source = $2 AND observed_at > $3 AND observed_at <= $4`,
    [locationId, source, from, to],
  );
  return rows[0].mean;
}

/**
 * Exposure averages matching the model's training data: 24-h means for
 * PM2.5/PM10/NO2/SO2 and 8-h means for CO/O3, ending at `at`.
 */
export async function getExposureAverages(locationId: number, source: DataSource, at: Date) {
  const { rows } = await query<{
    pm25: number | null; pm10: number | null; no2: number | null; so2: number | null; co: number | null; o3: number | null;
  }>(
    `SELECT AVG(pm25)::float AS pm25, AVG(pm10)::float AS pm10, AVG(no2)::float AS no2, AVG(so2)::float AS so2,
            AVG(co)  FILTER (WHERE observed_at > $3::timestamptz - interval '8 hours')::float AS co,
            AVG(o3)  FILTER (WHERE observed_at > $3::timestamptz - interval '8 hours')::float AS o3
     FROM aq_readings
     WHERE location_id = $1 AND source = $2
       AND observed_at > $3::timestamptz - interval '24 hours' AND observed_at <= $3::timestamptz`,
    [locationId, source, at],
  );
  return rows[0];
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

/** Time series averaged into buckets of `bucketSeconds` (keeps charts to a sensible number of points). */
export async function getHistory(locationId: number, source: DataSource, from: Date, bucketSeconds: number): Promise<HistoryPoint[]> {
  const { rows } = await query<{
    t: Date; aqi: number | null; pm25: number | null; pm10: number | null; no2: number | null; so2: number | null;
    co: number | null; o3: number | null; temperature_c: number | null; humidity_pct: number | null; wind_speed_ms: number | null;
  }>(
    `SELECT to_timestamp(floor(extract(epoch FROM observed_at) / $4) * $4) AS t,
            ROUND(AVG(aqi))::int            AS aqi,
            ROUND(AVG(pm25), 1)::float      AS pm25,
            ROUND(AVG(pm10), 1)::float      AS pm10,
            ROUND(AVG(no2), 1)::float       AS no2,
            ROUND(AVG(so2), 1)::float       AS so2,
            ROUND(AVG(co), 3)::float        AS co,
            ROUND(AVG(o3), 1)::float        AS o3,
            ROUND(AVG(temperature_c), 1)::float AS temperature_c,
            ROUND(AVG(humidity_pct))::float AS humidity_pct,
            ROUND(AVG(wind_speed_ms), 1)::float AS wind_speed_ms
     FROM aq_readings
     WHERE location_id = $1 AND source = $2 AND observed_at > $3 AND observed_at <= now()
     GROUP BY 1 ORDER BY 1`,
    [locationId, source, from, bucketSeconds],
  );
  return rows.map((r) => ({
    time: r.t.toISOString(),
    aqi: r.aqi, pm25: r.pm25, pm10: r.pm10, no2: r.no2, so2: r.so2, co: r.co, o3: r.o3,
    temperatureC: r.temperature_c, humidityPct: r.humidity_pct, windSpeedMs: r.wind_speed_ms,
  }));
}

export async function getSummary(locationId: number, source: DataSource, from: Date) {
  const { rows } = await query<{ min_aqi: number | null; max_aqi: number | null; avg_aqi: number | null; readings: number }>(
    `SELECT MIN(aqi) AS min_aqi, MAX(aqi) AS max_aqi, ROUND(AVG(aqi))::int AS avg_aqi, COUNT(*)::int AS readings
     FROM aq_readings WHERE location_id = $1 AND source = $2 AND observed_at > $3 AND aqi IS NOT NULL`,
    [locationId, source, from],
  );
  const r = rows[0];
  return { minAqi: r.min_aqi, maxAqi: r.max_aqi, avgAqi: r.avg_aqi, readings: r.readings };
}

/** Daily-average AQI per local day (from the daily_aq_summary view). */
export async function getDailyAverages(locationId: number, source: DataSource, days: number) {
  const { rows } = await query<{ day: string; avg_aqi: number | null; max_aqi: number | null; avg_pm25: number | null; reading_count: number }>(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, avg_aqi, max_aqi, avg_pm25::float AS avg_pm25, reading_count::int
     FROM daily_aq_summary
     WHERE location_id = $1 AND source = $2 AND day > (now() AT TIME ZONE
           (SELECT timezone FROM locations WHERE id = $1))::date - $3::int
     ORDER BY day`,
    [locationId, source, days],
  );
  return rows;
}

/** Average AQI and PM2.5 for each local hour of the day. */
export async function getHourlyPattern(locationId: number, source: DataSource, from: Date, timezone: string) {
  const { rows } = await query<{ hour: number; avg_aqi: number | null; avg_pm25: number | null; samples: number }>(
    `SELECT extract(hour FROM observed_at AT TIME ZONE $4)::int AS hour,
            ROUND(AVG(aqi))::int AS avg_aqi, ROUND(AVG(pm25), 1)::float AS avg_pm25, COUNT(*)::int AS samples
     FROM aq_readings
     WHERE location_id = $1 AND source = $2 AND observed_at > $3 AND aqi IS NOT NULL
     GROUP BY 1 ORDER BY 1`,
    [locationId, source, from, timezone],
  );
  return rows.map((r) => ({ hour: r.hour, avgAqi: r.avg_aqi, avgPm25: r.avg_pm25, samples: r.samples }));
}
