import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';

export async function getKpis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.user as any)?.userId ?? req.user?.sub;
    const userRole = (req.user as any)?.role;

    const data = await dashboardService.getDashboardKpis(hospitalId, userId, userRole);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getUpdates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.user as any)?.userId ?? req.user?.sub;
    const userRole = (req.user as any)?.role;
    const since = req.query.since as string;

    if (!since) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_QUERY', message: 'since query parameter (ISO string) is required' },
      });
      return;
    }

    const data = await dashboardService.getDashboardUpdates(hospitalId, since, userId, userRole);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
