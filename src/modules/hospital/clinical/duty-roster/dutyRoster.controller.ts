import { Request, Response, NextFunction } from 'express';
import * as service from './dutyRoster.service';

export async function createDutyRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const entry = await service.createDutyRosterEntry(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: entry });
  } catch (err) {
    next(err);
  }
}

export async function listDutyRoster(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const entries = await service.listDutyRoster(hospitalId, {
      date: req.query.date as string,
      roleGroup: req.query.roleGroup as string,
      wardId: req.query.wardId as string,
      userId: req.query.userId as string,
    });
    res.json({ success: true, data: entries });
  } catch (err) {
    next(err);
  }
}

export async function getCurrentDuty(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const current = await service.getCurrentDoctorDuty(hospitalId, userId);
    res.json({ success: true, data: current });
  } catch (err) {
    next(err);
  }
}
