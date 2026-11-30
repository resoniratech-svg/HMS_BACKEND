import { Request, Response, NextFunction } from 'express';
import * as bedsService from './beds.service';
import {
  bedBoardQuerySchema,
  tempReleaseBedSchema,
  expediteCleaningSchema,
  releaseReservedBedSchema,
  declareCrisisSchema,
} from './beds.schemas';

export async function getBedBoard(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = bedBoardQuerySchema.parse(req.query);

    const data = await bedsService.getBedBoard(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function getBedCrisis(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;

    const data = await bedsService.getBedCrisis(hospitalId, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function tempReleaseBed(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const bedId = req.params.bedId as string;
    const input = tempReleaseBedSchema.parse(req.body);

    const data = await bedsService.tempReleaseBed(hospitalId, bedId, input, userId, shiftId);
    res.json({ success: true, message: 'Bed temporarily released successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function expediteCleaning(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = expediteCleaningSchema.parse({
      ...req.body,
      bedId: req.body?.bedId || req.params?.bedId,
    });

    const data = await bedsService.expediteCleaning(hospitalId, input, userId, shiftId);
    res.json({ success: true, message: 'Bed cleaning expedited successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function releaseReservedBed(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const bedId = (req.params.bedId || req.body.bedId) as string;
    const input = releaseReservedBedSchema.parse(req.body);

    const data = await bedsService.releaseReservedBed(hospitalId, bedId, input, userId, shiftId);
    res.json({ success: true, message: 'Reserved bed released successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function declareCrisis(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = declareCrisisSchema.parse(req.body);

    const data = await bedsService.declareCrisis(hospitalId, input, userId, shiftId, branchId);
    res.json({ success: true, message: 'Bed crisis mode declared successfully', data });
  } catch (error) {
    next(error);
  }
}
