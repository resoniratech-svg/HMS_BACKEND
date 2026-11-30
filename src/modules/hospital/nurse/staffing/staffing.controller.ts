import { Request, Response, NextFunction } from 'express';
import * as staffingService from './staffing.service';

export async function getStaffingHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const wardId = req.query.ward as string | undefined;
    const dateStr = req.query.date as string | undefined;

    const result = await staffingService.getStaffing(hospitalId, wardId, dateStr);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createAssignmentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await staffingService.createAssignment(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function updateAssignmentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const assignmentId = String(req.params.id);
    const result = await staffingService.updateAssignment(hospitalId, assignmentId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function endAssignmentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const assignmentId = String(req.params.id);
    const result = await staffingService.endAssignment(hospitalId, assignmentId, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createBreakCoverHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await staffingService.createBreakCover(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markAbsentHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await staffingService.markNurseAbsent(hospitalId, userId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
