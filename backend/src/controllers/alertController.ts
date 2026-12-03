import { Request, Response } from 'express';
import { listAlerts, markAlertRead, markAllAlertsRead, toAlertDto } from '../models/alertModel';
import { AppError } from '../utils/AppError';

export async function list(req: Request, res: Response) {
  const { unread, severity, limit, offset } = req.query as unknown as {
    unread: boolean; severity?: 'info' | 'warning' | 'critical'; limit: number; offset: number;
  };
  const result = await listAlerts(req.user!.id, { unreadOnly: unread, severity, limit, offset });
  res.json({
    data: { alerts: result.alerts.map(toAlertDto) },
    meta: { total: result.total, unread: result.unread, limit, offset },
  });
}

export async function markRead(req: Request, res: Response) {
  // The query filters by user id, so another user's alert id behaves exactly like a missing one.
  if (!(await markAlertRead(req.user!.id, req.params.id))) throw AppError.notFound('Alert not found');
  res.status(204).send();
}

export async function markAllRead(req: Request, res: Response) {
  res.json({ data: { updated: await markAllAlertsRead(req.user!.id) } });
}
