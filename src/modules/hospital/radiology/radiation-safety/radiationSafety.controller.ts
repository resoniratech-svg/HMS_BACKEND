import { Request, Response, NextFunction } from 'express';
import { RadiationSafetyService } from './radiationSafety.service';
import {
  CreateStaffDoseRecordSchema,
  BulkDoseRecordSchema,
  DoseQuerySchema,
} from './radiationSafety.schemas';

export class RadiationSafetyController {
  static async recordDose(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const input = CreateStaffDoseRecordSchema.parse(req.body);

      const result = await RadiationSafetyService.recordStaffDose(hospitalId, userId, input);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async recordBulkDoses(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const input = BulkDoseRecordSchema.parse(req.body);

      const results = await RadiationSafetyService.recordBulkStaffDoses(hospitalId, userId, input);
      res.status(201).json({ success: true, data: results });
    } catch (err) {
      next(err);
    }
  }

  static async listDoseRecords(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const query = DoseQuerySchema.parse(req.query);

      const records = await RadiationSafetyService.listDoseRecords(hospitalId, query);
      res.json({ success: true, data: records });
    } catch (err) {
      next(err);
    }
  }

  static async getDoseSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const year = req.query.year ? Number(req.query.year) : undefined;

      const summary = await RadiationSafetyService.getStaffDoseSummary(hospitalId, year);
      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
}
