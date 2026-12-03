import { query } from '../config/db';

export interface LocationRow {
  id: number;
  name: string;
  state: string | null;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  is_tracked: boolean;
  created_at: Date;
}

export interface LocationDto {
  id: number;
  name: string;
  state: string | null;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export const toLocationDto = (row: LocationRow): LocationDto => ({
  id: row.id,
  name: row.name,
  state: row.state,
  country: row.country,
  latitude: row.latitude,
  longitude: row.longitude,
  timezone: row.timezone,
});

export async function listTrackedLocations(): Promise<LocationRow[]> {
  const { rows } = await query<LocationRow>('SELECT * FROM locations WHERE is_tracked ORDER BY name');
  return rows;
}

export async function findLocationById(id: number): Promise<LocationRow | null> {
  const { rows } = await query<LocationRow>('SELECT * FROM locations WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function countTrackedLocations(): Promise<number> {
  const { rows } = await query<{ n: number }>('SELECT COUNT(*)::int AS n FROM locations WHERE is_tracked');
  return rows[0].n;
}

/** Adds a location, or re-enables tracking if the same coordinates already exist. */
export async function upsertLocation(input: Omit<LocationDto, 'id'>): Promise<LocationRow> {
  const { rows } = await query<LocationRow>(
    `INSERT INTO locations (name, state, country, latitude, longitude, timezone)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (latitude, longitude) DO UPDATE SET is_tracked = TRUE
     RETURNING *`,
    [input.name, input.state, input.country, input.latitude, input.longitude, input.timezone],
  );
  return rows[0];
}
