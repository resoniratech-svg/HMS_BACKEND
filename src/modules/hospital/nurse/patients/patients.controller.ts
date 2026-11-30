import { Request, Response, NextFunction } from 'express';
import * as patientsService from './patients.service';

export async function getMyPatientsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const data = await patientsService.getMyPatients(hospitalId, userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getNursingWorkspaceHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = String(req.params.encounterId || req.params.id);
    const data = await patientsService.getNursingWorkspace(hospitalId, encounterId, userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getEncounterTimelineHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = String(req.params.id);
    const since = req.query.since as string | undefined;

    const data = await patientsService.getEncounterTimeline(hospitalId, encounterId, since);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function postEncounterViewedHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = String(req.params.id);
    const data = await patientsService.recordEncounterViewed(hospitalId, encounterId, userId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
