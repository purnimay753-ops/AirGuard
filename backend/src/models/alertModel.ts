import { query } from '../config/db';

export type AlertType =
  | 'aqi_threshold_100'
  | 'aqi_threshold_200'
  | 'aqi_custom_threshold'
  | 'pm25_spike'
  | 'rapid_deterioration'
  | 'high_risk_estimate';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface AlertRow {
  id: string;
  user_id: string;
  location_id: number | null;
  location_name: string | null;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  created_at: Date;
}

export interface NewAlert {
  userId: string;
  locationId: number | null;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  dedupeKey: string;
}

export const toAlertDto = (row: AlertRow) => ({
  id: row.id,
  type: row.type,
  severity: row.severity,
  title: row.title,
  message: row.message,
  location: row.location_id ? { id: row.location_id, name: row.location_name } : null,
  metadata: row.metadata,
  isRead: row.is_read,
  createdAt: row.created_at.toISOString(),
});

/** Inserts the alert unless one with the same dedupe key exists. Returns true if created. */
export async function createAlertIfNew(alert: NewAlert): Promise<boolean> {
  const { rowCount } = await query(
    `INSERT INTO alerts (user_id, location_id, type, severity, title, message, metadata, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
    [alert.userId, alert.locationId, alert.type, alert.severity, alert.title, alert.message,
      JSON.stringify(alert.metadata ?? {}), alert.dedupeKey],
  );
  return (rowCount ?? 0) > 0;
}

export interface AlertFilters {
  unreadOnly?: boolean;
  severity?: AlertSeverity;
  limit: number;
  offset: number;
}

export async function listAlerts(userId: string, filters: AlertFilters) {
  const conditions = ['a.user_id = $1'];
  const params: unknown[] = [userId];
  if (filters.unreadOnly) conditions.push('NOT a.is_read');
  if (filters.severity) {
    params.push(filters.severity);
    conditions.push(`a.severity = $${params.length}`);
  }
  const where = conditions.join(' AND ');

  const { rows } = await query<AlertRow>(
    `SELECT a.*, l.name AS location_name FROM alerts a
     LEFT JOIN locations l ON l.id = a.location_id
     WHERE ${where}
     ORDER BY a.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, filters.limit, filters.offset],
  );
  const { rows: total } = await query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM alerts a WHERE ${where}`, params);
  return { alerts: rows, total: total[0].n, unread: await countUnreadAlerts(userId) };
}

export async function countUnreadAlerts(userId: string): Promise<number> {
  const { rows } = await query<{ n: number }>('SELECT COUNT(*)::int AS n FROM alerts WHERE user_id = $1 AND NOT is_read', [userId]);
  return rows[0].n;
}

/** Returns false when the alert does not exist OR belongs to another user. */
export async function markAlertRead(userId: string, alertId: string): Promise<boolean> {
  const { rowCount } = await query('UPDATE alerts SET is_read = TRUE WHERE id = $1 AND user_id = $2', [alertId, userId]);
  return (rowCount ?? 0) > 0;
}

export async function markAllAlertsRead(userId: string): Promise<number> {
  const { rowCount } = await query('UPDATE alerts SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [userId]);
  return rowCount ?? 0;
}
