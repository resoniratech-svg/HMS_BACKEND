import { Request, Response, NextFunction } from 'express';
import * as dischargesService from './discharges.service';
import {
  dischargeTrackerQuerySchema,
  escalateBlockerSchema,
  nudgeDischargeSchema,
  expediteDischargeSchema,
  recordDischargeAbscondedSchema,
  creditDischargeRequestSchema,
} from './discharges.schemas';

export async function getDischargeTracker(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = dischargeTrackerQuerySchema.parse(req.query);

    const data = await dischargesService.getDischargeTracker(hospitalId, query, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function escalateBlocker(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const encounterId = req.params.encounterId as string;
    const input = escalateBlockerSchema.parse(req.body);

    const data = await dischargesService.escalateBlocker(hospitalId, encounterId, input, userId, shiftId);
    res.json({ success: true, message: 'Discharge blocker escalated successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function requestCreditDischarge(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const encounterId = req.params.encounterId as string;
    const input = creditDischargeRequestSchema.parse(req.body);

    const data = await dischargesService.requestCreditDischarge(hospitalId, encounterId, input, userId, shiftId);
    res.json({ success: true, message: 'Credit discharge processed', data });
  } catch (error) {
    next(error);
  }
}

export async function nudgeDischarge(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const encounterId = req.params.encounterId as string;
    const input = nudgeDischargeSchema.parse(req.body);

    const data = await dischargesService.nudgeDischarge(hospitalId, encounterId, input, userId, shiftId);
    res.json({ success: true, message: 'Discharge stage nudged successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function expediteDischarge(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const encounterId = (req.params.encounterId || req.body.encounterId) as string;
    const input = expediteDischargeSchema.parse(req.body);

    const data = await dischargesService.expediteDischarge(hospitalId, encounterId, input, userId, shiftId);
    res.json({ success: true, message: 'Discharge expedited successfully', data });
  } catch (error) {
    next(error);
  }
}

export async function recordDischargeAbsconded(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const shiftId = (req as any).modShift?.id;
    const encounterId = req.params.encounterId as string;
    const input = recordDischargeAbscondedSchema.parse(req.body);

    const data = await dischargesService.recordDischargeAbsconded(hospitalId, encounterId, input, userId, shiftId);
    res.json({ success: true, message: 'Absconded report recorded with police intimation', data });
  } catch (error) {
    next(error);
  }
}
