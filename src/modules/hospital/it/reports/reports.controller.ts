import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';
import { ItReportType } from './reports.schemas';

export async function getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const reportType = req.params.report as ItReportType;
    const format = (req.query.format as string) || 'json';

    const query = {
      from: req.query.from as string,
      to: req.query.to as string,
      format: format as any,
      branchId: (req as any).branchId || (req.query.branchId as string) || undefined,
    };

    if (format === 'excel') {
      const buffer = await reportsService.generateItReportExcel(hospitalId, reportType, query);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="it-report-${reportType}.xlsx"`);
      res.send(buffer);
      return;
    }

    if (format === 'pdf') {
      const buffer = await reportsService.generateItReportPdf(hospitalId, reportType, query);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="it-report-${reportType}.pdf"`);
      res.send(buffer);
      return;
    }

    const result = await reportsService.generateItReportData(hospitalId, reportType, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
