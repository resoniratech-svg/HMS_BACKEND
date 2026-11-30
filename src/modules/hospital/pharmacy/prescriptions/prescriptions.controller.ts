import { Request, Response, NextFunction } from 'express';
import * as rxService from './prescriptions.service';
import {
  PrescriptionQueueQuerySchema,
  QueryDoctorSchema,
  AnswerQuerySchema,
} from './prescriptions.schemas';

export async function listPrescriptions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = PrescriptionQueueQuerySchema.parse(req.query);

    const result = await rxService.listPrescriptionQueue(hospitalId, query);

    res.json({
      success: true,
      data: result.prescriptions,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function openPrescription(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const prescriptionNo = req.params.prescriptionNo as string;
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
    };

    const lock = await rxService.openPrescriptionForDispensing(hospitalId, prescriptionNo, actor);

    res.json({
      success: lock.success,
      data: lock,
      message: lock.message,
    });
  } catch (err) {
    next(err);
  }
}

export async function releasePrescription(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const prescriptionNo = req.params.prescriptionNo as string;
    const actorId = (req.hospitalUser?.sub ?? req.user?.sub)!;

    const released = rxService.releasePrescriptionLock(hospitalId, prescriptionNo, actorId);

    res.json({
      success: true,
      data: { released },
      message: released ? 'Prescription lock released.' : 'Prescription was not locked by you or was already released.',
    });
  } catch (err) {
    next(err);
  }
}

export async function loadPrescription(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const prescriptionNo = req.params.prescriptionNo as string;
    const storeId = (typeof req.query.storeId === 'string' ? req.query.storeId : undefined) || req.storeId;

    if (!storeId) {
      res.status(400).json({
        success: false,
        message: 'A storeId (pharmacy counter store) is required to suggest batches.',
      });
      return;
    }

    const details = await rxService.loadPrescriptionWithBatchSuggestions(
      hospitalId,
      prescriptionNo,
      storeId
    );

    res.json({
      success: true,
      data: details,
    });
  } catch (err) {
    next(err);
  }
}

export async function queryDoctor(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const orderId = req.params.orderId as string;
    const input = QueryDoctorSchema.parse(req.body);
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
    };

    const order = await rxService.queryDoctor(hospitalId, orderId, input, actor);

    res.json({
      success: true,
      data: order,
      message: 'Prescription clarification query sent to doctor with alert.',
    });
  } catch (err) {
    next(err);
  }
}

export async function answerQuery(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const orderId = req.params.orderId as string;
    const input = AnswerQuerySchema.parse(req.body);
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
    };

    const order = await rxService.answerDoctorQuery(hospitalId, orderId, input, actor);

    res.json({
      success: true,
      data: order,
      message: 'Doctor answered query. Prescription updated.',
    });
  } catch (err) {
    next(err);
  }
}
