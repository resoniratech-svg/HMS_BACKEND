import { Request, Response } from 'express';
import { prisma } from '../../../../db/prisma';
import {
  OpdReturnSchema,
  IpdReturnSchema,
  LookupBillReturnSchema,
  AcceptWardReturnDocSchema,
  SupplierReturnSchema,
} from './returns.schemas';
import * as returnsService from './returns.service';

export async function lookupBill(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const billNo = (req.query.billNo || req.query.bill_no) as string | undefined;
    const billId = (req.query.billId || req.query.bill_id) as string | undefined;

    const query = LookupBillReturnSchema.parse({ billNo, billId });
    const data = await returnsService.lookupBillForReturn(hospitalId, query);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'LOOKUP_BILL_ERROR',
      message: err.message,
    });
  }
}

export async function processOpdReturn(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = OpdReturnSchema.parse(req.body);

    const data = await returnsService.processOpdReturn(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'OPD_RETURN_ERROR',
      message: err.message,
    });
  }
}

export async function printCreditNote(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const refundNo = (req.params.refundNo || req.query.refundNo) as string;

    // Fetch payment to get details
    const payment = await prisma.payment.findFirst({
      where: { hospitalId, paymentNo: refundNo, paymentType: 'refund' },
      include: { bill: true },
    });

    const pdfBuffer = await returnsService.generateCreditNotePdf(hospitalId, refundNo, {
      billNo: payment?.bill?.billNo ?? '',
      refundTotal: Number(payment?.amount ?? 0),
      reason: payment?.remarks ?? 'Return',
      lines: [],
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="credit_note_${refundNo}.pdf"`);
    return res.send(pdfBuffer);
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'CREDIT_NOTE_PRINT_ERROR',
      message: err.message,
    });
  }
}

export async function processIpdReturn(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = IpdReturnSchema.parse(req.body);

    const data = await returnsService.processIpdReturn(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'IPD_RETURN_ERROR',
      message: err.message,
    });
  }
}

export async function listPendingWardReturns(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const storeId = (req.query.storeId || req.query.store_id || req.query.store) as string | undefined;

    const data = await returnsService.listPendingWardReturns(hospitalId, storeId);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'LIST_WARD_RETURNS_ERROR',
      message: err.message,
    });
  }
}

export async function acceptWardReturnDoc(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const docId = req.params.docId as string;
    const input = AcceptWardReturnDocSchema.parse(req.body || {});

    const data = await returnsService.acceptWardReturnDoc(hospitalId, docId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'ACCEPT_WARD_RETURN_ERROR',
      message: err.message,
    });
  }
}

export async function processSupplierReturn(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).user;
    const input = SupplierReturnSchema.parse(req.body);

    const data = await returnsService.processSupplierReturn(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.name === 'ZodError' ? 400 : err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.name === 'ZodError' ? 'VALIDATION_ERROR' : err.code || 'SUPPLIER_RETURN_ERROR',
      message: err.message,
    });
  }
}

