import { Request, Response, NextFunction } from 'express';
import * as marService from './mar.service';
import * as cdService from './controlledDrugs.service';
import * as btService from './transfusions.service';
import * as voService from './verbalOrders.service';

// ─── MAR Endpoints ──────────────────────────────────────────────────────────

export async function getMarChartHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.getPatientMarChart(hospitalId, encounterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function generateScheduleHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const encounterId = req.params.encounterId as string;
    const windowHours = req.body?.windowHours ? Number(req.body.windowHours) : 24;

    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.generateSchedulesForEncounter(hospitalId, encounterId, windowHours);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postAdministerDoseHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.administerDose(hospitalId, administrationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postNotGivenHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.markDoseNotGiven(hospitalId, administrationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postAdministerPrnHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.administerPrn(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postPrnEffectHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.recordPrnEffectiveness(hospitalId, administrationId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postAdministerStatHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.administerStat(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postCorrectAdministrationHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await marService.correctAdministration(hospitalId, administrationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

function actor(req: Request, res: Response) {
  const hospitalId = req.hospitalId ?? req.user?.hospitalId;
  const userId = req.hospitalUser?.sub ?? req.user?.sub;
  const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
  if (!hospitalId || !userId) {
    res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
    return null;
  }
  return { hospitalId, userId, userRole };
}

export async function postHoldDoseHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const a = actor(req, res);
    if (!a) return;
    const result = await marService.holdDose(a.hospitalId, req.params.administrationId as string, a.userId, a.userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postAcknowledgeChangeHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const a = actor(req, res);
    if (!a) return;
    const result = await marService.acknowledgeScheduleChange(a.hospitalId, req.params.administrationId as string, a.userId, req.body?.note);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postAwaitingPharmacyHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const a = actor(req, res);
    if (!a) return;
    const result = await marService.markAwaitingPharmacy(a.hospitalId, req.params.administrationId as string, a.userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getMedicationRoundHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const a = actor(req, res);
    if (!a) return;
    const { from, to } = req.query as Record<string, string | undefined>;
    const result = await marService.getMedicationRound(a.hospitalId, a.userId, from, to);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Controlled Drugs Endpoints ─────────────────────────────────────────────

export async function getControlledDrugRegisterHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const wardId = (req.params.wardId || req.query.ward || req.query.wardId) as string;
    const { shiftDate, shiftName, shift } = req.query as Record<string, string>;

    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    if (!wardId || !/^[0-9a-f-]{36}$/i.test(wardId)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'ward must be a ward id' });
      return;
    }

    const result = await cdService.getWardControlledDrugRegister(hospitalId, wardId, shiftDate, shiftName || shift);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postControlledDrugCountHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await cdService.recordControlledDrugCount(hospitalId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postControlledDrugCloseHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await cdService.closeControlledDrugRegister(hospitalId, req.params.id as string, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postControlledDrugEntryHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const registerId = (req.params.id || req.params.registerId) as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await cdService.addControlledDrugEntry(hospitalId, registerId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}


// ─── Blood Transfusion Endpoints ────────────────────────────────────────────

export async function postStartTransfusionHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const encounterId = req.params.encounterId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await btService.startBloodTransfusion(hospitalId, encounterId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postTransfusionReactionCheckHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await btService.recordTransfusionReactionCheck(hospitalId, administrationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postCompleteTransfusionHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';
    const administrationId = req.params.administrationId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await btService.completeBloodTransfusion(hospitalId, administrationId, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function patchTransfusionHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const userRole = req.hospitalUser?.role ?? req.user?.role ?? 'nurse';

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await btService.updateTransfusion(hospitalId, req.params.administrationId as string, userId, userRole, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

// ─── Verbal Orders Endpoints ────────────────────────────────────────────────

export async function postRecordVerbalOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const encounterId = req.params.encounterId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await voService.recordVerbalOrder(hospitalId, encounterId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function postCosignVerbalOrderHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const orderId = req.params.orderId as string;

    if (!hospitalId || !userId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await voService.doctorCosignVerbalOrder(hospitalId, orderId, userId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPendingVerbalOrdersHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;
    const doctorId = req.query.doctorId as string | undefined;

    if (!hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    const result = await voService.getPendingVerbalOrders(hospitalId, doctorId);
    res.json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}
