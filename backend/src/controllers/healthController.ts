import { Request, Response } from 'express';
import { findHealthProfile, toHealthProfileDto, upsertHealthProfile } from '../models/healthProfileModel';
import { PredictionFilters } from '../models/predictionModel';
import { getModelInfo } from '../services/mlClient';
import * as predictionService from '../services/predictionService';

// ----- Health profile (always the authenticated user's own) -----
export async function getProfile(req: Request, res: Response) {
  const row = await findHealthProfile(req.user!.id);
  res.json({ data: { profile: row ? toHealthProfileDto(row) : null } });
}

export async function saveProfile(req: Request, res: Response) {
  const existed = Boolean(await findHealthProfile(req.user!.id));
  const row = await upsertHealthProfile(req.user!.id, req.body);
  res.status(existed ? 200 : 201).json({ data: { profile: toHealthProfileDto(row) } });
}

// ----- Predictions -----
export async function createPrediction(req: Request, res: Response) {
  res.status(201).json({ data: { prediction: await predictionService.createPrediction(req.user!.id, req.body) } });
}

export async function latestPrediction(req: Request, res: Response) {
  res.json({ data: { prediction: await predictionService.getLatestPrediction(req.user!.id) } });
}

export async function predictionById(req: Request, res: Response) {
  res.json({ data: { prediction: await predictionService.getPrediction(req.user!.id, req.params.id) } });
}

export async function predictionHistory(req: Request, res: Response) {
  const filters = req.query as unknown as PredictionFilters;
  const { predictions, total } = await predictionService.getPredictionHistory(req.user!.id, filters);
  res.json({ data: { predictions }, meta: { total, limit: filters.limit, offset: filters.offset } });
}

// ----- Model card (proxied from the ML service) -----
export async function modelInfo(_req: Request, res: Response) {
  res.json({ data: await getModelInfo() });
}
