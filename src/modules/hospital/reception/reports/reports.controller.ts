import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';

export async function getDailyCollectionRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getDailyCollectionRegister(hospitalId, filter);

    if (filter.format === 'excel') {
      const buffer = await reportsService.exportReportExcel(
        'Collections',
        [
          { header: 'Receipt No', key: 'receiptNo', width: 18 },
          { header: 'Bill No', key: 'billNo', width: 18 },
          { header: 'Patient No', key: 'patientNo', width: 16 },
          { header: 'Patient Name', key: 'patientName', width: 25 },
          { header: 'Type', key: 'paymentType', width: 14 },
          { header: 'Mode', key: 'paymentMode', width: 12 },
          { header: 'Amount (₹)', key: 'amount', width: 14 },
          { header: 'Counter', key: 'counterName', width: 18 },
          { header: 'Date', key: 'createdAt', width: 22 },
        ],
        result.records,
      );
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="collection_register.xlsx"');
      res.send(buffer);
      return;
    }

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getOpdConsultationRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getOpdConsultationRegister(hospitalId, filter);

    if (filter.format === 'excel') {
      const buffer = await reportsService.exportReportExcel(
        'OPD Consultations',
        [
          { header: 'Encounter No', key: 'encounterNo', width: 18 },
          { header: 'Token No', key: 'tokenNo', width: 10 },
          { header: 'Patient No', key: 'patientNo', width: 16 },
          { header: 'Patient Name', key: 'patientName', width: 25 },
          { header: 'Doctor', key: 'doctorName', width: 22 },
          { header: 'Department', key: 'departmentName', width: 20 },
          { header: 'Visit Kind', key: 'visitKind', width: 15 },
          { header: 'Queue Status', key: 'queueStatus', width: 15 },
          { header: 'Date', key: 'createdAt', width: 22 },
        ],
        result.records,
      );
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="opd_consultation_register.xlsx"');
      res.send(buffer);
      return;
    }

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getBedOccupancyReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const result = await reportsService.getBedOccupancyReport(hospitalId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getDepartmentBillingSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getDepartmentBillingSummary(hospitalId, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getDiscountRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getDiscountRegister(hospitalId, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getRefundRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getRefundRegister(hospitalId, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCancellationRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getCancellationRegister(hospitalId, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getNoShowRegister(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = (req as any).hospitalId;
    const filter = req.query as any;
    const result = await reportsService.getNoShowRegister(hospitalId, filter);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
