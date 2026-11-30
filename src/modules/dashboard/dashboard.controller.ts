import { Request, Response } from 'express';
import { getDashboard } from './dashboard.service';

export const getDashboardController = async (req: Request, res: Response): Promise<void> => {
  try {
    const data = await getDashboard(req.user?.role);
    res.json({ success: true, data });
  } catch (err: unknown) {
    const e = err as { message?: string };
    res.status(500).json({ success: false, code: 'ERROR', message: e.message ?? 'Dashboard error' });
  }
};
