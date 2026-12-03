import { query } from '../config/db';

/** Records the model version served by the ML service and marks it active. */
export async function registerActiveModel(m: {
  version: string; algorithm: string; datasetName: string; metrics: unknown; trainedAt: string;
}): Promise<void> {
  await query('UPDATE ml_models SET is_active = FALSE WHERE is_active AND version <> $1', [m.version]);
  await query(
    `INSERT INTO ml_models (version, algorithm, dataset_name, metrics, trained_at, is_active)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     ON CONFLICT (version) DO UPDATE SET is_active = TRUE, metrics = EXCLUDED.metrics`,
    [m.version, m.algorithm, m.datasetName, JSON.stringify(m.metrics), m.trainedAt],
  );
}
