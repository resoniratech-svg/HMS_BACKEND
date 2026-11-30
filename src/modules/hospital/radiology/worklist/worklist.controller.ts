import { Request, Response, NextFunction } from 'express';
import * as worklistService from './worklist.service';

export async function getWorklist(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { modality, status, priority, ward, from, to, doctor, search } = req.query;

    const worklist = await worklistService.getRadiologyWorklist(hospitalId, {
      modality: modality ? String(modality) : undefined,
      status: status ? String(status) : undefined,
      priority: priority ? String(priority) : undefined,
      ward: ward ? String(ward) : undefined,
      from: from ? String(from) : undefined,
      to: to ? String(to) : undefined,
      doctor: doctor ? String(doctor) : undefined,
      search: search ? String(search) : undefined,
    });

    res.json({ success: true, data: worklist });
  } catch (err) {
    next(err);
  }
}

export async function getStatBoard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const stats = await worklistService.getStatBoard(hospitalId);
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
}

export async function getReportingQueue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { modality, radiologist } = req.query;
    const queue = await worklistService.getReportingQueue(hospitalId, {
      modality: modality ? String(modality) : undefined,
      radiologistId: radiologist ? String(radiologist) : undefined,
    });
    res.json({ success: true, data: queue });
  } catch (err) {
    next(err);
  }
}

export async function getOrderRadiologyView(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const orderId = String(req.params.id);
    const orderView = await worklistService.getOrderRadiologyView(hospitalId, orderId);
    res.json({ success: true, data: orderView });
  } catch (err) {
    next(err);
  }
}

export async function postCancelOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub ?? 'system';
    const orderId = String(req.params.id);
    const { reason } = req.body;
    const result = await worklistService.cancelRadiologyOrder(hospitalId, userId, orderId, reason || 'Cancelled by user');
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
