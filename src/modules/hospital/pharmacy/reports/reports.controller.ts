import { Request, Response, NextFunction } from 'express';
import { PharmacyReportsService } from './reports.service';
import { ReportQuerySchema } from './reports.schemas';

export class PharmacyReportsController {
  static async generateReport(req: Request, res: Response, next: NextFunction) {
    try {
      const actor = {
        sub: (req.hospitalUser?.sub ?? req.user?.sub)!,
        hospitalId: req.hospitalId!,
      };
      const reportType = (req.params.reportType || req.query.reportType) as string | undefined;
      const input = ReportQuerySchema.parse({ ...req.query, reportType });
      const result = await PharmacyReportsService.generateReport(actor, input);

      if (result.format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${input.reportType}_${new Date().toISOString().slice(0, 10)}.csv"`);
        return res.status(200).send(result.data);
      }

      if (result.format === 'pdf') {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${input.reportType}_${new Date().toISOString().slice(0, 10)}.pdf"`);
        return res.status(200).send(result.data);
      }

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}
