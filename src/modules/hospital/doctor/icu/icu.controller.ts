import { Request, Response } from 'express';
import * as icuService from './icu.service';

export async function postIcuDailyAssessment(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'intensivist';
    const result = await icuService.recordIcuDailyNote(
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

export async function postDeviceTracking(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await icuService.logDeviceTracking(hospitalId, userId, req.body);
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postTitration(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await icuService.logTitrationRecord(hospitalId, userId, req.body);
    return res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}

export async function postDeliveryNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'obstetrician';
    const result = await icuService.recordDeliveryNote(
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

export async function postNewbornExam(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'neonatologist';
    const result = await icuService.recordNewbornExam(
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
