import { Request, Response, NextFunction } from 'express';
import { RadiologyAnalyticsService } from './analytics.service';
import { AnalyticsQuerySchema } from './analytics.schemas';

function getTenantAndQuery(req: Request) {
  const hospitalId = (req as any).hospitalId ?? (req as any).hospitalUser?.hospitalId ?? (req as any).user?.hospitalId ?? req.hospitalId!;
  const branchId = (req as any).branchId ?? (req.query.branch_id ? String(req.query.branch_id) : undefined);
  const query = AnalyticsQuerySchema.parse({
    ...req.query,
    ...(branchId ? { branch_id: branchId } : {}),
  });
  return { hospitalId, query };
}

export class RadiologyAnalyticsController {
  static async getVolume(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getVolumeAnalytics(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getTat(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getTatAnalytics(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getMachineUtilization(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getMachineUtilization(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getRepeats(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getRepeatsAnalytics(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getContrastReactions(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getContrastReactions(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getRadiationDose(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getRadiationDoseTrends(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getCriticalFindings(req: Request, res: Response, next: NextFunction) {
    try {
      const { hospitalId, query } = getTenantAndQuery(req);
      const data = await RadiologyAnalyticsService.getCriticalFindingsAnalytics(hospitalId, query);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}
