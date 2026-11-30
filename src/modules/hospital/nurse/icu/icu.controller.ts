import { Request, Response, NextFunction } from 'express';
import {
  recordIcuChart,
  getIcuFlowSheet,
  recordNicuChart,
  getNicuFlowSheet,
} from './icu.service';

export async function recordIcuChartHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordIcuChart(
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

export async function getIcuFlowSheetHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const hours = req.query.hours ? Number(req.query.hours) : 24;

    const data = await getIcuFlowSheet(hospitalId, encounterId, hours, req.query.date as string | undefined);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function recordNicuChartHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = (req as any).user?.sub;
    const userRole = (req as any).user?.role || 'nurse';

    const result = await recordNicuChart(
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

export async function getNicuFlowSheetHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;

    const data = await getNicuFlowSheet(hospitalId, encounterId, req.query.date as string | undefined);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
