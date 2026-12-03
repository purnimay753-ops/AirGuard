import { query } from '../config/db';
import { DataSource } from '../services/providers/types';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface SettingsRow {
  user_id: string;
  data_mode: DataSource;
  default_location_id: number | null;
  theme: ThemePreference;
  aqi_alert_threshold: number;
  alerts_enabled: boolean;
  updated_at: Date;
}

export interface SettingsDto {
  dataMode: DataSource;
  defaultLocationId: number | null;
  theme: ThemePreference;
  aqiAlertThreshold: number;
  alertsEnabled: boolean;
  updatedAt: string;
}

export const toSettingsDto = (row: SettingsRow): SettingsDto => ({
  dataMode: row.data_mode,
  defaultLocationId: row.default_location_id,
  theme: row.theme,
  aqiAlertThreshold: row.aqi_alert_threshold,
  alertsEnabled: row.alerts_enabled,
  updatedAt: row.updated_at.toISOString(),
});

/** Returns the user's settings, creating defaults if the row is missing. */
export async function getSettings(userId: string): Promise<SettingsRow> {
  const { rows } = await query<SettingsRow>(
    `INSERT INTO user_settings (user_id) VALUES ($1)
     ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING *`,
    [userId],
  );
  return rows[0];
}

export interface SettingsUpdate {
  dataMode?: DataSource;
  defaultLocationId?: number | null;
  theme?: ThemePreference;
  aqiAlertThreshold?: number;
  alertsEnabled?: boolean;
}

const COLUMN_FOR: Record<keyof SettingsUpdate, string> = {
  dataMode: 'data_mode',
  defaultLocationId: 'default_location_id',
  theme: 'theme',
  aqiAlertThreshold: 'aqi_alert_threshold',
  alertsEnabled: 'alerts_enabled',
};

export async function updateSettings(userId: string, update: SettingsUpdate): Promise<SettingsRow> {
  await getSettings(userId); // ensure the row exists
  const entries = Object.entries(update).filter(([, v]) => v !== undefined) as [keyof SettingsUpdate, unknown][];
  if (entries.length === 0) return getSettings(userId);

  // Column names come from the fixed whitelist above, values are parameterised.
  const assignments = entries.map(([key], i) => `${COLUMN_FOR[key]} = $${i + 2}`);
  const { rows } = await query<SettingsRow>(
    `UPDATE user_settings SET ${assignments.join(', ')}, updated_at = now() WHERE user_id = $1 RETURNING *`,
    [userId, ...entries.map(([, v]) => v)],
  );
  return rows[0];
}

/** Users who should receive alerts for this location in this data mode. */
export async function findAlertSubscribers(locationId: number, source: DataSource) {
  const { rows } = await query<{ user_id: string; aqi_alert_threshold: number }>(
    `SELECT user_id, aqi_alert_threshold FROM user_settings
     WHERE alerts_enabled AND data_mode = $2 AND default_location_id = $1`,
    [locationId, source],
  );
  return rows;
}
