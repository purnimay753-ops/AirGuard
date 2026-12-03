import { Request, Response } from 'express';
import * as settingsService from '../services/settingsService';

export async function get(req: Request, res: Response) {
  res.json({ data: { settings: await settingsService.getUserSettings(req.user!.id) } });
}

export async function update(req: Request, res: Response) {
  res.json({ data: { settings: await settingsService.updateUserSettings(req.user!.id, req.body) } });
}
