import { Request, Response, NextFunction } from 'express';
import * as dashboardService from './dashboard.service';

/**
 * GET /api/v1/hospital/reception/dashboard
 * Front Desk Receptionist Operational Dashboard Overview (Module 1)
 */
export async function getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser!.sub;
    const branchId = req.branchId || (req.query.branchId as string | undefined);

    const data = await dashboardService.getReceptionistDashboard(hospitalId, userId, branchId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
