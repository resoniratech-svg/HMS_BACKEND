import { Request, Response, NextFunction } from 'express';
import { getHrSettings, updateHrSettings } from '../common/hrSettings';
import { hospitalOf, actorOf } from '../common/dataScope';
import { audit } from '../../../../utils/audit';

export async function getSettingsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const settings = await getHrSettings(hospitalId);
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
}

export async function updateSettingsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const actorId = actorOf(req);

    const user = (req as any).user;
    if (user.role !== 'hospital_admin' && user.subRole !== 'hr_executive') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'Only Hospital Admin or HR Executive can update HR settings',
      });
    }

    const updated = await updateHrSettings(hospitalId, req.body);

    await audit({
      userId: actorId,
      hospitalId,
      action: 'hr.settings_updated',
      module: 'hr',
      newValues: req.body,
    });

    res.json({ success: true, settings: updated });
  } catch (err) {
    next(err);
  }
}
