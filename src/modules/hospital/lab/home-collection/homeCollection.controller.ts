import { Request, Response, NextFunction } from 'express';
import * as homeService from './homeCollection.service';

export async function getHomeCollections(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { date, phlebotomistId, status } = req.query;

    const list = await homeService.listHomeCollections(hospitalId, {
      date: date ? new Date(String(date)) : undefined,
      phlebotomistId: phlebotomistId ? String(phlebotomistId) : undefined,
      status: status ? String(status) : undefined,
    });

    res.json({ success: true, data: list });
  } catch (error) {
    next(error);
  }
}

export async function postBookHomeCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const { patientId, encounterId, orderIds, scheduledAt, address, contactPhone, instructions, fastingRequired } = req.body;

    if (!patientId || !Array.isArray(orderIds) || orderIds.length === 0 || !scheduledAt || !address || !contactPhone) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'patientId, orderIds, scheduledAt, address, and contactPhone are required',
      });
      return;
    }

    const task = await homeService.bookHomeCollection(hospitalId, userId, {
      patientId,
      encounterId,
      orderIds,
      scheduledAt: new Date(scheduledAt),
      address,
      contactPhone,
      instructions,
      fastingRequired,
    });

    res.status(201).json({ success: true, data: task });
  } catch (error) {
    next(error);
  }
}

export async function postAssignPhlebotomist(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const taskId = (req.params.taskId || req.params.id) as string;
    const { phlebotomistId } = req.body;

    if (!phlebotomistId) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'phlebotomistId is required',
      });
      return;
    }

    const updated = await homeService.assignPhlebotomist(hospitalId, userId, taskId, phlebotomistId);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postStartTrip(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const taskId = (req.params.taskId || req.params.id) as string;

    const updated = await homeService.startTrip(hospitalId, userId, taskId);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postRecordCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const taskId = (req.params.taskId || req.params.id) as string;
    const { identity, specimens, notes, paymentCollected } = req.body;

    if (!identity || !Array.isArray(specimens) || specimens.length === 0) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'identity and specimens array are required',
      });
      return;
    }

    const result = await homeService.recordHomeCollection(hospitalId, userId, taskId, {
      identity,
      specimens,
      notes,
      paymentCollected,
    });

    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function postHandoverToLab(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const taskId = (req.params.taskId || req.params.id) as string;
    const { notes } = req.body;

    const result = await homeService.handoverToLab(hospitalId, userId, taskId, notes);
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}
