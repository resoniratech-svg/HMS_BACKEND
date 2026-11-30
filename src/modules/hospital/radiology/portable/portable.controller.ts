import { Request, Response, NextFunction } from 'express';
import { PortableService } from './portable.service';
import { PortableRequestSchema, PortableAssignSchema } from './portable.schemas';

export class PortableController {
  static async listRequests(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const { status, priority } = req.query as { status?: string; priority?: string };

      const list = await PortableService.listPortableRequests(hospitalId, { status, priority });
      res.json({ success: true, data: list });
    } catch (err) {
      next(err);
    }
  }

  static async createRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const input = PortableRequestSchema.parse(req.body);

      const result = await PortableService.createPortableRequest(hospitalId, userId, input);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async assignTechnician(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = PortableAssignSchema.parse(req.body);

      const study = await PortableService.assignPortableTechnician(hospitalId, studyId, userId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }
}
