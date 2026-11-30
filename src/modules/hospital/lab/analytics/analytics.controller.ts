import { Request, Response, NextFunction } from 'express';
import * as analyticsService from './analytics.service';

export async function getAnalyticsReport(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const reportType = req.params.report as string;
    const { from, to, section } = req.query;

    let toDate: Date | undefined;
    if (to) {
      toDate = new Date(String(to));
      if (String(to).length === 10) {
        toDate.setHours(23, 59, 59, 999);
      }
    }

    const filter = {
      from: from ? new Date(String(from)) : undefined,
      to: toDate,
      section: section ? String(section) : undefined,
    };

    let data: any;
    switch (reportType) {
      case 'tests':
        data = await analyticsService.getTestsAnalytics(hospitalId, filter);
        break;
      case 'tat':
        data = await analyticsService.getTatAnalytics(hospitalId, filter);
        break;
      case 'rejections':
        data = await analyticsService.getRejectionsAnalytics(hospitalId, filter);
        break;
      case 'critical':
        data = await analyticsService.getCriticalAnalytics(hospitalId, filter);
        break;
      case 'reruns':
        data = await analyticsService.getRerunsAnalytics(hospitalId, filter);
        break;
      case 'qc':
        data = await analyticsService.getQcAnalytics(hospitalId, filter);
        break;
      case 'blood-bank':
        data = await analyticsService.getBloodBankAnalytics(hospitalId, filter);
        break;
      default:
        res.status(400).json({
          success: false,
          code: 'INVALID_REPORT_TYPE',
          message: `Unknown report type "${reportType}". Valid: tests, tat, rejections, critical, reruns, qc, blood-bank`,
        });
        return;
    }

    res.json({ success: true, report: reportType, data });
  } catch (error) {
    next(error);
  }
}
