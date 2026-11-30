import { Request, Response, NextFunction } from 'express';
import * as admissionsService from './admissions.service';

export async function getIncomingHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const wardId = req.query.ward as string | undefined;
    const data = await admissionsService.getIncomingAdmissions(hospitalId, wardId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function receiveBedHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const bedId = String(req.params.bedId);
    const result = await admissionsService.receivePatientInBed(hospitalId, bedId, userId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function transferHandoverHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = String(req.params.id);
    const result = await admissionsService.createTransferHandover(hospitalId, encounterId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getIncomingTransfersHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const wardId = req.query.ward as string | undefined;
    const data = await admissionsService.getIncomingTransfers(hospitalId, wardId);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function acceptTransferHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const encounterId = String(req.params.id);
    const result = await admissionsService.acceptTransfer(hospitalId, encounterId, userId, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
