import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';
import { morningSummaryQuerySchema } from './reports.schemas';

export async function getMorningSummary(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = morningSummaryQuerySchema.parse(req.query);

    const data = await reportsService.getMorningSummary(hospitalId, query.date, branchId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function exportMorningSummaryPdf(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = (req as any).hospitalId;
    const branchId = (req as any).branchId;
    const query = morningSummaryQuerySchema.parse(req.query);

    const pdfBuffer = await reportsService.generateMorningSummaryPdf(hospitalId, query.date, branchId);

    const dateTag = query.date || new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=morning-summary-${dateTag}.pdf`);
    res.status(200).send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}
