import { Request, Response, NextFunction } from 'express';
import { hospitalOf } from '../common/dataScope';
import { getDashboardSummary } from './dashboard.service';

export async function getDashboardSummaryHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const branchId = req.query.branchId as string | undefined;
    const summary = await getDashboardSummary(hospitalId, branchId);
    res.json({ success: true, summary });
  } catch (err) {
    next(err);
  }
}
