import { Request, Response } from 'express';
import * as authService from '../services/authService';

export async function register(req: Request, res: Response) {
  const result = await authService.register(req.body);
  res.status(201).json({ data: result });
}

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body);
  res.json({ data: result });
}

export async function demo(_req: Request, res: Response) {
  res.json({ data: await authService.loginDemo() });
}

export async function me(req: Request, res: Response) {
  const user = await authService.getCurrentUser(req.user!.id);
  res.json({ data: { user } });
}

export async function deleteAccount(req: Request, res: Response) {
  await authService.deleteAccount(req.user!.id, req.body.password);
  res.status(204).send();
}
