import { Request, Response, NextFunction } from 'express';
import {
  recordDischargeEducation,
  markNursingReadyForDischarge,
  recordLastOffices,
  recordBelongingsHandover,
  recordBodyHandover,
} from './discharge.service';

export async function recordDischargeEducationHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordDischargeEducation(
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

export async function markNursingReadyForDischargeHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await markNursingReadyForDischarge(
      hospitalId,
      encounterId,
      userId,
      userRole,
      req.body,
    );

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordLastOfficesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordLastOffices(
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

export async function recordBelongingsHandoverHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordBelongingsHandover(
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

export async function recordBodyHandoverHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordBodyHandover(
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
