import { Request, Response, NextFunction } from 'express';
import * as settingsService from './settings.service';

export async function getSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const settings = await settingsService.getItSettings(hospitalId);
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = (req as any).user?.id || (req as any).hospitalUser?.sub;

    const updated = await settingsService.updateItSettings(hospitalId, actorId, req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}
