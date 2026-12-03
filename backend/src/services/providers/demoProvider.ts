import { MINUTE_MS, timezoneOffsetMinutes } from '../../utils/time';
import { getCityProfile } from './cityProfiles';
import { AirQualityProvider, LocationRef, RawReading } from './types';

/**
 * DEMO provider: generates realistic, smoothly changing environmental readings
 * without any network access.
 *
 * Key properties:
 *  - Deterministic: the value for (location, timestamp) is always the same, so
 *    refreshing the page or regenerating history gives identical numbers.
 *  - Smooth: built from "value noise" (random values at fixed time knots,
 *    smoothly interpolated), so values drift gradually instead of jumping.
 *  - Physically consistent patterns:
 *      PM peaks in the morning rush hour and late evening (low mixing height),
 *      dips in the afternoon; higher wind lowers PM and NO2; O3 peaks in the
 *      sunny afternoon; humidity moves opposite to temperature; PM is highest
 *      in winter and lowest in the monsoon.
 */

const RESOLUTION_MINUTES = 10;
const STEP_MS = RESOLUTION_MINUTES * MINUTE_MS;
const YEAR_DAYS = 365.25;

/** FNV-1a string hash → 32-bit seed. */
function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic pseudo-random value in [-1, 1] for an integer knot. */
function knotValue(seed: number, knot: number): number {
  let x = (seed ^ Math.imul(knot, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return ((x >>> 0) / 4294967295) * 2 - 1;
}

/** Smooth noise: cosine interpolation between knots spaced `periodHours` apart. */
function smoothNoise(seed: number, hours: number, periodHours: number): number {
  const u = hours / periodHours;
  const k = Math.floor(u);
  const blend = (1 - Math.cos(Math.PI * (u - k))) / 2;
  return knotValue(seed, k) * (1 - blend) + knotValue(seed, k + 1) * blend;
}

/** Multi-scale noise in roughly [-1, 1]: hours-scale + day-scale + week-scale weather variation. */
function fractalNoise(seed: number, hours: number): number {
  return (
    0.45 * smoothNoise(seed, hours, 5) +
    0.35 * smoothNoise(seed + 101, hours, 30) +
    0.3 * smoothNoise(seed + 202, hours, 110)
  ) / 1.1;
}

/** Gaussian bump on a circular axis (hours of day or days of year). */
function bump(x: number, centre: number, width: number, period: number): number {
  let d = Math.abs(x - centre) % period;
  if (d > period / 2) d = period - d;
  return Math.exp(-(d * d) / (2 * width * width));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r1 = (v: number) => Math.round(v * 10) / 10;

export function simulateReading(location: LocationRef, observedAt: Date, utcOffsetMinutes: number): RawReading {
  const p = getCityProfile(location.name, location.latitude);
  const key = `${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}`;
  const seed = (channel: string) => hashString(`${key}:${channel}`);

  const absHours = observedAt.getTime() / 3_600_000;
  const local = new Date(observedAt.getTime() + utcOffsetMinutes * MINUTE_MS);
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
  const dayOfYear = (Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) -
    Date.UTC(local.getUTCFullYear(), 0, 0)) / 86_400_000;

  // ---- Weather ----
  const seasonalTemp = p.tempMean + p.tempSeasonAmp * Math.cos((2 * Math.PI * (dayOfYear - 135)) / YEAR_DAYS); // peak mid-May
  const temperature = seasonalTemp + p.tempDiurnalAmp * Math.cos((2 * Math.PI * (hour - 15)) / 24) + 1.6 * fractalNoise(seed('temp'), absHours);

  const monsoonHumidity = 18 * bump(dayOfYear, 215, 35, YEAR_DAYS); // July–August
  const humidity = clamp(p.humidityMean + monsoonHumidity - 2.2 * (temperature - seasonalTemp) + 7 * fractalNoise(seed('hum'), absHours), 12, 98);

  const windNoise = fractalNoise(seed('wind'), absHours);
  const wind = Math.max(0.2, p.windMean * (1 + 0.5 * windNoise) * (0.75 + 0.5 * bump(hour, 15, 4, 24)));

  const pressure = p.pressureMean + 4 * Math.cos((2 * Math.PI * (dayOfYear - 15)) / YEAR_DAYS)
    + 1.2 * Math.cos((2 * Math.PI * (hour - 10)) / 12) + 1.5 * fractalNoise(seed('pres'), absHours);

  // ---- Pollutants ----
  const season = 1 + p.pm25SeasonAmp * Math.cos((2 * Math.PI * (dayOfYear - 5)) / YEAR_DAYS); // winter high, monsoon low
  const pmDiurnal = 0.75 + 0.35 * bump(hour, 8.5, 2, 24) + 0.5 * bump(hour, 22, 3, 24) - 0.15 * bump(hour, 15, 3, 24);
  const dispersion = clamp(Math.sqrt(p.windMean / Math.max(wind, 0.3)), 0.5, 1.8); // stagnant air → more pollution

  const pm25 = Math.max(3, p.pm25Base * season * pmDiurnal * dispersion * Math.exp(0.3 * fractalNoise(seed('pm25'), absHours)));
  const pm10 = Math.max(pm25 * 1.05, pm25 * p.pm10Ratio * (1 + 0.12 * fractalNoise(seed('pm10'), absHours)));

  const trafficDiurnal = 0.65 + 0.4 * bump(hour, 9, 2, 24) + 0.5 * bump(hour, 20, 2.5, 24);
  const no2 = Math.max(2, p.no2Base * (0.75 + 0.25 * season) * trafficDiurnal * dispersion * Math.exp(0.2 * fractalNoise(seed('no2'), absHours)));
  const so2 = Math.max(1, p.so2Base * (0.9 + 0.2 * season) * Math.exp(0.25 * fractalNoise(seed('so2'), absHours)));
  const co = Math.max(0.1, (0.35 + pm25 * 0.011) * Math.exp(0.15 * fractalNoise(seed('co'), absHours)));
  const o3 = Math.max(2, p.o3Base * (0.3 + 1.0 * bump(hour, 14.5, 3, 24)) * (1 + 0.02 * (temperature - 25))
    * Math.exp(0.2 * fractalNoise(seed('o3'), absHours)));

  return {
    observedAt,
    pm25: r1(pm25),
    pm10: r1(pm10),
    co: Math.round(co * 1000) / 1000,
    no2: r1(no2),
    so2: r1(so2),
    o3: r1(o3),
    temperatureC: r1(temperature),
    humidityPct: Math.round(humidity),
    windSpeedMs: r1(wind),
    pressureHpa: r1(pressure),
  };
}

export const demoProvider: AirQualityProvider = {
  source: 'demo',
  name: 'simulator',
  resolutionMinutes: RESOLUTION_MINUTES,

  async getReadings(location, from, to) {
    const offset = timezoneOffsetMinutes(location.timezone, to);
    const readings: RawReading[] = [];
    for (let t = Math.ceil(from.getTime() / STEP_MS) * STEP_MS; t <= to.getTime(); t += STEP_MS) {
      readings.push(simulateReading(location, new Date(t), offset));
    }
    return readings;
  },
};
