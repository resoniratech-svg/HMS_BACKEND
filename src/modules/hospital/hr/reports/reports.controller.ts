import { Request, Response, NextFunction } from 'express';
import { hospitalOf } from '../common/dataScope';
import * as reportsService from './reports.service';

export async function getHeadcountReportHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const format = (req.query.format as string) || 'json';

    const records = await reportsService.getHeadcountReport(hospitalId, {
      branchId: req.query.branchId as string,
      departmentId: req.query.departmentId as string,
      employmentType: req.query.employmentType as string,
    });

    if (format === 'xlsx') {
      const buffer = await reportsService.generateHeadcountExcel(records);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="headcount-report.xlsx"');
      return res.send(buffer);
    }

    res.json({ success: true, count: records.length, records });
  } catch (err) {
    next(err);
  }
}

export async function getAttendanceOvertimeReportHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const format = (req.query.format as string) || 'json';

    const records = await reportsService.getAttendanceOvertimeReport(hospitalId, {
      month: req.query.month as string,
      branchId: req.query.branchId as string,
    });

    if (format === 'xlsx') {
      const buffer = await reportsService.generateAttendanceExcel(records);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="attendance-report.xlsx"');
      return res.send(buffer);
    }

    res.json({ success: true, count: records.length, records });
  } catch (err) {
    next(err);
  }
}

export async function getLeaveUtilizationReportHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const format = (req.query.format as string) || 'json';

    const result = await reportsService.getLeaveUtilizationReport(hospitalId, {
      from: req.query.from as string,
      to: req.query.to as string,
      year: req.query.year as string,
      month: req.query.month as string,
    });

    if (format === 'xlsx') {
      const buffer = await reportsService.generateLeaveUtilizationExcel(result);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="leave-utilization.xlsx"');
      return res.send(buffer);
    }

    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function getStatutorySummaryReportHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = hospitalOf(req);
    const format = (req.query.format as string) || 'json';

    const data = await reportsService.getStatutorySummaryReport(hospitalId, {
      month: req.query.month as string,
    });

    if (format === 'xlsx') {
      const buffer = await reportsService.generateStatutoryExcel(data);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="statutory-summary.xlsx"');
      return res.send(buffer);
    }

    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}
