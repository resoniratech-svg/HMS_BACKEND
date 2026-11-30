import { Request, Response, NextFunction } from 'express';
import * as rosterService from './roster.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listRosterHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
      dutyDate: req.query.dutyDate as string | undefined,
      periodKey: req.query.periodKey as string | undefined,
      status: req.query.status as string | undefined,
      areaType: req.query.areaType as string | undefined,
      areaId: req.query.areaId as string | undefined,
      roleGroup: req.query.roleGroup as string | undefined,
      employeeId: req.query.employeeId as string | undefined,
      userId: req.query.userId as string | undefined,
      dutyKind: req.query.dutyKind as string | undefined,
      specialityCode: req.query.specialityCode as string | undefined,
      absent: req.query.absent !== undefined ? req.query.absent === 'true' : undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    };
    const result = await rosterService.listRosterShifts(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.createRosterShift(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result.shift, warnings: result.warnings });
  } catch (err) {
    next(err);
  }
}

export async function batchCreateShiftsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.batchCreateRosterShifts(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function replicateRosterHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.replicateRosterPeriod(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const shiftId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.updateRosterShift(hospitalId, shiftId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function deleteShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const shiftId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.deleteRosterShift(hospitalId, shiftId, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function validateShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await rosterService.validateRosterShift(hospitalId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function suggestCandidatesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await rosterService.suggestCandidatesForGap(hospitalId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function publishRosterHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.publishRoster(hospitalId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markAbsentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const shiftId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.markShiftAbsent(hospitalId, shiftId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function replaceShiftHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const shiftId = param(req, 'id');
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.replaceShift(hospitalId, shiftId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestSwapHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.requestShiftSwap(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideSwapHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const approvalId = param(req, 'approvalId');
    const actorId = req.hospitalUser!.sub;
    const result = await rosterService.decideShiftSwap(hospitalId, approvalId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCoverageHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      from: req.query.from as string,
      to: req.query.to as string,
      areaType: req.query.areaType as string | undefined,
      areaId: req.query.areaId as string | undefined,
    };
    const result = await rosterService.getRosterCoverage(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getOnDutyNowHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const speciality = req.query.speciality as string | undefined;
    const result = await rosterService.getOnDutyNow(hospitalId, speciality);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
