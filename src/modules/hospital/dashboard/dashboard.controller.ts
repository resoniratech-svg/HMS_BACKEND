import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';

export async function getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? (req.query.branchId as string | undefined);
    const overview = await dashboardService.getDashboardOverview(hospitalId, branchId);
    res.json({ success: true, data: overview });
  } catch (err) {
    next(err);
  }
}
