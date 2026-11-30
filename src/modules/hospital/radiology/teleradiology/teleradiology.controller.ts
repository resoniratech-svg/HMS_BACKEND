import { Request, Response, NextFunction } from 'express';
import { TeleradiologyService } from './teleradiology.service';
import {
  RegisterReadingPartnerSchema,
  DispatchStudySchema,
  ReceivePartnerReportSchema,
} from './teleradiology.schemas';

export class TeleradiologyController {
  static async listPartners(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const partners = await TeleradiologyService.listPartners(hospitalId);
      res.json({ success: true, data: partners });
    } catch (err) {
      next(err);
    }
  }

  static async getPartner(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const partnerId = String(req.params.id);
      const partner = await TeleradiologyService.getPartner(hospitalId, partnerId);
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async registerPartner(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const input = RegisterReadingPartnerSchema.parse(req.body);

      const partner = await TeleradiologyService.registerPartner(hospitalId, userId, input);
      res.status(201).json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async dispatchStudy(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = DispatchStudySchema.parse(req.body);

      const result = await TeleradiologyService.dispatchStudy(hospitalId, userId, studyId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async receivePartnerReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const userId = req.hospitalUser?.sub ?? req.user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = ReceivePartnerReportSchema.parse(req.body);

      const result = await TeleradiologyService.receivePartnerReport(hospitalId, userId, studyId, input);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}
