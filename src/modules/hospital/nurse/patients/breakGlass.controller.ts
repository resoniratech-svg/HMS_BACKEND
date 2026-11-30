import { Request, Response, NextFunction } from 'express';
import { requestNurseBreakGlassAccess } from './breakGlass.service';

export async function postNurseBreakGlass(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const patientId = req.params.id || req.body?.patientId;
    const reason = req.body?.reason;

    const grant = await requestNurseBreakGlassAccess(hospitalId, userId, patientId, reason);

    res.status(201).json({
      success: true,
      message: 'Emergency 4-hour break-glass access granted.',
      data: grant,
    });
  } catch (err) {
    next(err);
  }
}
