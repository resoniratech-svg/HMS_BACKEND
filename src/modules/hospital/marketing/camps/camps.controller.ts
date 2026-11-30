import { Request, Response, NextFunction } from 'express';
import { campsService } from './camps.service';
import {
  createCampSchema,
  updateCampSchema,
  approveCampSchema,
  completeCampSchema,
  cancelCampSchema,
  registerParticipantSchema,
  createCampExpenseSchema,
  listCampsQuerySchema,
} from './camps.schema';

function cleanCampId(id: string): string {
  if (!id) return id;
  return id.replace(/^camp-2026-/, '').replace(/^camp-/, '');
}

function cleanLeadId(id: string): string {
  if (!id) return id;
  return id.replace(/^lead-2026-/, '').replace(/^lead-/, '');
}

export class CampsController {
  async listCamps(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const query = listCampsQuerySchema.parse(req.query);

      const result = await campsService.listCamps(hospitalId!, query);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getCampById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const camp = await campsService.getCampById(hospitalId!, campId);

      res.json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCamp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const userId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = createCampSchema.parse(req.body);

      const camp = await campsService.createCamp(hospitalId!, userId!, parsed);

      res.status(201).json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async updateCamp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const parsed = updateCampSchema.parse(req.body);

      const camp = await campsService.updateCamp(hospitalId!, campId, parsed);

      res.json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async approveCamp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const actorRole = req.marketingSubRole ?? 'hospital_admin';
      const campId = cleanCampId(req.params.id as string);

      const parsed = approveCampSchema.parse(req.body);

      const camp = await campsService.approveCamp(
        hospitalId!,
        actorId!,
        actorRole,
        campId,
        parsed
      );

      res.json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async completeCamp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const parsed = completeCampSchema.parse(req.body);

      const camp = await campsService.completeCamp(hospitalId!, campId, parsed);

      res.json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async cancelCamp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const parsed = cancelCampSchema.parse(req.body);

      const camp = await campsService.cancelCamp(hospitalId!, campId, parsed.reason);

      res.json({
        success: true,
        data: camp,
      });
    } catch (err) {
      next(err);
    }
  }

  async registerParticipant(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const parsed = registerParticipantSchema.parse(req.body);

      const participant = await campsService.registerParticipant(hospitalId!, campId, parsed);

      res.status(201).json({
        success: true,
        data: participant,
      });
    } catch (err) {
      next(err);
    }
  }

  async listParticipants(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const camp = await campsService.getCampById(hospitalId!, campId);
      const participants = Array.isArray(camp.participants) ? camp.participants : [];

      res.json({
        success: true,
        data: {
          campId: camp.id,
          total: participants.length,
          participants,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async downloadParticipantSlip(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);
      const slipNo = (req.params.slipNo || (req.params as any)['0'] || req.query.slipNo) as string;

      const pdfBuffer = await campsService.getParticipantSlip(hospitalId!, campId, slipNo);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="CampSlip-${slipNo.replace(/\//g, '-')}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }

  async importParticipants(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      if (!req.file || !req.file.buffer) {
        res.status(400).json({
          success: false,
          code: 'FILE_REQUIRED',
          message: 'An Excel file (.xlsx) must be provided in form field "file"',
        });
        return;
      }

      const result = await campsService.importParticipantsExcel(
        hospitalId!,
        campId,
        req.file.buffer
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async downloadTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const buffer = await campsService.getImportTemplate();

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="camp_participants_template.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }

  async getConversions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const campId = cleanCampId(req.params.id as string);

      const conversions = await campsService.getCampConversions(hospitalId!, campId);

      res.json({
        success: true,
        data: conversions,
      });
    } catch (err) {
      next(err);
    }
  }

  async recordExpenses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const campId = cleanCampId(req.params.id as string);

      const parsed = createCampExpenseSchema.parse(req.body);

      const result = await campsService.recordCampExpenses(
        hospitalId!,
        actorId!,
        campId,
        parsed
      );

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const campsController = new CampsController();
