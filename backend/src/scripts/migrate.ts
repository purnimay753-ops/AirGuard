/**
 * Applies database/schema.sql (only if the schema is not there yet) and
 * database/seed.sql (idempotent). Use this when PostgreSQL is installed
 * locally instead of via Docker:  npm run db:migrate
 */
import fs from 'node:fs';
import path from 'node:path';
import { pool } from '../config/db';
import { logger } from '../utils/logger';

const DATABASE_DIR = path.resolve(__dirname, '../../../database');

async function migrate() {
  // Text such as "NO₂" or "µg/m³" must be storable. A database created with a
  // Windows default encoding (e.g. WIN1252) cannot store these characters.
  const { rows: enc } = await pool.query<{ encoding: string }>(
    'SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = current_database()',
  );
  if (enc[0].encoding !== 'UTF8') {
    throw new Error(
      `Database encoding is ${enc[0].encoding}, but AirGuard needs UTF8. Recreate the database with:\n` +
      "  CREATE DATABASE airguard OWNER airguard ENCODING 'UTF8' TEMPLATE template0;",
    );
  }

  const { rows } = await pool.query<{ exists: boolean }>(
    "SELECT to_regclass('public.users') IS NOT NULL AS exists",
  );

  if (rows[0].exists) {
    logger.info('Schema already present, skipping schema.sql');
  } else {
    logger.info('Applying schema.sql ...');
    await pool.query(fs.readFileSync(path.join(DATABASE_DIR, 'schema.sql'), 'utf8'));
    logger.info('Schema created');
  }

  // Incremental migrations: each file is idempotent (IF NOT EXISTS), applied in name order.
  const migrationsDir = path.join(DATABASE_DIR, 'migrations');
  const migrations = fs.existsSync(migrationsDir) ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort() : [];
  for (const file of migrations) {
    await pool.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
    logger.info(`Migration applied: ${file}`);
  }

  await pool.query(fs.readFileSync(path.join(DATABASE_DIR, 'seed.sql'), 'utf8'));
  const { rows: count } = await pool.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM locations');
  logger.info(`Seed applied, ${count[0].n} locations available`);
}

migrate()
  .catch((err) => {
    logger.error('Migration failed', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
