import { Request, Response, NextFunction } from 'express';
import * as paymentsOutService from './paymentsOut.service';
import {
  CreatePaymentOutSchema,
  ListPaymentsOutQuerySchema,
  ApprovePaymentOutSchema,
  ExecutePaymentOutSchema,
  ListPayablesQuerySchema,
  SalaryBatchImportSchema,
} from './paymentsOut.schemas';

function getActor(req: Request): paymentsOutService.ActorContext {
  const user = (req as any).hospitalUser || (req as any).user;
  return {
    sub: user?.sub || '',
    role: user?.role || '',
    subRole: user?.subRole,
    branchId: user?.branchId || null,
  };
}

export async function listPayables(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListPayablesQuerySchema.parse(req.query);
    const result = await paymentsOutService.listPayables(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getSupplierPayablesWithCreditNotes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const supplierPartyId = req.params.supplierPartyId as string;
    const result = await paymentsOutService.getSupplierPayablesWithCreditNotes(hospitalId, supplierPartyId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function createPaymentOut(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = getActor(req);
    const body = CreatePaymentOutSchema.parse(req.body);
    const result = await paymentsOutService.createPaymentOut(hospitalId, body, actor);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approvePaymentOut(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = getActor(req);
    const id = req.params.id as string;
    const body = ApprovePaymentOutSchema.parse(req.body);
    const result = await paymentsOutService.approvePaymentOut(hospitalId, id, body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function executePaymentOut(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = getActor(req);
    const id = req.params.id as string;
    const body = ExecutePaymentOutSchema.parse(req.body);
    const result = await paymentsOutService.executePaymentOut(hospitalId, id, body, actor);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function importSalaryBatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const actor = getActor(req);
    const body = SalaryBatchImportSchema.parse(req.body);
    const result = await paymentsOutService.importSalaryBatch(hospitalId, body, actor);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listPaymentsOut(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = ListPaymentsOutQuerySchema.parse(req.query);
    const result = await paymentsOutService.listPaymentsOut(hospitalId, query);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getPaymentOut(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;
    const result = await paymentsOutService.getPaymentOutById(hospitalId, id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function downloadPaymentVoucherPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const id = req.params.id as string;
    const pdfBuffer = await paymentsOutService.generatePaymentVoucherPdf(hospitalId, id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="payment_voucher_${id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}
