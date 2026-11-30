import { Request, Response, NextFunction } from 'express';
import * as reportsService from './reports.service';

export async function getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const category = req.params.category as string;
    const branchId = req.branchId ?? (req.query.branchId as string | undefined);
    const data = await reportsService.generateReportData(hospitalId, category, {
      ...(req.query as any),
      branchId,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function exportReportExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const category = req.params.category as string;
    const branchId = req.branchId ?? (req.query.branchId as string | undefined);
    const buffer = await reportsService.exportReportExcel(hospitalId, category, {
      ...(req.query as any),
      branchId,
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="report-${category}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function exportReportPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const category = req.params.category as string;
    const branchId = req.branchId ?? (req.query.branchId as string | undefined);
    const format = (req.query.format as string)?.toLowerCase();
    const wantsHtml = format === 'html' || req.headers.accept?.includes('text/html');

    if (wantsHtml) {
      const html = await reportsService.renderReportHtml(hospitalId, category, {
        ...(req.query as any),
        branchId,
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
      return;
    }

    const buffer = await reportsService.exportReportPdf(hospitalId, category, {
      ...(req.query as any),
      branchId,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="report-${category}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function scheduleReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const schedule = await reportsService.scheduleReport(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: schedule });
  } catch (err) {
    next(err);
  }
}

export async function getScheduledReports(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const schedules = await reportsService.getScheduledReports(hospitalId);
    res.json({ success: true, schedules });
  } catch (err) {
    next(err);
  }
}
