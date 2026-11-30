import { Request, Response } from 'express';
import * as dischargeService from './discharge.service';

export async function postDischargeAdvice(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'doctor';
    const result = await dischargeService.recordDischargeAdvice(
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

export async function getReadiness(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    const result = await dischargeService.getDischargeReadiness(hospitalId, encounterId);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function getSummaryDraft(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    const result = await dischargeService.getDischargeSummaryDraft(hospitalId, encounterId);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postDischargeSummary(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'doctor';
    const result = await dischargeService.recordDischargeSummary(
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
