import { Request, Response, NextFunction } from 'express';
import * as service from './observations.service';

export async function postObservations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = (req.hospitalUser as any)?.roleCode || (req.user as any)?.role || 'doctor';

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await service.createObservationSet(hospitalId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postCorrectObservation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = (req.hospitalUser as any)?.roleCode || (req.user as any)?.role || 'doctor';
    const observationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await service.correctObservation(hospitalId, observationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    if (err.message === 'OBSERVATION_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Observation not found' });
      return;
    }
    if (err.message === 'OBSERVATION_ALREADY_CORRECTED') {
      res.status(400).json({ success: false, code: 'ALREADY_CORRECTED', message: 'Observation has already been corrected' });
      return;
    }
    next(err);
  }
}

export async function getObservations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const { patientId, encounterId, setId, obsType, from, to, limit } = req.query;

    const data = await service.listObservations(hospitalId, {
      patientId: typeof patientId === 'string' ? patientId : undefined,
      encounterId: typeof encounterId === 'string' ? encounterId : undefined,
      setId: typeof setId === 'string' ? setId : undefined,
      obsType: typeof obsType === 'string' ? obsType : undefined,
      from: typeof from === 'string' ? new Date(from) : undefined,
      to: typeof to === 'string' ? new Date(to) : undefined,
      limit: limit ? parseInt(String(limit), 10) : undefined,
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
