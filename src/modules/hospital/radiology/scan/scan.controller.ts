import { Request, Response, NextFunction } from 'express';
import { ScanService } from './scan.service';
import {
  StartScanSchema,
  ContrastLogSchema,
  ContrastReactionSchema,
  SedationSchema,
  DoseLogSchema,
  RepeatViewSchema,
  ConsumablesUsageSchema,
  KeyImagesSchema,
} from './scan.schemas';

export class ScanController {
  static async startScan(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = StartScanSchema.parse(req.body);

      const study = await ScanService.startScan(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async logContrast(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = ContrastLogSchema.parse(req.body);

      const study = await ScanService.logContrast(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async recordContrastReaction(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = ContrastReactionSchema.parse(req.body);

      const result = await ScanService.recordContrastReaction(hospitalId, studyId, userId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async logSedation(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = SedationSchema.parse(req.body);

      const study = await ScanService.logSedation(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async logDose(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = DoseLogSchema.parse(req.body);

      const study = await ScanService.logDose(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async logRepeatView(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = RepeatViewSchema.parse(req.body);

      const study = await ScanService.logRepeatView(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async recordConsumables(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = ConsumablesUsageSchema.parse(req.body);

      const result = await ScanService.recordConsumables(hospitalId, studyId, userId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async recordKeyImages(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = KeyImagesSchema.parse(req.body);

      const study = await ScanService.recordKeyImages(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  static async endScan(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);

      const study = await ScanService.endScan(hospitalId, studyId, userId, req.body);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }
}
