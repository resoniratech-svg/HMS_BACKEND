import { Request, Response } from 'express';
import * as dashboardService from './dashboard.service';

export async function getDashboard(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await dashboardService.getDoctorDashboard(hospitalId, userId);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(400).json({ error: error.message });
  }
}
