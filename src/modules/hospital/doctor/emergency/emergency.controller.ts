import { Request, Response } from 'express';
import * as emService from './emergency.service';

export async function getEmergencyBoard(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const board = await emService.getEmergencyBoard(hospitalId);
    res.json({ success: true, data: board });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postTakePatient(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const encounterId = req.params.encounterId as string;
    const updated = await emService.takeEmergencyPatient(hospitalId, encounterId, userId);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Emergency encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postDisposition(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const userRole = (req as any).user?.role || 'emergency_doctor';
    const encounterId = req.params.encounterId as string;
    const result = await emService.recordEmergencyDisposition(
      hospitalId,
      encounterId,
      userId,
      userRole,
      req.body,
    );
    res.json({ success: true, data: result });
  } catch (error: any) {
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Emergency encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}
