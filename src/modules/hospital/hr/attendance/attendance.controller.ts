import { Request, Response, NextFunction } from 'express';
import * as service from './attendance.service';

function actorOf(req: Request): string {
  return (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? '';
}

function hospitalOf(req: Request): string {
  return (req as any).hospitalId ?? (req as any).user?.hospitalId ?? '';
}

export async function importPunchesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.importDevicePunches(hospitalId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function processDailyAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.processDailyAttendance(hospitalId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function requestRegularisationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const attendanceId = String(req.params.id);

    const result = await service.requestRegularisation(hospitalId, attendanceId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideRegularisationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const attendanceId = String(req.params.id);

    const result = await service.decideRegularisation(hospitalId, attendanceId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function lockAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.lockAttendanceMonth(hospitalId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function unlockAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.unlockAttendanceMonth(hospitalId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function manualAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.markManualAttendance(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listAttendanceHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listAttendance(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getAttendanceSummaryHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.getAttendanceSummary(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
