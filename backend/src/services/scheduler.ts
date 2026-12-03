import { env } from '../config/env';
import { listTrackedLocations } from '../models/locationModel';
import { logger } from '../utils/logger';
import { MINUTE_MS } from '../utils/time';
import { refreshLocation, toLocationRef } from './airQualityService';
import { DataSource } from './providers/types';
import { schedulerState } from './schedulerState';

/**
 * Periodic refresh: every AQ_FETCH_INTERVAL_MINUTES, update demo and live data
 * for every tracked location. Requests from the UI read from the database, so
 * external APIs are called ~once per interval per location, not per page view.
 */
let timer: NodeJS.Timeout | null = null;
const PAUSE_BETWEEN_LIVE_CALLS_MS = 300; // be polite to the free API

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type RefreshStats = Record<DataSource, { ok: number; failed: number; stored: number }>;

export async function runRefreshCycle(): Promise<RefreshStats | null> {
  if (schedulerState.running) {
    logger.warn('Previous refresh cycle still running; skipping this tick');
    return null;
  }
  schedulerState.running = true;
  schedulerState.lastRunStartedAt = new Date();
  const stats: RefreshStats = {
    demo: { ok: 0, failed: 0, stored: 0 },
    live: { ok: 0, failed: 0, stored: 0 },
  };

  try {
    const locations = (await listTrackedLocations()).map(toLocationRef);
    for (const source of ['demo', 'live'] as const) {
      for (const location of locations) {
        try {
          stats[source].stored += await refreshLocation(location, source);
          stats[source].ok++;
        } catch (err) {
          stats[source].failed++;
          logger.warn(`${source} refresh failed for ${location.name}: ${err instanceof Error ? err.message : err}`);
        }
        if (source === 'live') await sleep(PAUSE_BETWEEN_LIVE_CALLS_MS);
      }
    }
    logger.info(
      `Refresh cycle done: demo ${stats.demo.ok} ok/${stats.demo.failed} failed (${stats.demo.stored} rows), ` +
      `live ${stats.live.ok} ok/${stats.live.failed} failed (${stats.live.stored} rows)`,
    );
  } catch (err) {
    logger.error('Refresh cycle failed (database unavailable?)', err);
  } finally {
    schedulerState.running = false;
    schedulerState.lastRunFinishedAt = new Date();
  }
  return stats;
}

export function startScheduler(): void {
  if (timer) return;
  const intervalMs = env.AQ_FETCH_INTERVAL_MINUTES * MINUTE_MS;
  schedulerState.started = true;
  schedulerState.nextRunAt = new Date(Date.now() + intervalMs);

  void runRefreshCycle(); // initial run (also backfills history on first start)
  timer = setInterval(() => {
    schedulerState.nextRunAt = new Date(Date.now() + intervalMs);
    void runRefreshCycle();
  }, intervalMs);
  logger.info(`Scheduler started: refreshing every ${env.AQ_FETCH_INTERVAL_MINUTES} minutes`);
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
  schedulerState.started = false;
  schedulerState.nextRunAt = null;
}
