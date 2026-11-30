import { Request, Response, NextFunction } from 'express';
import * as service from './verification.service';

export async function listBills(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { from, to, counter, user, shift, type, verification, flags, page, limit } = req.query as any;

    const result = await service.listBillsForVerification(hospitalId, {
      from,
      to,
      counter,
      user,
      shift,
      type,
      verification,
      flags,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getBillDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.id as string;

    const result = await service.getBillVerificationDetail(hospitalId, billId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function verifyBillHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.verifyBill(hospitalId, billId, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function verifyBatchHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { ids } = req.body;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.verifyBatch(hospitalId, ids, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function flagBillHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.id as string;
    const { reason } = req.body;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.flagBill(hospitalId, billId, reason, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function resolveFlagHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.id as string;
    const { note } = req.body || {};
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.resolveFlag(hospitalId, billId, note, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getBillChecks(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const { date } = req.query as { date?: string };

    const result = await service.runBillAuditChecks(hospitalId, date);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
