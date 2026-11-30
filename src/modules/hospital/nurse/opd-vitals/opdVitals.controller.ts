import { Request, Response, NextFunction } from 'express';
import { getOpdVitalsQueue, recordOpdVitals } from './opdVitals.service';

export async function getOpdVitalsQueueHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const { departmentId, doctorId, status, date } = req.query as Record<string, string>;

    const result = await getOpdVitalsQueue(hospitalId, {
      departmentId,
      doctorId,
      status,
      date,
    });

    res.json({
      success: true,
      total: result.length,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function postOpdVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await recordOpdVitals(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
