import { createApp } from './app';
import { isDatabaseReachable, pool } from './config/db';
import { env } from './config/env';
import { syncModelRegistry } from './services/mlClient';
import { startScheduler, stopScheduler } from './services/scheduler';
import { logger } from './utils/logger';

async function start() {
  const app = createApp();

  if (await isDatabaseReachable()) {
    logger.info('Connected to PostgreSQL');
  } else {
    // Keep running: /api/system/status reports the problem and requests get a clean 503.
    logger.warn('PostgreSQL is not reachable. Check DATABASE_URL and that the database is running.');
  }

  const server = app.listen(env.PORT, () => {
    logger.info(`AirGuard API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
    startScheduler();
    void syncModelRegistry();
  });

  const shutdown = (signal: string) => {
    logger.info(`${signal} received, shutting down gracefully`);
    stopScheduler();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
