import { Request, Response, NextFunction } from 'express';
import * as escalationsService from './escalations.service';

export async function listEscalationsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await escalationsService.listEscalations(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getEscalationDetailsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.getEscalationDetails(hospitalId, alertId);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function acknowledgeEscalationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.acknowledgeEscalation(
      hospitalId,
      alertId,
      { id: userId, name: (req.user as any)?.name },
      (req as any).modShift,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function recordCallForEscalationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.recordCallForEscalation(
      hospitalId,
      alertId,
      req.body,
      { id: userId, name: (req.user as any)?.name },
      (req as any).modShift,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function assignEscalationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.assignEscalation(
      hospitalId,
      alertId,
      req.body,
      { id: userId, name: (req.user as any)?.name },
      (req as any).modShift,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function actionEscalationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.actionEscalation(
      hospitalId,
      alertId,
      req.body,
      { id: userId, name: (req.user as any)?.name },
      (req as any).modShift,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function closeEscalationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const alertId = req.params.alertId as string;
    const result = await escalationsService.closeEscalation(
      hospitalId,
      alertId,
      req.body,
      { id: userId, name: (req.user as any)?.name },
      (req as any).modShift,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
