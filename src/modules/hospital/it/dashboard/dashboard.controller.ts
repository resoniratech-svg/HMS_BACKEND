import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';

export async function getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req as any).branchId || (req.query.branchId as string) || null;

    const metrics = await dashboardService.getDashboardMetrics(hospitalId, branchId);
    res.json({ success: true, data: metrics });
  } catch (err) {
    next(err);
  }
}

export async function getUpdates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req as any).branchId || (req.query.branchId as string) || null;

    const sinceParam = req.query.since as string;
    let sinceDate: Date;
    if (sinceParam) {
      sinceDate = new Date(sinceParam);
      if (isNaN(sinceDate.getTime())) {
        res.status(400).json({ success: false, message: 'Invalid since parameter' });
        return;
      }
    } else {
      // Default to last 5 minutes if not supplied
      sinceDate = new Date(Date.now() - 5 * 60 * 1000);
    }

    const updates = await dashboardService.getUpdatesSince(hospitalId, sinceDate, branchId);
    res.json({ success: true, data: updates });
  } catch (err) {
    next(err);
  }
}
