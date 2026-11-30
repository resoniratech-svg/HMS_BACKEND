import { Request, Response, NextFunction } from 'express';
import { getNurseDashboard } from './dashboard.service';

export async function getNurseDashboardHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const wardId = (req.query.ward ?? req.query.wardId) as string | undefined;
    const viewerId = req.hospitalUser?.sub ?? req.user?.sub;

    const dashboard = await getNurseDashboard(hospitalId, wardId, viewerId);
    res.json({ success: true, data: dashboard });
  } catch (err) {
    next(err);
  }
}
