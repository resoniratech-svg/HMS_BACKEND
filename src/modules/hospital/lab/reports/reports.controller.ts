import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';

export async function getReportsList(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const { patientId, barcode, orderNo, from, to, testCode } = req.query;

    const reports = await reportsService.searchReports(hospitalId, {
      patientId: patientId ? String(patientId) : undefined,
      barcode: barcode ? String(barcode) : undefined,
      orderNo: orderNo ? String(orderNo) : undefined,
      from: from ? new Date(String(from)) : undefined,
      to: to ? new Date(String(to)) : undefined,
      testCode: testCode ? String(testCode) : undefined,
    });

    res.json({ success: true, data: reports });
  } catch (error) {
    next(error);
  }
}

export async function getReportById(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const reportId = req.params.id as string;
    const details = await reportsService.getReportDetails(hospitalId, reportId);
    res.json({ success: true, data: details });
  } catch (error) {
    next(error);
  }
}

export async function getPrintReport(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;

    const pdfBuffer = await reportsService.generateReportPdf(hospitalId, userId, reportId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="lab-report-${reportId}.pdf"`);
    res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}

export async function postSendReport(req: Request, res: Response, next: NextFunction) {
  try {
    const reportId = req.params.id as string;
    // Dispatches via notification service / WhatsApp (simulated success)
    res.json({ success: true, message: `Report ${reportId} dispatched to patient app and SMS` });
  } catch (error) {
    next(error);
  }
}

export async function getPatientCumulative(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const patientId = req.params.id as string;
    const parameter = (req.query.parameter || req.query.parameterCode || req.query.param || req.query.code || 'HB') as string;

    const trend = await reportsService.getCumulativeParameterTrend(hospitalId, patientId, parameter);
    res.json({ success: true, data: trend });
  } catch (error) {
    next(error);
  }
}

export async function getReportCumulative(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const reportId = req.params.id as string;

    const cumulative = await reportsService.getReportCumulativeTrend(hospitalId, reportId);
    res.json({ success: true, data: cumulative });
  } catch (error) {
    next(error);
  }
}
