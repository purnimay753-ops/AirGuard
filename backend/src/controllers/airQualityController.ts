import { Request, Response } from 'express';
import * as airQualityService from '../services/airQualityService';

// Query/params are already validated and typed by the validate() middleware.
type LocationQuery = { locationId?: number };

export async function current(req: Request, res: Response) {
  const { locationId } = req.query as LocationQuery;
  res.json({ data: await airQualityService.getCurrent(req.user!.id, locationId) });
}

export async function history(req: Request, res: Response) {
  const { locationId, range } = req.query as unknown as { locationId?: number; range: airQualityService.HistoryRange };
  res.json({ data: await airQualityService.getAirQualityHistory(req.user!.id, range, locationId) });
}

export async function byLocation(req: Request, res: Response) {
  const { locationId } = req.params as unknown as { locationId: number };
  res.json({ data: await airQualityService.getLocationOverview(req.user!.id, locationId) });
}

export async function weather(req: Request, res: Response) {
  const { locationId } = req.query as LocationQuery;
  res.json({ data: await airQualityService.getWeather(req.user!.id, locationId) });
}

export async function distribution(req: Request, res: Response) {
  const { locationId, days } = req.query as unknown as { locationId?: number; days: number };
  res.json({ data: await airQualityService.getAqiDistribution(req.user!.id, days, locationId) });
}

export async function hourlyPattern(req: Request, res: Response) {
  const { locationId, days } = req.query as unknown as { locationId?: number; days: number };
  res.json({ data: await airQualityService.getAqiHourlyPattern(req.user!.id, days, locationId) });
}
