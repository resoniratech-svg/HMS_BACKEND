import { Request, Response, NextFunction } from 'express';
import { recordInfusionEvent, getInfusions } from './infusions.service';

export async function postInfusionHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    // /encounters/:id/infusions/:orderId/event: the order comes from the path
    const body = req.params.orderId ? { ...req.body, medicationOrderId: req.params.orderId as string } : req.body;
    const result = await recordInfusionEvent(hospitalId, encounterId, userId, userRole, body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getInfusionsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;

    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await getInfusions(hospitalId, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
