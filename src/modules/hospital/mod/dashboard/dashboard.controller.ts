import { Request, Response, NextFunction } from 'express';
import { getModDashboard, getModUpdates } from './dashboard.service';

export async function getDashboardController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req.query.branchId as string) || req.branchId || null;
    const result = await getModDashboard(hospitalId, branchId, (req as any).modShift);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getUpdatesController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req.query.branchId as string) || req.branchId || null;
    const result = await getModUpdates(
      hospitalId,
      branchId,
      (req as any).modShift,
      req.query.since as string | undefined,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
