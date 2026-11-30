import { Request, Response, NextFunction } from 'express';
import * as service from './mainLedger.service';

export async function getMainLedgerHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req.query.branchId as string) || req.branchId;
    const { date } = req.query as { date?: string };

    const result = await service.getMainLedger(hospitalId, branchId, date);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function openMainLedgerHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;
    const branchId = req.body.branchId || req.branchId;

    const result = await service.openMainLedger(hospitalId, req.body, actorId, branchId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getPendingHandoversHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const branchId = (req.query.branchId as string) || req.branchId;

    const result = await service.getPendingHandovers(hospitalId, branchId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function receiveHandoverHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const counterLedgerId = req.params.counterLedgerId as string;
    const actor = {
      sub: req.hospitalUser?.sub ?? req.user?.sub!,
      role: req.hospitalUser?.role ?? req.user?.role ?? 'accounts',
      branchId: req.branchId,
    };

    const result = await service.receiveHandover(hospitalId, counterLedgerId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPettyCashHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;
    const actor = {
      sub: req.hospitalUser?.sub ?? req.user?.sub!,
      role: req.hospitalUser?.role ?? req.user?.role ?? 'accounts',
      branchId: req.branchId,
    };

    const result = await service.recordPettyCash(hospitalId, mainLedgerId, req.body, actor);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function disburseFloatHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.disburseFloat(hospitalId, mainLedgerId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordOtherReceiptHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.recordOtherReceipt(hospitalId, mainLedgerId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordBankDepositHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? req.user?.sub!;

    const result = await service.recordBankDeposit(hospitalId, mainLedgerId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function closeMainLedgerHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;
    const actor = {
      sub: req.hospitalUser?.sub ?? req.user?.sub!,
      role: req.hospitalUser?.role ?? req.user?.role ?? 'accounts',
      branchId: req.branchId,
    };

    const result = await service.closeMainLedger(hospitalId, mainLedgerId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function printMainLedgerHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const mainLedgerId = req.params.id as string;

    const pdfBuffer = await service.generateMainLedgerPdf(hospitalId, mainLedgerId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="main_ledger_${mainLedgerId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function printVoucherHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const voucherNo = req.params.no as string;

    const pdfBuffer = await service.generateVoucherPdf(hospitalId, voucherNo);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="voucher_${voucherNo}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
