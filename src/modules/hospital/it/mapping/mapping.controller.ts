import { Request, Response, NextFunction } from 'express';
import { MappingService } from './mapping.service';
import {
  UpdatePlaceMappingSchema,
  CopyMappingSchema,
  TestPrintSchema,
  ResolveMappingQuerySchema,
} from './mapping.schemas';

export class MappingController {
  static async listPlaces(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const type = req.query.type as string;
      const branchId = (req.query.branchId as string) || (req as any).branchId || (req.user as any)?.branchId;
      const data = await MappingService.listPlacesWithMapping(hospitalId, type, branchId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async getPlaceMapping(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const data = await MappingService.getPlaceMapping(hospitalId, req.params.locationId as string);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async updatePlaceMapping(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = UpdatePlaceMappingSchema.parse(req.body);
      const data = await MappingService.updatePlaceMapping(hospitalId, req.params.locationId as string, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async copyMapping(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actorId = (req as any).user?.id ?? (req as any).hospitalUser?.sub;
      const body = CopyMappingSchema.parse(req.body);
      const data = await MappingService.copyMapping(hospitalId, body, actorId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async testPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const actor = {
        id: (req as any).user?.id ?? (req as any).hospitalUser?.sub,
        name: (req as any).user?.name ?? (req as any).hospitalUser?.name,
        role: (req as any).user?.role ?? (req as any).hospitalUser?.role,
      };
      const body = TestPrintSchema.parse(req.body);
      const data = await MappingService.testPrint(hospitalId, req.params.locationId as string, body.printType, actor);

      if (req.query.format === 'pdf' || req.headers.accept === 'application/pdf') {
        const buffer = Buffer.from(data.pdfBase64, 'base64');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="test-page.pdf"');
        res.send(buffer);
        return;
      }

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  static async resolve(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
      const query = ResolveMappingQuerySchema.parse(req.query);
      const data = await MappingService.resolve(hospitalId, query.locationId, query.printType);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}
