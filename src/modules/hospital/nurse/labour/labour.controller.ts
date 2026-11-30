import { Request, Response, NextFunction } from 'express';
import {
  recordPartographEntry,
  recordDelivery,
  getPartographTimeline,
  recordPostnatalEntry,
} from './labour.service';

export async function recordPartographEntryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordPartographEntry(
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

export async function recordDeliveryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordDelivery(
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

export async function getPartographTimelineHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;

    const data = await getPartographTimeline(hospitalId, encounterId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function registerNewbornHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  return recordDeliveryHandler(req, res, next);
}

export async function recordPostnatalEntryHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';
    const data = await recordPostnatalEntry(hospitalId, req.params.encounterId as string, userId, userRole, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

