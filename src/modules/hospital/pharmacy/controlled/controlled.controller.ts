import { Request, Response } from 'express';
import {
  RecordControlledTransactionSchema,
  ReconcileDiscrepancySchema,
  GetControlledRegisterQuerySchema,
} from './controlled.schemas';
import * as controlledService from './controlled.service';

export async function recordTransaction(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).hospitalUser || (req as any).user;
    const input = RecordControlledTransactionSchema.parse(req.body);

    const data = await controlledService.recordControlledTransaction(hospitalId, input, user);
    return res.status(201).json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'CONTROLLED_TRANSACTION_ERROR',
      message: err.message,
    });
  }
}

export async function reconcileDiscrepancy(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const user = (req as any).hospitalUser || (req as any).user;
    const input = ReconcileDiscrepancySchema.parse(req.body);

    const data = await controlledService.reconcileDiscrepancy(hospitalId, input, user);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'RECONCILE_DISCREPANCY_ERROR',
      message: err.message,
    });
  }
}

export async function getRegister(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId;
    const query = GetControlledRegisterQuerySchema.parse(req.query);

    if (query.format === 'pdf') {
      const pdfBuffer = await controlledService.generateControlledRegisterPdf(
        hospitalId,
        query.storeId,
        query.date
      );
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="controlled_register_${query.date ?? 'all'}.pdf"`
      );
      return res.send(pdfBuffer);
    }

    const data = await controlledService.getControlledRegister(hospitalId, query);
    return res.json({ success: true, data });
  } catch (err: any) {
    const status = err.status || 500;
    return res.status(status).json({
      success: false,
      code: err.code || 'GET_REGISTER_ERROR',
      message: err.message,
    });
  }
}
