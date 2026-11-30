import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';

export async function getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const reportTypeParam = req.params.reportType;
    const reportType = Array.isArray(reportTypeParam) ? reportTypeParam[0] : reportTypeParam;
    const format = req.query.format as string;

    if (format === 'excel') {
      const buffer = await reportsService.exportMarketingReportExcel(hospitalId, reportType, req.query as any);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="report-${reportType}.xlsx"`);
      res.send(buffer);
      return;
    }

    const data = await reportsService.generateMarketingReport(hospitalId, reportType, req.query as any);
    res.json({ success: true, data });
  } catch (err: any) {
    if (err.message && err.message.startsWith('Unknown marketing report type')) {
      res.status(404).json({
        success: false,
        error: { code: 'REPORT_NOT_FOUND', message: err.message },
      });
      return;
    }
    next(err);
  }
}

export async function exportReportExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const reportTypeParam = req.params.reportType;
    const reportType = Array.isArray(reportTypeParam) ? reportTypeParam[0] : reportTypeParam;

    const buffer = await reportsService.exportMarketingReportExcel(hospitalId, reportType, req.query as any);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="report-${reportType}.xlsx"`);
    res.send(buffer);
  } catch (err: any) {
    if (err.message && err.message.startsWith('Unknown marketing report type')) {
      res.status(404).json({
        success: false,
        error: { code: 'REPORT_NOT_FOUND', message: err.message },
      });
      return;
    }
    next(err);
  }
}
