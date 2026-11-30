import { Request, Response, NextFunction } from 'express';
import { RadiologyHandoverService } from './handover.service';
import { CreateHandoverSchema, AcknowledgeHandoverSchema } from './handover.schemas';

export class RadiologyHandoverController {
  static async getShiftSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const summary = await RadiologyHandoverService.getShiftSummary(hospitalId);
      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }

  static async createHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const input = CreateHandoverSchema.parse(req.body);

      const handover = await RadiologyHandoverService.createHandover(hospitalId, userId, input);
      res.status(201).json({ success: true, data: handover });
    } catch (err) {
      next(err);
    }
  }

  static async acknowledgeHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const id = String(req.params.id);
      const input = AcknowledgeHandoverSchema.parse(req.body);

      const result = await RadiologyHandoverService.acknowledgeHandover(hospitalId, id, userId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async listHandovers(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const handovers = await RadiologyHandoverService.listHandovers(hospitalId, limit);
      res.json({ success: true, data: handovers });
    } catch (err) {
      next(err);
    }
  }
}
