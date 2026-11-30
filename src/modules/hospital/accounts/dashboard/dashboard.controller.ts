import { Request, Response, NextFunction } from 'express';
import { DashboardService } from './dashboard.service';
import { DashboardQuerySchema } from './dashboard.schemas';

export class DashboardController {
  static async getSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = DashboardQuerySchema.parse(req.query);

      const result = await DashboardService.getSummary(hospitalId, query);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
