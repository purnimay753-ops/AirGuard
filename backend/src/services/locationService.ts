import {
  countTrackedLocations,
  listTrackedLocations,
  LocationDto,
  toLocationDto,
  upsertLocation,
} from '../models/locationModel';
import { AppError } from '../utils/AppError';
import { fetchJson } from '../utils/http';
import { logger } from '../utils/logger';
import { refreshLocation, toLocationRef } from './airQualityService';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const MAX_TRACKED_LOCATIONS = 25; // keeps scheduled API usage bounded
const CACHE_TTL_MS = 60 * 60 * 1000;

export interface GeocodingResult {
  name: string;
  state: string | null;
  country: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

interface OpenMeteoGeocodingResponse {
  results?: {
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    country_code?: string;
    admin1?: string;
    timezone?: string;
  }[];
}

const searchCache = new Map<string, { expires: number; results: GeocodingResult[] }>();

export async function listLocations(): Promise<LocationDto[]> {
  return (await listTrackedLocations()).map(toLocationDto);
}

export async function searchLocations(queryText: string): Promise<GeocodingResult[]> {
  const key = queryText.trim().toLowerCase();
  const cached = searchCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.results;

  const params = new URLSearchParams({ name: queryText.trim(), count: '10', language: 'en', format: 'json' });
  const data = await fetchJson<OpenMeteoGeocodingResponse>(`${GEOCODING_URL}?${params}`, {
    serviceName: 'Location search service',
    retries: 1,
  });

  const results = (data.results ?? [])
    .filter((r) => r.timezone)
    .map((r) => ({
      name: r.name,
      state: r.admin1 ?? null,
      country: r.country ?? 'Unknown',
      countryCode: r.country_code ?? null,
      latitude: r.latitude,
      longitude: r.longitude,
      timezone: r.timezone!,
    }))
    // Indian results first, since the project targets Indian cities.
    .sort((a, b) => Number(b.countryCode === 'IN') - Number(a.countryCode === 'IN'));

  searchCache.set(key, { expires: Date.now() + CACHE_TTL_MS, results });
  return results;
}

export async function addLocation(input: Omit<LocationDto, 'id'>): Promise<LocationDto> {
  if ((await countTrackedLocations()) >= MAX_TRACKED_LOCATIONS) {
    throw AppError.conflict(`At most ${MAX_TRACKED_LOCATIONS} locations can be tracked`, 'LOCATION_LIMIT');
  }
  const row = await upsertLocation(input);

  // Start collecting data in the background; the first request will also wait for it if needed.
  const ref = toLocationRef(row);
  for (const source of ['demo', 'live'] as const) {
    refreshLocation(ref, source).catch((err) =>
      logger.warn(`Initial ${source} fetch for ${row.name} failed: ${err instanceof Error ? err.message : err}`));
  }
  return toLocationDto(row);
}
