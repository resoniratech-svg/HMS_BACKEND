import { Request, Response, NextFunction } from 'express';
import * as worklistService from './worklist.service';

export async function getWorklist(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { section, status, priority, ward, doctorId, from, to, q, search } = req.query;

    const orders = await worklistService.listWorklistOrders(hospitalId, {
      section: section ? String(section) : undefined,
      status: status ? String(status) : undefined,
      priority: priority ? String(priority) : undefined,
      ward: ward ? String(ward) : undefined,
      orderingDoctorId: doctorId ? String(doctorId) : undefined,
      from: from ? new Date(String(from)) : undefined,
      to: to ? new Date(String(to)) : undefined,
      query: (q || search) ? String(q || search) : undefined,
    });

    res.json({ success: true, data: orders });
  } catch (error) {
    next(error);
  }
}

export async function getStatBoard(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const board = await worklistService.getStatBoard(hospitalId);
    res.json({ success: true, data: board });
  } catch (error) {
    next(error);
  }
}

export async function getOrderDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const orderId = req.params.id as string;
    const details = await worklistService.getOrderLabView(hospitalId, orderId);
    res.json({ success: true, data: details });
  } catch (error) {
    next(error);
  }
}

export async function postCancelOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const { reason } = req.body;

    if (!reason) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Cancellation reason is required' });
      return;
    }

    const cancelled = await worklistService.cancelLabOrder(hospitalId, userId, orderId, reason);
    res.json({ success: true, data: cancelled });
  } catch (error) {
    next(error);
  }
}
