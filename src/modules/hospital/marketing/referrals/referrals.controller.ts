import { Request, Response, NextFunction } from 'express';
import { ReferralsService } from './referrals.service';
import {
  ListReferralsQuerySchema,
  ReferralFunnelQuerySchema,
  UnmatchedReferralsQuerySchema,
  LinkReferralRequestSchema,
  MatchReferralSchema,
  ReferralCorrectionSchema,
} from './referrals.schemas';

export class ReferralsController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = ListReferralsQuerySchema.parse(req.query);
      const result = await ReferralsService.listReferrals(req.hospitalId!, query);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  static async tracking(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = ListReferralsQuerySchema.parse(req.query);
      const result = await ReferralsService.listReferrals(req.hospitalId!, query);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  static async match(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = MatchReferralSchema.parse(req.body);
      const actorId = req.marketingUser?.id;
      const result = await ReferralsService.matchReferral(req.hospitalId!, body, actorId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async correction(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = ReferralCorrectionSchema.parse(req.body);
      const actorId = req.marketingUser?.id;
      const result = await ReferralsService.raiseCorrection(req.hospitalId!, body, actorId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async funnel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = ReferralFunnelQuerySchema.parse(req.query);
      const result = await ReferralsService.getReferralFunnel(req.hospitalId!, query);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async unmatched(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = UnmatchedReferralsQuerySchema.parse(req.query);
      const result = await ReferralsService.getUnmatchedReferrals(req.hospitalId!, query);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  static async linkRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const encounterId = req.params.encounterId as string;
      const body = LinkReferralRequestSchema.parse(req.body);
      const actorId = req.marketingUser?.id;

      const result = await ReferralsService.createLinkRequest(
        req.hospitalId!,
        encounterId,
        body,
        actorId
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }

  static async employees(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const result = await ReferralsService.getEmployeeReferrals(req.hospitalId!, { page, limit });
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
}
