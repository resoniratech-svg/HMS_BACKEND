import { Request, Response, NextFunction } from 'express';
import * as emergencyService from './emergency.service';

export async function createPreAlert(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = (req as any).user;
    const result = await emergencyService.createPreAlert(hospitalId, req.body, actor);
    res.status(201).json({
      success: true,
      message: 'Emergency pre-alert recorded successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listPreAlerts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const result = await emergencyService.listPreAlerts(hospitalId);
    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function registerEmergencyCase(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = (req as any).user;
    const result = await emergencyService.registerEmergencyCase(hospitalId, req.body, actor);
    res.status(201).json({
      success: true,
      message: 'Emergency patient registered and triaged successfully',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createFastTrackOrders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = (req as any).user;
    const result = await emergencyService.createFastTrackOrders(hospitalId, req.body, actor);
    res.status(201).json({
      success: true,
      message: 'Emergency orders fast-tracked without payment barrier',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMlcIntimation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const encounterId = req.params.encounterId as string;
    const result = await emergencyService.getMlcIntimation(hospitalId, encounterId);
    res.json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
