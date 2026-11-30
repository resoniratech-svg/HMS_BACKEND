import { Request, Response, NextFunction } from 'express';
import { updateMarketingSettingsSchema } from './settings.schema';
import * as settingsService from './settings.service';

export async function getSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const data = await settingsService.getMarketingSettings(hospitalId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.user as any)?.userId ?? req.user?.sub;
    const userRole = (req.user as any)?.role;

    const parsed = updateMarketingSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues.map((i) => i.message).join(', '),
        },
      });
      return;
    }

    const data = await settingsService.updateMarketingSettings(hospitalId, parsed.data, userId, userRole);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
