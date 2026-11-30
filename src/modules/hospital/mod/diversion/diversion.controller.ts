import { Request, Response, NextFunction } from 'express';
import * as diversionService from './diversion.service';
import { declareDiversionSchema, liftDiversionSchema } from './diversion.schemas';

export async function getDiversionStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;

    const data = await diversionService.getDiversionStatus(hospitalId, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function declareDiversion(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = declareDiversionSchema.parse(req.body);

    const data = await diversionService.declareDiversion(hospitalId, input, userId, shiftId, branchId);
    res.json({ success: true, message: 'Ambulance diversion declared successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function liftDiversion(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = liftDiversionSchema.parse(req.body);

    const data = await diversionService.liftDiversion(hospitalId, input, userId, shiftId, branchId);
    res.json({ success: true, message: 'Ambulance diversion lifted successfully', data });
  } catch (error) {
    next(error);
  }
}
