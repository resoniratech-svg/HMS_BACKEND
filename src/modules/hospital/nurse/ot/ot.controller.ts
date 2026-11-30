import { Request, Response, NextFunction } from 'express';
import {
  recordPreOpChecklist,
  recordWhoSafetyChecklist,
  recordOtCounts,
  logImplantsAndTimes,
  recordPacuRecoveryAssessment,
  getTodaySurgeries,
  recordOtConsumables,
  recordRecoveryHandover,
} from './ot.service';

export async function recordPreOpChecklistHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const surgeryId = req.params.surgeryId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordPreOpChecklist(
      hospitalId,
      surgeryId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordWhoSafetyChecklistHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const surgeryId = req.params.surgeryId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordWhoSafetyChecklist(
      hospitalId,
      surgeryId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordOtCountsHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const surgeryId = req.params.surgeryId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordOtCounts(
      hospitalId,
      surgeryId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function logImplantsAndTimesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const surgeryId = req.params.surgeryId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await logImplantsAndTimes(
      hospitalId,
      surgeryId,
      userId,
      userRole,
      req.body,
    );

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPacuRecoveryAssessmentHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const surgeryId = req.params.surgeryId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordPacuRecoveryAssessment(
      hospitalId,
      surgeryId,
      userId,
      userRole,
      req.body,
    );

    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordSignInHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  req.body.phase = 'sign_in';
  return recordWhoSafetyChecklistHandler(req, res, next);
}

export async function recordTimeOutHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  req.body.phase = 'time_out';
  return recordWhoSafetyChecklistHandler(req, res, next);
}

export async function recordSignOutHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  req.body.phase = 'sign_out';
  return recordWhoSafetyChecklistHandler(req, res, next);
}

export async function getTodaySurgeriesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const roomId = req.query.room as string | undefined;
    const result = await getTodaySurgeries(hospitalId, roomId);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}


export async function recordOtConsumablesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const result = await recordOtConsumables(hospitalId, req.params.surgeryId as string, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordRecoveryHandoverHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';
    const result = await recordRecoveryHandover(hospitalId, req.params.surgeryId as string, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
