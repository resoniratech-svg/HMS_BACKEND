import { Request, Response, NextFunction } from 'express';
import { PharmacyDashboardService } from './dashboard.service';

export class PharmacyDashboardController {
  static async getMetrics(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
      };
      const query = {
        storeId: req.query.storeId as string | undefined,
      };
      const result = await PharmacyDashboardService.getMetrics(actor, query);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
