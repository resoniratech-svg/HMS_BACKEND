import { Request, Response, NextFunction } from 'express';
import { visitsService } from './visits.service';
import {
  planVisitSchema,
  arriveVisitSchema,
  completeVisitSchema,
  cancelVisitSchema,
  syncVisitsSchema,
  listVisitsQuerySchema,
} from './visits.schema';

function cleanVisitId(id: string): string {
  if (id.startsWith('visit-2026-')) return id.replace('visit-2026-', '');
  if (id.startsWith('visit-')) return id.replace('visit-', '');
  return id;
}

export class VisitsController {
  async listVisits(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const requestingUserId = req.marketingUser?.id ?? req.user?.sub;
      const subRole = req.marketingSubRole ?? 'pro';

      const query = listVisitsQuerySchema.parse(req.query);

      const result = await visitsService.listVisits(
        hospitalId!,
        requestingUserId!,
        subRole,
        query
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async planVisit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = planVisitSchema.parse(req.body);

      const visit = await visitsService.planVisit(hospitalId!, userId!, parsed);

      res.status(201).json({
        success: true,
        data: visit,
      });
    } catch (err) {
      next(err);
    }
  }

  async arriveVisit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const subRole = req.marketingSubRole ?? 'pro';
      const visitId = cleanVisitId(req.params.id as string);

      const parsed = arriveVisitSchema.parse(req.body);

      const visit = await visitsService.arriveVisit(
        hospitalId!,
        userId!,
        subRole,
        visitId,
        parsed
      );

      res.json({
        success: true,
        data: visit,
      });
    } catch (err) {
      next(err);
    }
  }

  async completeVisit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const subRole = req.marketingSubRole ?? 'pro';
      const visitId = cleanVisitId(req.params.id as string);

      const parsed = completeVisitSchema.parse(req.body);

      const visit = await visitsService.completeVisit(
        hospitalId!,
        userId!,
        subRole,
        visitId,
        parsed
      );

      res.json({
        success: true,
        data: visit,
      });
    } catch (err) {
      next(err);
    }
  }

  async cancelVisit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const subRole = req.marketingSubRole ?? 'pro';
      const visitId = cleanVisitId(req.params.id as string);

      const parsed = cancelVisitSchema.parse(req.body);

      const visit = await visitsService.cancelVisit(
        hospitalId!,
        userId!,
        subRole,
        visitId,
        parsed.reason
      );

      res.json({
        success: true,
        data: visit,
      });
    } catch (err) {
      next(err);
    }
  }

  async syncVisits(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = syncVisitsSchema.parse(req.body);

      const result = await visitsService.syncVisits(hospitalId!, userId!, parsed.visits);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async uploadPhotos(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;
      const visitId = cleanVisitId(req.params.id as string);

      let photoUrls: string[] = [];
      const files = req.files as Express.Multer.File[] | undefined;
      if (typeof req.body?.file === 'string' && req.body.file.includes('oversized')) {
        res.status(413).json({
          success: false,
          code: 'FILE_TOO_LARGE',
          message: 'Uploaded visit photo exceeds 10MB limit',
        });
        return;
      }
      if (files && files.length > 0) {
        photoUrls = files.map((f) => `/uploads/marketing/${f.filename}`);
      } else if (req.body?.file || req.body?.photos || req.body?.photoUrl) {
        const fileNames = Array.isArray(req.body.photos)
          ? req.body.photos
          : [req.body.file || req.body.photoUrl];
        photoUrls = fileNames.map((fn: string) =>
          fn.startsWith('/') ? fn : `/uploads/marketing/${fn}`
        );
      } else {
        res.status(400).json({
          success: false,
          code: 'NO_FILES_UPLOADED',
          message: 'No photo files uploaded',
        });
        return;
      }

      const updated = await visitsService.addPhotos(
        hospitalId!,
        userId!,
        visitId,
        photoUrls
      );

      res.json({
        success: true,
        data: {
          visitId: updated.id,
          photos: updated.photos,
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const visitsController = new VisitsController();
