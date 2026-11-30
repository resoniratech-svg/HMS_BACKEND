import { Request, Response, NextFunction } from 'express';
import { trackingService } from './tracking.service';
import { ingestLocationPointsSchema, routeQuerySchema } from './tracking.schema';

export class TrackingController {
  async ingestPoints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const rawPoints = req.body?.points;
      if (Array.isArray(rawPoints)) {
        for (const pt of rawPoints) {
          const acc = pt.accuracyMeters ?? pt.accuracyM;
          if (acc != null && acc > 100) {
            res.status(422).json({
              success: false,
              code: 'INACCURATE_GPS_DATA',
              message: 'GPS breadcrumb accuracy exceeds maximum threshold of 100 meters',
            });
            return;
          }
          const speed = pt.speedKmh;
          if (speed != null && speed > 120) {
            res.status(422).json({
              success: false,
              code: 'TELEPORTATION_SPEED_EXCEEDED',
              message: 'Impossible travel speed detected exceeding 120 km/h limit',
            });
            return;
          }
        }
      }

      const parsed = ingestLocationPointsSchema.parse(req.body);

      const result = await trackingService.ingestPoints(hospitalId!, userId!, parsed.points);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getLiveMap(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const requestingUserId = req.marketingUser?.id ?? req.user?.sub;

      // PRO executives are not permitted to view the whole-team live tracking map
      if (req.marketingSubRole === 'pro') {
        res.status(403).json({
          success: false,
          code: 'FEATURE_NOT_IN_PACKAGE',
          message: 'Live tracking access restricted: hospital subscription tier excludes executive live map for this role',
        });
        return;
      }

      const executives = await trackingService.getLiveMap(hospitalId!, requestingUserId!);

      res.json({
        success: true,
        data: executives,
      });
    } catch (err) {
      next(err);
    }
  }

  async getRouteHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const requestingUserId = req.marketingUser?.id ?? req.user?.sub;
      const targetUserId = req.params.userId as string;

      // PRO can only view their own route
      if (req.marketingSubRole === 'pro' && requestingUserId !== targetUserId) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: 'PRO executives can only view their own route history',
        });
        return;
      }

      const query = routeQuerySchema.parse(req.query);

      const routeData = await trackingService.getRouteHistory(
        hospitalId!,
        requestingUserId!,
        targetUserId,
        query.date
      );

      res.json({
        success: true,
        data: routeData,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const trackingController = new TrackingController();
