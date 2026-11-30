import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';

export async function getDashboard(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const metrics = await dashboardService.getDashboardMetrics(hospitalId);
    res.json({ success: true, data: metrics });
  } catch (error) {
    next(error);
  }
}

export async function getUpdates(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const sinceParam = req.query.since ? String(req.query.since) : undefined;
    const sinceDate = sinceParam ? new Date(sinceParam) : undefined;

    const updates = await dashboardService.getLiveUpdates(hospitalId, sinceDate);
    res.json({ success: true, data: updates });
  } catch (error) {
    next(error);
  }
}
