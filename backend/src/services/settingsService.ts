import { findLocationById } from '../models/locationModel';
import { getSettings, SettingsUpdate, toSettingsDto, updateSettings } from '../models/settingsModel';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { refreshLocation, toLocationRef } from './airQualityService';
import { evaluateAlerts } from './alertEngine';

export async function getUserSettings(userId: string) {
  return toSettingsDto(await getSettings(userId));
}

export async function updateUserSettings(userId: string, update: SettingsUpdate) {
  if (update.defaultLocationId != null) {
    const location = await findLocationById(update.defaultLocationId);
    if (!location || !location.is_tracked) throw AppError.badRequest('Selected location does not exist');
  }
  const row = await updateSettings(userId, update);

  // When the mode or home location changes, prepare data and check alerts right away
  // instead of waiting for the next scheduler tick.
  if ((update.dataMode || update.defaultLocationId) && row.default_location_id) {
    const location = await findLocationById(row.default_location_id);
    if (location) {
      const ref = toLocationRef(location);
      refreshLocation(ref, row.data_mode)
        .then(() => evaluateAlerts(ref, row.data_mode))
        .catch((err) => logger.warn(`Background refresh after settings change failed: ${err instanceof Error ? err.message : err}`));
    }
  }
  return toSettingsDto(row);
}
