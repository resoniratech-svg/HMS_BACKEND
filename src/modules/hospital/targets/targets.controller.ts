import { Request, Response, NextFunction } from 'express';
import * as targetsService from './targets.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function setDoctorTarget(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const doctorId = param(req, 'doctorId') || req.body.doctorId;
    const periodMonth = param(req, 'periodMonth') || req.body.periodMonth;
    const targets = req.body.targets ?? {
      opd_visits_target: req.body.opdVisits ?? req.body.opd_visits_target,
      ipd_admissions_target: req.body.ipdAdmissions ?? req.body.ipd_admissions_target,
      surgeries_target: req.body.surgeries ?? req.body.surgeries_target,
      revenue_target: req.body.revenue ?? req.body.revenue_target,
      incentive_percent: req.body.incentivePercent ?? req.body.incentive_percent,
    };
    const result = await targetsService.setDoctorTarget(hospitalId, { doctorId, periodMonth, targets }, actorId);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listDoctorTargets(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      periodMonth: req.query.periodMonth as string | undefined,
      doctorId: req.query.doctorId as string | undefined,
      departmentId: req.query.departmentId as string | undefined,
    };
    const targets = await targetsService.listDoctorTargets(hospitalId, query);
    res.json({ success: true, data: targets });
  } catch (err) {
    next(err);
  }
}

export async function getDoctorTargetHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await targetsService.getDoctorTargetHistory(hospitalId, param(req, 'doctorId'));
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getTargetRealisation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const doctorId = param(req, 'doctorId') || (req.query.doctorId as string | undefined);
    const periodMonth = param(req, 'periodMonth') || (req.query.periodMonth as string | undefined);
    const result = await targetsService.getTargetRealisation(hospitalId, { periodMonth, doctorId });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
