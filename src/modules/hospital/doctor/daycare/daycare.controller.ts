import { Request, Response } from 'express';
import * as daycareService from './daycare.service';

export async function postDaycarePlan(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'doctor';
    const result = await daycareService.recordDaycarePlan(
      hospitalId,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postProcedureNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'doctor';
    const result = await daycareService.recordProcedureNote(
      hospitalId,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postDaycareDischargeAssessment(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'doctor';
    const result = await daycareService.recordDaycareDischargeAssessment(
      hospitalId,
      userId,
      userRole,
      req.body,
    );
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}
