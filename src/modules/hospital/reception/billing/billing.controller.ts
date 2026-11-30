import { Request, Response, NextFunction } from 'express';
import {
  opdConsultationBillingSchema,
  orderServicesBillingSchema,
  previewBillSchema,
  ipdDepositSchema,
  ipdEstimateSchema,
  ipdFinalBillSchema,
  recordPaymentSchema,
  refundPaymentSchema,
  cancelBillSchema,
  listBillsQuerySchema,
} from './billing.schemas';
import * as billingService from './billing.service';

export async function searchPriceItemsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = {
      search: req.query.search as string | undefined,
      departmentId: req.query.departmentId as string | undefined,
      priceType: req.query.priceType as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    };
    const items = await billingService.searchPriceItems(req.hospitalId!, query);
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function getUnpaidOrdersController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter = {
      patientId: req.query.patientId as string | undefined,
      encounterId: req.query.encounterId as string | undefined,
    };
    const orders = await billingService.getUnpaidOrders(req.hospitalId!, filter);
    res.json({ success: true, data: orders });
  } catch (err) {
    next(err);
  }
}

export async function billOpdConsultationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = opdConsultationBillingSchema.parse(req.body);
    const result = await billingService.billOpdConsultation(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
      branchId: req.branchId,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function billOrderServicesController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = orderServicesBillingSchema.parse(req.body);
    const result = await billingService.billOrderServices(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
      branchId: req.branchId,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function previewBillController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = previewBillSchema.parse(req.body);
    const result = await billingService.previewBill(req.hospitalId!, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function generateIpdEstimateController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = ipdEstimateSchema.parse(req.body);
    const result = await billingService.generateIpdEstimate(req.hospitalId!, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordIpdDepositController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = ipdDepositSchema.parse(req.body);
    const result = await billingService.recordIpdDeposit(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getIpdDepositBalanceController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const balance = await billingService.getIpdDepositBalance(req.hospitalId!, encounterId);
    res.json({ success: true, data: balance });
  } catch (err) {
    next(err);
  }
}

export async function getIpdInterimStatementController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const encounterId = String(req.params.encounterId);
    const statement = await billingService.getIpdInterimStatement(req.hospitalId!, encounterId);
    res.json({ success: true, data: statement });
  } catch (err) {
    next(err);
  }
}

export async function settleIpdFinalBillController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = ipdFinalBillSchema.parse(req.body);
    const result = await billingService.settleIpdFinalBill(req.hospitalId!, parsed, {
      sub: req.hospitalUser?.sub ?? 'system',
      role: req.hospitalUser?.role ?? 'receptionist',
      branchId: req.branchId,
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function recordPaymentAgainstBillController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = recordPaymentSchema.parse(req.body);
    const payment = await billingService.recordPaymentAgainstBill(
      req.hospitalId!,
      parsed as any,
      req.hospitalUser?.sub ?? 'system',
    );
    res.status(201).json({ success: true, data: payment });
  } catch (err) {
    next(err);
  }
}

export async function recordRefundController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = refundPaymentSchema.parse(req.body);
    const refund = await billingService.recordRefund(
      req.hospitalId!,
      parsed,
      req.hospitalUser?.sub ?? 'system',
    );
    res.status(201).json({ success: true, data: refund });
  } catch (err) {
    next(err);
  }
}

export async function requestBillCancellationController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = String(req.params.id);
    const parsed = cancelBillSchema.parse(req.body);
    const result = await billingService.requestBillCancellation(
      req.hospitalId!,
      id,
      parsed.reason,
      {
        sub: req.hospitalUser?.sub ?? 'system',
        role: req.hospitalUser?.role ?? 'receptionist',
        branchId: req.branchId,
      },
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listBillsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = listBillsQuerySchema.parse(req.query);
    const result = await billingService.listBills(req.hospitalId!, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getBillByIdController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = String(req.params.id);
    const bill = await billingService.getBillById(req.hospitalId!, id);
    res.json({ success: true, data: bill });
  } catch (err) {
    next(err);
  }
}

export async function getBillPrintDataController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = String(req.params.id);
    const data = await billingService.getBillPrintData(req.hospitalId!, id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}
