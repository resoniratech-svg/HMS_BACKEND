import { Request, Response, NextFunction } from 'express';
import * as cashLedgerService from './cash-ledger.service';
import { ListLedgersQuerySchema } from './cash-ledger.schemas';

export async function getCurrentLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? 'system';
    const counterId = req.query.counterId as string | undefined;
    const result = await cashLedgerService.getCurrentUserLedger(hospitalId, userId, counterId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function openLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await cashLedgerService.openLedger(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function closeLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const actor = {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
      branchId: req.branchId,
    };
    const result = await cashLedgerService.closeLedger(hospitalId, ledgerId, req.body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPettyCash(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await cashLedgerService.recordPettyCash(hospitalId, ledgerId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function handoverLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await cashLedgerService.handoverLedger(hospitalId, ledgerId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listLedgers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = ListLedgersQuerySchema.parse(req.query);
    const result = await cashLedgerService.listLedgers(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getLedgerDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const result = await cashLedgerService.getLedgerDetails(hospitalId, ledgerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getLedgerPrint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const result = await cashLedgerService.getLedgerPrintData(hospitalId, ledgerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getShiftHandoverSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const result = await cashLedgerService.getShiftHandoverSummary(hospitalId, ledgerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

