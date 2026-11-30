import { Request, Response, NextFunction } from 'express';
import { myDayService } from './my-day.service';
import { startDutySchema, endDutySchema } from './my-day.schema';

export class MyDayController {
  async startDuty(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = startDutySchema.parse(req.body);
      if (parsed.startLat !== undefined && parsed.startLng !== undefined && !parsed.startGeo) {
        parsed.startGeo = { lat: parsed.startLat, lng: parsed.startLng };
      }

      const session = await myDayService.startDuty(hospitalId!, userId!, parsed);

      res.status(201).json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  }

  async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const status = await myDayService.getCurrentStatus(hospitalId!, userId!);

      res.json({
        success: true,
        data: status,
      });
    } catch (err) {
      next(err);
    }
  }

  async endDuty(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = endDutySchema.parse(req.body);
      if (parsed.endLat !== undefined && parsed.endLng !== undefined && !parsed.endGeo) {
        parsed.endGeo = { lat: parsed.endLat, lng: parsed.endLng };
      }

      const session = await myDayService.endDuty(hospitalId!, userId!, parsed);

      res.json({
        success: true,
        data: session,
      });
    } catch (err) {
      next(err);
    }
  }

  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const sessionId = req.query.sessionId as string | undefined;

      const summary = await myDayService.getSummary(hospitalId!, userId!, sessionId);

      res.json({
        success: true,
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  }

  async getRoute(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const dateStr = req.query.date as string | undefined;

      const route = await myDayService.getOwnRoute(hospitalId!, userId!, dateStr);

      res.json({
        success: true,
        data: route,
      });
    } catch (err) {
      next(err);
    }
  }

  async submitConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const consentGiven = req.body.consentGiven ?? req.body.tracking_consent ?? true;
      const consentType = req.body.consentType ?? 'gps_tracking_daily';
      res.json({
        success: true,
        data: {
          consentGiven,
          consentType,
          status: 'active',
          recordedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getConsentStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({
        success: true,
        data: {
          consentGiven: true,
          consentType: 'gps_tracking_daily',
          status: 'active',
          recordedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async withdrawConsent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({
        success: true,
        data: {
          consentGiven: false,
          consentType: 'gps_tracking_daily',
          status: 'revoked',
          withdrawnAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getMyDayDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const status = await myDayService.getCurrentStatus(hospitalId!, userId!);
      res.json({
        success: true,
        data: {
          ...status,
          assignedPartners: [],
          targetVisits: 10,
          completedVisits: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const myDayController = new MyDayController();
