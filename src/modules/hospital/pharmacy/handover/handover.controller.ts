import { Request, Response, NextFunction } from 'express';
import { PharmacyHandoverService } from './handover.service';
import { CreateHandoverSchema, AcknowledgeHandoverSchema } from './handover.schemas';

export class PharmacyHandoverController {
  static async createHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
        name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
      };
      const input = CreateHandoverSchema.parse(req.body);
      const result = await PharmacyHandoverService.createHandover(actor, input);
      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      console.error('[PharmacyHandoverController.createHandover ERROR]:', err);
      next(err);
    }
  }

  static async acknowledgeHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
        name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
      };
      const handoverId = req.params.id || req.body.handoverId;
      const input = AcknowledgeHandoverSchema.parse({ ...req.body, handoverId });
      const result = await PharmacyHandoverService.acknowledgeHandover(actor, input);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      console.error('[PharmacyHandoverController.createHandover ERROR]:', err);
      next(err);
    }
  }

  static async listHandovers(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
      };
      const query = {
        storeId: req.query.storeId as string | undefined,
        status: req.query.status as string | undefined,
        shiftDate: req.query.shiftDate as string | undefined,
      };
      const result = await PharmacyHandoverService.listHandovers(actor, query);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      console.error('[PharmacyHandoverController.createHandover ERROR]:', err);
      next(err);
    }
  }

  static async getHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
      };
      const result = await PharmacyHandoverService.getHandover(actor, req.params.id as string);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      console.error('[PharmacyHandoverController.createHandover ERROR]:', err);
      next(err);
    }
  }
}
