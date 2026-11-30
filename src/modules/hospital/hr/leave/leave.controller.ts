import { Request, Response, NextFunction } from 'express';
import * as service from './leave.service';

function actorOf(req: Request): string {
  return (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? '';
}

function hospitalOf(req: Request): string {
  return (req as any).hospitalId ?? (req as any).user?.hospitalId ?? '';
}

export async function getBalancesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const employeeId = String(req.params.employeeId);
    const year = req.query.year ? Number(req.query.year) : undefined;

    const result = await service.getLeaveBalances(hospitalId, employeeId, year);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function applyLeaveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const result = await service.applyLeave(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideLeaveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const leaveId = String(req.params.id);

    const result = await service.decideLeave(hospitalId, leaveId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function cancelLeaveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);
    const leaveId = String(req.params.id);

    const result = await service.cancelLeave(hospitalId, leaveId, actorId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listLeaveHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const result = await service.listLeaveRequests(hospitalId, (req as any).validatedQuery || req.query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getLeaveByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const leaveId = String(req.params.id);

    const result = await service.getLeaveRequestById(hospitalId, leaveId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
