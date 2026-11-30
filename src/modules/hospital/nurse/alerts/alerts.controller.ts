import { Request, Response, NextFunction } from 'express';
import * as alertsService from './alerts.service';

export async function getNurseAlertsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = (req as any).user!;
    const status = req.query.status as string | undefined;
    const result = await alertsService.getNurseAlerts(user.hospitalId, user.sub, status);
    res.status(200).json({ success: true, total: result.length, data: result });
  } catch (err) {
    next(err);
  }
}

export async function acknowledgeAlertHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = (req as any).user!;
    const alertId = req.params.alertId as string;
    const { actionNote } = req.body;
    const result = await alertsService.acknowledgeAlert(user.hospitalId, user.sub, alertId, actionNote);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function escalatePatientHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = (req as any).user!;
    const encounterId = req.params.encounterId as string;
    const result = await alertsService.escalatePatient(user.hospitalId, user.sub, encounterId, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function escalationResponseHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = (req as any).user!;
    const result = await alertsService.recordEscalationResponse(
      user.hospitalId,
      user.sub,
      req.params.encounterId as string,
      req.params.alertId as string,
      req.body,
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
