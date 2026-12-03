import type { IncrementResponse, Options, Store } from 'express-rate-limit';
import { query } from '../config/db';

/**
 * express-rate-limit store that keeps counters in PostgreSQL, so limits hold
 * across every server instance (in-memory counters would reset per instance
 * on serverless hosting and could be bypassed).
 *
 * One atomic upsert per request: start a new window if the old one expired,
 * otherwise increment.
 */
export class PostgresRateLimitStore implements Store {
  private windowMs = 60_000;
  readonly localKeys = false;

  constructor(private readonly name: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string) {
    return `${this.name}:${key}`.slice(0, 200);
  }

  async increment(key: string): Promise<IncrementResponse> {
    const { rows } = await query<{ hits: number; reset_at: Date }>(
      `INSERT INTO rate_limits (key, hits, reset_at)
       VALUES ($1, 1, now() + $2 * interval '1 millisecond')
       ON CONFLICT (key) DO UPDATE SET
         hits     = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`,
      [this.key(key), this.windowMs],
    );
    return { totalHits: rows[0].hits, resetTime: rows[0].reset_at };
  }

  async decrement(key: string): Promise<void> {
    await query('UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = $1', [this.key(key)]);
  }

  async resetKey(key: string): Promise<void> {
    await query('DELETE FROM rate_limits WHERE key = $1', [this.key(key)]);
  }
}

/** Removes expired counters (called by the daily maintenance job). */
export async function deleteExpiredRateLimits(): Promise<number> {
  const { rowCount } = await query('DELETE FROM rate_limits WHERE reset_at < now()');
  return rowCount ?? 0;
}
