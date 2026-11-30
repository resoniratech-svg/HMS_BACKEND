import { Request, Response, NextFunction } from 'express';
import * as oncallService from './oncall.service';

export async function listOnCallHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      speciality: req.query.speciality as string | undefined,
      dutyKind: req.query.dutyKind as any,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
      dutyDate: req.query.dutyDate as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 50,
    };
    const result = await oncallService.listOnCallShifts(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createOnCallHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await oncallService.createOnCallShift(hospitalId, actorId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getOnCallNowHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const speciality = req.query.speciality as string;
    const result = await oncallService.getOnCallNow(hospitalId, speciality);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
