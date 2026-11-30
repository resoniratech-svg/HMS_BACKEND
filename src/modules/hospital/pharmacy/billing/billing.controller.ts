import { Request, Response, NextFunction } from 'express';
import * as billingService from './billing.service';
import {
  PreviewSaleSchema,
  SellPrescriptionSchema,
  CancelBillSchema,
  ListBillsQuerySchema,
} from './billing.schemas';

export async function previewSale(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const input = PreviewSaleSchema.parse(req.body);

    const preview = await billingService.previewSale(hospitalId, input);

    res.json({
      success: true,
      data: preview,
    });
  } catch (err) {
    next(err);
  }
}

export async function executeSale(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      role: (req.hospitalUser?.role ?? req.user?.role) ?? 'pharmacist',
      name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
      clinicalRegNo: (req.hospitalUser as any)?.profile?.clinical?.registration_no,
    };
    const input = SellPrescriptionSchema.parse(req.body);

    const result = await billingService.executeSale(hospitalId, input, actor);

    res.status(201).json({
      success: true,
      data: result,
      message: 'Sale completed. Bill and dispensation generated.',
    });
  } catch (err) {
    next(err);
  }
}

export async function printBill(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.billId as string;
    const format = req.query.format === 'thermal' ? 'thermal' : 'a4';

    const pdfBuffer = await billingService.generateBillPdf(hospitalId, billId, format);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="receipt-${billId}.${format}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function cancelBill(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.billId as string;
    const actor = {
      sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
      role: (req.hospitalUser?.role ?? req.user?.role) ?? 'pharmacist',
      name: (req.hospitalUser as any)?.name ?? (req.user as any)?.name,
    };
    const input = CancelBillSchema.parse(req.body);

    const cancelledBill = await billingService.cancelBill(hospitalId, billId, input, actor);

    res.json({
      success: true,
      data: cancelledBill,
      message: 'Bill cancelled. Inventory reversed and cash refunded to drawer.',
    });
  } catch (err) {
    next(err);
  }
}

export async function getBill(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.billId as string;

    const bill = await billingService.getBill(hospitalId, billId);

    res.json({
      success: true,
      data: bill,
    });
  } catch (err) {
    next(err);
  }
}

export async function listBills(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = ListBillsQuerySchema.parse(req.query);

    const result = await billingService.listBills(hospitalId, query);

    res.json({
      success: true,
      data: result.bills,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}
