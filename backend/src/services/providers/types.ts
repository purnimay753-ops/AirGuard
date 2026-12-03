export type DataSource = 'live' | 'demo';

export interface LocationRef {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

/**
 * One raw observation from a provider, before AQI calculation.
 * Units: µg/m³ for pollutants except CO (mg/m³); °C; %; m/s; hPa.
 */
export interface RawReading {
  observedAt: Date;
  pm25: number | null;
  pm10: number | null;
  co: number | null;
  no2: number | null;
  so2: number | null;
  o3: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  windSpeedMs: number | null;
  pressureHpa: number | null;
}

/**
 * Every data source implements this interface, so the rest of the
 * application does not care whether data is live or simulated.
 */
export interface AirQualityProvider {
  readonly source: DataSource;
  readonly name: string;
  /** Approximate spacing between readings. */
  readonly resolutionMinutes: number;
  /** Returns readings with from <= observedAt <= to, sorted ascending. */
  getReadings(location: LocationRef, from: Date, to: Date): Promise<RawReading[]>;
}
