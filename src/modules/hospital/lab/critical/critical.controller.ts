import { Request, Response, NextFunction } from 'express';
import * as criticalService from './critical.service';

export async function getCriticalList(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = req.query.status as string | undefined;
    const list = await criticalService.listCriticalValues(hospitalId, status);
    res.json({ success: true, data: list });
  } catch (error) {
    next(error);
  }
}

export async function postCriticalCall(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;
    const informedName = req.body.informedName || req.body.calledTo;
    const informedRole = req.body.informedRole || (req.body.calledTo ? 'clinician' : undefined);
    const informedUserId = req.body.informedUserId;
    const contactNumber = req.body.contactNumber ? ` Tel: ${req.body.contactNumber}` : '';
    const note = (req.body.note || req.body.notes || req.body.comment || req.body.remarks || '') + contactNumber;
    const readBackConfirmed = req.body.readBackConfirmed !== undefined
      ? Boolean(req.body.readBackConfirmed === true || req.body.readBackConfirmed === 'true')
      : undefined;

    if (!informedName || !informedRole || readBackConfirmed === undefined) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'informedName (or calledTo), informedRole, and readBackConfirmed are required',
      });
      return;
    }

    const logged = await criticalService.logCriticalCall(hospitalId, userId, reportId, {
      informedName,
      informedRole,
      readBackConfirmed,
      note,
      informedUserId,
    });
    res.status(201).json({ success: true, data: logged });
  } catch (error) {
    next(error);
  }
}

export async function postCriticalAck(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const targetId = req.params.id as string;
    const { note } = req.body;

    const acknowledged = await criticalService.acknowledgeCriticalValue(hospitalId, userId, targetId, note);
    res.json({ success: true, data: acknowledged });
  } catch (error) {
    next(error);
  }
}

export async function postReAlert(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const targetId = req.params.id as string;
    const { note } = req.body;

    const result = await criticalService.reAlertCriticalValue(hospitalId, userId, targetId, note);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postEscalate(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const targetId = req.params.id as string;
    const { reason } = req.body;

    const result = await criticalService.escalateCriticalValue(hospitalId, userId, targetId, reason);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
