import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { ObstetricService } from './obstetric.service';
import {
  DraftFormFSchema,
  PatientDeclarationSchema,
  DoctorDeclarationSchema,
  PcpndtRegisterQuerySchema,
} from './obstetric.schemas';

async function resolveStudyId(hospitalId: string, idOrStudyId?: string | string[]): Promise<string> {
  if (!idOrStudyId) return '';
  const val = Array.isArray(idOrStudyId) ? idOrStudyId[0] : String(idOrStudyId);
  const form = await prisma.obstetricForm.findFirst({
    where: {
      hospitalId,
      OR: [{ id: val }, { studyId: val }],
    },
    select: { studyId: true },
  });
  return form?.studyId || val;
}

export class ObstetricController {
  static async getFormF(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : (req.params.id || '');
      const studyId = (await resolveStudyId(hospitalId, rawId)) || rawId;

      const form = await ObstetricService.getFormF(hospitalId, studyId);
      res.json({ success: true, data: form });
    } catch (err) {
      next(err);
    }
  }

  static async draftFormF(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId =
        (req as any).hospitalUser?.sub ??
        (req as any).user?.sub ??
        (req as any).user?.id ??
        'system';
      const rawId = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) || req.body?.study_id || req.body?.studyId || '';
      const studyId = (await resolveStudyId(hospitalId, rawId)) || rawId;

      if (!studyId) {
        return res.status(400).json({
          success: false,
          code: 'STUDY_ID_REQUIRED',
          message: 'Study ID is required to draft PC-PNDT Form F',
        });
      }

      const input = DraftFormFSchema.parse(req.body);

      const form = await ObstetricService.draftFormF(hospitalId, studyId, userId, input);
      res.status(201).json({ success: true, data: form });
    } catch (err) {
      next(err);
    }
  }

  static async signPatientDeclaration(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId =
        (req as any).hospitalUser?.sub ??
        (req as any).user?.sub ??
        (req as any).user?.id ??
        'system';
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : (req.params.id || '');
      const studyId = (await resolveStudyId(hospitalId, rawId)) || rawId;
      const input = PatientDeclarationSchema.parse(req.body);

      const form = await ObstetricService.signPatientDeclaration(hospitalId, studyId, userId, input);
      res.json({ success: true, data: form });
    } catch (err) {
      next(err);
    }
  }

  static async signDoctorDeclaration(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId =
        (req as any).hospitalUser?.sub ??
        (req as any).user?.sub ??
        (req as any).user?.id ??
        'system';
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : (req.params.id || '');
      const studyId = (await resolveStudyId(hospitalId, rawId)) || rawId;
      const input = DoctorDeclarationSchema.parse(req.body);

      const form = await ObstetricService.signDoctorDeclaration(hospitalId, studyId, userId, input);
      res.json({ success: true, data: form });
    } catch (err) {
      next(err);
    }
  }

  static async downloadFormFPdf(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const rawId = Array.isArray(req.params.id) ? req.params.id[0] : (req.params.id || '');
      const studyId = (await resolveStudyId(hospitalId, rawId)) || rawId;

      const pdfBuffer = await ObstetricService.generateFormFPdf(hospitalId, studyId);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Form-F-${studyId}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }

  static async getPcpndtRegister(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const query = PcpndtRegisterQuerySchema.parse(req.query);

      if (query.format === 'pdf') {
        const pdfBuffer = await ObstetricService.exportPcpndtRegisterPdf(hospitalId, query);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="PCPNDT-Register-${query.month}.pdf"`);
        return res.send(pdfBuffer);
      }

      if (query.format === 'csv') {
        const csv = await ObstetricService.exportPcpndtRegisterCsv(hospitalId, query);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="PCPNDT-Register-${query.month}.csv"`);
        return res.send(csv);
      }

      const register = await ObstetricService.getPcpndtRegister(hospitalId, query);
      res.json({ success: true, data: register });
    } catch (err) {
      next(err);
    }
  }

  static async exportPcpndtRegisterPdf(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const query = PcpndtRegisterQuerySchema.parse(req.query);

      const pdfBuffer = await ObstetricService.exportPcpndtRegisterPdf(hospitalId, query);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="PCPNDT-Register-${query.month}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }

  static async exportPcpndtRegisterCsv(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const query = PcpndtRegisterQuerySchema.parse(req.query);

      const csv = await ObstetricService.exportPcpndtRegisterCsv(hospitalId, query);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="PCPNDT-Register-${query.month}.csv"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
}
