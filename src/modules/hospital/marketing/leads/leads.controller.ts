import { Request, Response, NextFunction } from 'express';
import { leadsService } from './leads.service';
import {
  createLeadSchema,
  updateLeadSchema,
  recordFollowupSchema,
  requestAppointmentSchema,
  closeLeadSchema,
  listLeadsQuerySchema,
} from './leads.schema';

function cleanLeadId(id: string): string {
  if (!id) return id;
  return id.replace(/^lead-2026-/, '').replace(/^lead-/, '');
}

export class LeadsController {
  async listLeads(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const requestingUserId = req.marketingUser?.id ?? req.user?.sub;
      const subRole = req.marketingSubRole ?? 'pro';

      const query = listLeadsQuerySchema.parse(req.query);

      const result = await leadsService.listLeads(
        hospitalId!,
        requestingUserId!,
        subRole,
        query
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getLeadById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const leadId = cleanLeadId(req.params.id as string);

      const lead = await leadsService.getLeadById(hospitalId!, leadId);

      res.json({
        success: true,
        data: lead,
      });
    } catch (err) {
      next(err);
    }
  }

  async createLead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const creatorUserId = req.marketingUser?.id ?? req.user?.sub;

      const parsed = createLeadSchema.parse(req.body);

      const lead = await leadsService.createLead(hospitalId!, creatorUserId!, parsed);

      res.status(201).json({
        success: true,
        data: lead,
      });
    } catch (err) {
      next(err);
    }
  }

  async updateLead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const leadId = cleanLeadId(req.params.id as string);

      const parsed = updateLeadSchema.parse(req.body);

      const lead = await leadsService.updateLead(hospitalId!, leadId, parsed);

      res.json({
        success: true,
        data: lead,
      });
    } catch (err) {
      next(err);
    }
  }

  async recordFollowup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const leadId = cleanLeadId(req.params.id as string);

      const parsed = recordFollowupSchema.parse(req.body);

      const lead = await leadsService.recordFollowup(hospitalId!, actorId!, leadId, parsed);

      res.json({
        success: true,
        data: lead,
      });
    } catch (err) {
      next(err);
    }
  }

  async requestAppointment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const leadId = cleanLeadId(req.params.id as string);

      const parsed = requestAppointmentSchema.parse(req.body);

      const result = await leadsService.requestAppointment(
        hospitalId!,
        actorId!,
        leadId,
        parsed
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async closeLead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const leadId = cleanLeadId(req.params.id as string);

      const parsed = closeLeadSchema.parse(req.body);

      const lead = await leadsService.closeLead(hospitalId!, actorId!, leadId, parsed);

      res.json({
        success: true,
        data: lead,
      });
    } catch (err) {
      next(err);
    }
  }

  async getFunnel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;

      const funnel = await leadsService.getFunnel(hospitalId!);

      res.json({
        success: true,
        data: funnel,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const leadsController = new LeadsController();
