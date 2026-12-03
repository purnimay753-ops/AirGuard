import { Request, Response } from 'express';
import * as locationService from '../services/locationService';

export async function list(_req: Request, res: Response) {
  res.json({ data: { locations: await locationService.listLocations() } });
}

export async function search(req: Request, res: Response) {
  const { q } = req.query as { q: string };
  res.json({ data: { results: await locationService.searchLocations(q) } });
}

export async function add(req: Request, res: Response) {
  res.status(201).json({ data: { location: await locationService.addLocation(req.body) } });
}
