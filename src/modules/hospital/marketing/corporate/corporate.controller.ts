import { Request, Response, NextFunction } from 'express';
import { corporateService } from './corporate.service';
import {
  createCorporateSchema,
  updateCorporateSchema,
  recordMeetingSchema,
  signAgreementSchema,
  listCorporatesQuerySchema,
} from './corporate.schema';

function cleanCorpId(id: string): string {
  if (!id) return id;
  return id
    .replace(/^corporate-2026-/, '')
    .replace(/^corporate-/, '')
    .replace(/^corp-2026-/, '')
    .replace(/^corp-/, '');
}

export class CorporateController {
  async listCorporates(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const query = listCorporatesQuerySchema.parse(req.query);

      const result = await corporateService.listCorporates(hospitalId!, query);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getCorporateById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCorpId(req.params.id as string);

      const result = await corporateService.getCorporateById(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCorporate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const creatorUserId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = createCorporateSchema.parse(req.body);

      const result = await corporateService.createCorporate(
        hospitalId!,
        creatorUserId!,
        parsed
      );

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async updateCorporate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCorpId(req.params.id as string);

      const parsed = updateCorporateSchema.parse(req.body);

      const result = await corporateService.updateCorporate(hospitalId!, id, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async recordMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanCorpId(req.params.id as string);

      const parsed = recordMeetingSchema.parse(req.body);

      const result = await corporateService.recordMeeting(
        hospitalId!,
        actorId!,
        id,
        parsed
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async signAgreement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanCorpId(req.params.id as string);

      const parsed = signAgreementSchema.parse(req.body);

      const result = await corporateService.signAgreement(
        hospitalId!,
        actorId!,
        id,
        parsed
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getUtilization(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCorpId(req.params.id as string);

      const result = await corporateService.getUtilization(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const corporateController = new CorporateController();
