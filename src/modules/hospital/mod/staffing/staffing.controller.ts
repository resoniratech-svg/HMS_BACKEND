import { Request, Response, NextFunction } from 'express';
import * as staffingService from './staffing.service';
import {
  onDutyQuerySchema,
  recordAbsenceSchema,
  callInReplacementSchema,
  temporaryMoveSchema,
} from './staffing.schemas';

export async function getStaffOnDutyNow(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = onDutyQuerySchema.parse(req.query);

    const data = await staffingService.getStaffOnDutyNow(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function recordStaffAbsence(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = recordAbsenceSchema.parse(req.body);

    const data = await staffingService.recordStaffAbsence(hospitalId, input, userId, shiftId);
    res.json({ success: true, message: 'Staff absence recorded successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function callInReplacement(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = callInReplacementSchema.parse(req.body);

    const data = await staffingService.callInReplacement(hospitalId, input, userId, shiftId);
    res.json({ success: true, message: 'Replacement called in successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function temporaryMoveStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const input = temporaryMoveSchema.parse(req.body);

    const data = await staffingService.temporaryMoveStaff(hospitalId, input, userId, shiftId);
    res.json({ success: true, message: 'Temporary staff move completed successfully', data });
  } catch (error) {
    next(error);
  }
}
