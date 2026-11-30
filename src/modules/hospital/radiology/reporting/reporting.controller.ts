import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { ReportingService } from './reporting.service';
import {
  DraftReportSchema,
  AddendumSchema,
  AmendReportSchema,
  CriticalCallSchema,
  CriticalAckSchema,
} from './reporting.schemas';

export class ReportingController {
  static async draftReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = req.params.id ? String(req.params.id) : String(req.body.study_id || req.body.studyId || '');
      if (!studyId || studyId === 'undefined') {
        const error: any = new Error('Study ID is required to draft a report');
        error.status = 400;
        error.code = 'STUDY_ID_REQUIRED';
        throw error;
      }
      const input = DraftReportSchema.parse(req.body);

      const report = await ReportingService.draftReport(hospitalId, studyId, userId, input);
      res.status(201).json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async markPreliminary(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const reportId = String(req.params.id);

      const report = await ReportingService.preliminaryReport(hospitalId, reportId, userId);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async signReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const reportId = String(req.params.id);

      const report = await ReportingService.signReport(hospitalId, reportId, userId);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async addAddendum(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const reportId = String(req.params.id);
      const input = AddendumSchema.parse(req.body);

      const report = await ReportingService.addAddendum(hospitalId, reportId, userId, input);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async amendReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const reportId = String(req.params.id);
      const input = AmendReportSchema.parse(req.body);

      const report = await ReportingService.amendReport(hospitalId, reportId, userId, input);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async recordCriticalCall(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      let targetStudyId = String(req.params.id);
      const input = CriticalCallSchema.parse(req.body);

      const report = await prisma.radiologyReport.findUnique({
        where: { id: targetStudyId },
        select: { studyId: true },
      });
      if (report?.studyId) {
        targetStudyId = report.studyId;
      }

      const result = await ReportingService.recordCriticalCall(hospitalId, targetStudyId, userId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async acknowledgeCriticalFinding(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const input = CriticalAckSchema.parse(req.body);

      const result = await ReportingService.acknowledgeCriticalFinding(hospitalId, studyId, userId, input);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  static async getReport(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const reportId = String(req.params.id);

      const report = await ReportingService.getReportById(hospitalId, reportId);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  static async getStudyReports(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const studyId = String(req.params.id);

      const reports = await ReportingService.getReportsByStudyId(hospitalId, studyId);
      res.json({ success: true, data: reports });
    } catch (err) {
      next(err);
    }
  }
}
