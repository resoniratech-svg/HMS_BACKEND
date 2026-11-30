import { Request, Response, NextFunction } from 'express';
import * as shiftService from './shift.service';
import {
  startShiftSchema,
  appointActingModSchema,
  openRestrictedPatientSchema,
  listShiftsQuerySchema,
} from './shift.schemas';
import { openRestrictedPatient } from '../middleware/operationalAccess';

export async function getCurrentShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = req.branchId ?? req.hospitalUser?.branchId ?? null;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;

    const data = await shiftService.getCurrentShift(hospitalId, branchId, userId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function startShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = startShiftSchema.parse(req.body);

    const shift = await shiftService.startShift(hospitalId, userId, input);
    res.json({ success: true, data: shift, message: 'Shift started successfully' });
  } catch (error) {
    next(error);
  }
}

export async function appointActingModHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const input = appointActingModSchema.parse(req.body);

    const shift = await shiftService.appointActingMod(hospitalId, actorId, input);
    res.status(201).json({ success: true, data: shift, message: 'Acting MOD appointed successfully' });
  } catch (error) {
    next(error);
  }
}

export async function listShiftsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = listShiftsQuerySchema.parse(req.query);

    const result = await shiftService.listShifts(hospitalId, query);
    res.json({ success: true, data: result.items, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
}

export async function getShiftByIdHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;

    const shift = await shiftService.getShiftById(hospitalId, id);
    res.json({ success: true, data: shift });
  } catch (error) {
    next(error);
  }
}

export async function openRestrictedPatientHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const id = req.params.id as string;
    const input = openRestrictedPatientSchema.parse(req.body);
    const modShiftId = req.modShift?.id ?? null;

    const result = await openRestrictedPatient(hospitalId, userId, id, input.reason, modShiftId);
    res.json({ success: true, data: result, message: 'Break-glass operational access granted' });
  } catch (error) {
    next(error);
  }
}
