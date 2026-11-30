import { Request, Response, NextFunction } from 'express';
import { getNurseRealtimeUpdates } from './updates.service';

export async function getNurseRealtimeUpdatesHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const sinceParam = req.query.since as string | undefined;
    const sinceDate = sinceParam ? new Date(sinceParam) : undefined;

    const viewerId = req.hospitalUser?.sub ?? req.user?.sub;
    const updates = await getNurseRealtimeUpdates(hospitalId, sinceDate, viewerId);
    res.json({ success: true, data: updates });
  } catch (err) {
    next(err);
  }
}
