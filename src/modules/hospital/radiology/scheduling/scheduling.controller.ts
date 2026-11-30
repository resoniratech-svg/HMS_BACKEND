import { Request, Response, NextFunction } from 'express';
import * as schedulingService from './scheduling.service';

export async function createStudy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const study = await schedulingService.createStudy(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: study });
  } catch (err) {
    next(err);
  }
}

export async function getStudy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = String(req.params.id);
    const study = await schedulingService.getStudyById(hospitalId, id);
    res.json({ success: true, data: study });
  } catch (err) {
    next(err);
  }
}

export async function getAvailableSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id ? String(req.params.id) : (req.query.study_id ? String(req.query.study_id) : '');
    const { date, room_id, roomId, machine, machine_code } = req.query;

    const dateStr = date ? String(date) : new Date().toISOString().split('T')[0];
    const targetRoomId = (room_id || roomId) ? String(room_id || roomId) : undefined;
    const targetMachine = (machine || machine_code) ? String(machine || machine_code) : undefined;

    const slots = await schedulingService.computeAvailableSlots(
      hospitalId,
      id,
      dateStr,
      targetRoomId,
      targetMachine,
    );

    res.json({ success: true, data: slots });
  } catch (err) {
    next(err);
  }
}

export async function scheduleStudy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const scheduled = await schedulingService.scheduleStudy(hospitalId, userId, id, req.body);
    res.json({ success: true, data: scheduled });
  } catch (err) {
    next(err);
  }
}

export async function rescheduleStudy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const rescheduled = await schedulingService.rescheduleStudy(hospitalId, userId, id, req.body);
    res.json({ success: true, data: rescheduled });
  } catch (err) {
    next(err);
  }
}

export async function cancelStudy(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const { reason } = req.body;
    const result = await schedulingService.cancelStudy(hospitalId, userId, id, reason || 'Cancelled by staff');
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postNoShow(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const { reason } = req.body;
    const result = await schedulingService.markNoShow(hospitalId, userId, id, reason);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postWalkIn(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id || req.body?.study_id || req.body?.studyId || req.body?.id || '');

    if (!id && req.body?.order_ids) {
      const study = await schedulingService.createStudy(hospitalId, userId, { ...req.body, walk_in: true });
      res.status(201).json({ success: true, data: study });
      return;
    }

    if (!id) {
      const error: any = new Error('Study ID or order_ids is required for walk-in');
      error.status = 400;
      error.code = 'STUDY_ID_REQUIRED';
      throw error;
    }

    const study = await schedulingService.setStudyWalkIn(hospitalId, userId, id);
    res.json({ success: true, data: study });
  } catch (err) {
    next(err);
  }
}

export async function sendPreparation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const id = String(req.params.id);
    const result = await schedulingService.sendPreparationInstructions(hospitalId, userId, id, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
