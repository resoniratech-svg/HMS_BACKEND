import { Request, Response, NextFunction } from 'express';
import {
  recordDialysisSession,
  getDialysisHistory,
  getDaycareSessions,
  checkInDaycare,
  recordIntraSessionVitals,
  getSessionVitals,
} from './daycare.service';

export async function recordDialysisSessionHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordDialysisSession(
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

export async function getDialysisHistoryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;

    const data = await getDialysisHistory(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getDaycareSessionsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const date = req.query.date as string | undefined;
    const result = await getDaycareSessions(hospitalId, date);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}


export async function checkInDaycareHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';
    const data = await checkInDaycare(hospitalId, req.params.encounterId as string, userId, userRole, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function recordIntraSessionVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';
    const data = await recordIntraSessionVitals(hospitalId, req.params.encounterId as string, userId, userRole, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getSessionVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const data = await getSessionVitals(hospitalId, req.params.encounterId as string);
    res.json({ success: true, total: data.length, data });
  } catch (err) {
    next(err);
  }
}
