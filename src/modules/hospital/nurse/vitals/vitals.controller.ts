import { Request, Response, NextFunction } from 'express';
import { recordVitalsSet, getVitalsHistory, correctVitalReading, getDueVitals } from './vitals.service';

export async function postVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';

    const encounterId = (req.params.encounterId as string) || (req.body.encounterId as string);

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }
    if (!encounterId) {
      res.status(400).json({ success: false, error: 'encounterId is required' });
      return;
    }

    const result = await recordVitalsSet(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;

    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const parse = (v: unknown) => {
      if (typeof v !== 'string' || !v) return undefined;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const from = parse(req.query.from);
    const to = parse(req.query.to);
    if (from === null || to === null) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'from / to must be valid dates' });
      return;
    }

    const result = await getVitalsHistory(hospitalId, encounterId, { from, to });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function correctVitalHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const observationId = (req.params.observationId ?? req.params.id) as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await correctVitalReading(hospitalId, observationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getDueVitalsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const ward = (req.query.ward || req.query.wardId) as string | undefined;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    if (ward !== undefined && !/^[0-9a-f-]{36}$/i.test(ward)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'ward must be a ward id' });
      return;
    }

    const result = await getDueVitals(hospitalId, userId, ward);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}

