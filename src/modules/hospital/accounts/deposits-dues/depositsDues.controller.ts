import { Request, Response, NextFunction } from 'express';
import * as service from './depositsDues.service';

function getActorContext(req: Request): service.ActorContext {
  const user = (req.hospitalUser || req.user) as any;
  return {
    sub: user?.sub || '',
    role: user?.role || '',
    subRole: user?.subRole,
    branchId: user?.branchId || null,
  };
}

export async function listDeposits(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listDeposits(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getLowDepositsAlert(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.getLowDepositsAlert(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listRefundRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listRefundRequests(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideRefundRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = getActorContext(req);
    const approvalId = req.params.approvalId as string;
    const result = await service.decideRefundRequest(hospitalId, approvalId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markRefundBankPaid(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const paymentId = req.params.paymentId as string;
    const result = await service.markRefundBankPaid(hospitalId, paymentId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listCreditRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listCreditRequests(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function decideCreditRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = getActorContext(req);
    const approvalId = req.params.approvalId as string;
    const result = await service.decideCreditRequest(hospitalId, approvalId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listPatientDues(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listPatientDues(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function sendDueReminder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const billId = req.params.billId as string;
    const result = await service.sendDueReminder(hospitalId, billId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function generateDuePaymentLink(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.billId as string;
    const result = await service.generateDuePaymentLink(hospitalId, billId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function requestDueWriteOff(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = getActorContext(req);
    const billId = req.params.billId as string;
    const result = await service.requestDueWriteOff(hospitalId, billId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listCheques(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const result = await service.listCheques(hospitalId, req.query as any);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function depositCheque(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const bankItemId = req.params.bankItemId as string;
    const result = await service.depositCheque(hospitalId, bankItemId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function clearCheque(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const bankItemId = req.params.bankItemId as string;
    const result = await service.clearCheque(hospitalId, bankItemId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function bounceCheque(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub ?? '';
    const bankItemId = req.params.bankItemId as string;
    const result = await service.bounceCheque(hospitalId, bankItemId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
