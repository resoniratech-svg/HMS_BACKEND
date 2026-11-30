import { Request, Response, NextFunction } from 'express';
import { RadiologyDashboardService } from './dashboard.service';

export class RadiologyDashboardController {
  static async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? (req as any).hospitalUser?.hospitalId ?? (req as any).user?.hospitalId ?? req.hospitalId!;
      const branchId = (req as any).branchId ?? (req.query.branchId ? String(req.query.branchId) : undefined);

      const dashboard = await RadiologyDashboardService.getDashboard(hospitalId, branchId);
      res.json({ success: true, data: dashboard });
    } catch (err) {
      next(err);
    }
  }
}
