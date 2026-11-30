import { Request, Response, NextFunction } from 'express';
import {
  getEmergencyBoard,
  recordTriageAssessment,
  recordCodeBlueEvent,
  getCodeBlueEvent,
  recordCrashCartInspection,
  getCrashCartInspections,
} from './emergency.service';

export async function getEmergencyBoardHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = req.query.branchId as string | undefined;

    const board = await getEmergencyBoard(hospitalId, branchId);
    res.json({ success: true, data: board });
  } catch (err) {
    next(err);
  }
}

export async function recordTriageAssessmentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordTriageAssessment(
      hospitalId,
      encounterId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordCodeBlueEventHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordCodeBlueEvent(
      hospitalId,
      encounterId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCodeBlueEventHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;

    const data = await getCodeBlueEvent(hospitalId, encounterId);
    if (!data) {
      res.status(404).json({ success: false, message: 'No active or past code blue record found for this encounter' });
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function recordCrashCartInspectionHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordCrashCartInspection(
      hospitalId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCrashCartInspectionsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const area = req.query.area as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

    const inspections = await getCrashCartInspections(hospitalId, area, limit);
    res.json({ success: true, data: inspections });
  } catch (err) {
    next(err);
  }
}
