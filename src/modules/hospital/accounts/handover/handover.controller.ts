import { Request, Response, NextFunction } from 'express';
import { HandoverService } from './handover.service';
import {
  CreateHandoverSchema,
  AcknowledgeHandoverSchema,
  ListHandoversQuerySchema,
} from './handover.schemas';

export class HandoverController {
  static async createHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const actorId = req.user?.sub || 'system';
      const input = CreateHandoverSchema.parse(req.body);

      const result = await HandoverService.createHandover(hospitalId, input, actorId);
      res.status(201).json({
        success: true,
        message: 'Shift handover recorded successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async acknowledgeHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const actorId = req.user?.sub || 'system';
      const handoverId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const input = AcknowledgeHandoverSchema.parse(req.body);

      const result = await HandoverService.acknowledgeHandover(hospitalId, handoverId, actorId, input);
      res.json({
        success: true,
        message: 'Shift handover acknowledged and accepted',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async listHandovers(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const query = ListHandoversQuerySchema.parse(req.query);

      const result = await HandoverService.listHandovers(hospitalId, query);
      res.json({
        success: true,
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId || req.user?.hospitalId;
      const handoverId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

      const result = await HandoverService.getHandover(hospitalId, handoverId);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
