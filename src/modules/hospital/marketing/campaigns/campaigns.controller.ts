import { Request, Response, NextFunction } from 'express';
import { campaignsService } from './campaigns.service';
import {
  createCampaignSchema,
  updateCampaignSchema,
  previewAudienceSchema,
  approveCampaignSchema,
  sendCampaignSchema,
  listCampaignsQuerySchema,
} from './campaigns.schema';

function cleanCampaignId(id: string): string {
  if (!id) return id;
  return id
    .replace(/^campaign-2026-/, '')
    .replace(/^campaign-/, '')
    .replace(/^camp-2026-/, '')
    .replace(/^camp-/, '');
}

export class CampaignsController {
  async estimateAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCampaignId(req.params.id as string);

      const result = await campaignsService.estimateAudience(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async previewAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const parsed = previewAudienceSchema.parse(req.body);

      const result = await campaignsService.previewAudience(hospitalId!, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async createCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const parsed = createCampaignSchema.parse(req.body);

      const result = await campaignsService.createCampaign(hospitalId!, actorId!, parsed);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async listCampaigns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const query = listCampaignsQuerySchema.parse(req.query);

      const result = await campaignsService.listCampaigns(hospitalId!, query);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getCampaignById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCampaignId(req.params.id as string);

      const result = await campaignsService.getCampaignById(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async updateCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanCampaignId(req.params.id as string);
      const parsed = updateCampaignSchema.parse(req.body);

      const result = await campaignsService.updateCampaign(hospitalId!, id, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async approveCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanCampaignId(req.params.id as string);
      const parsed = approveCampaignSchema.parse(req.body);

      const result = await campaignsService.approveCampaign(hospitalId!, actorId!, id, parsed.comment);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async sendCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanCampaignId(req.params.id as string);
      const parsed = sendCampaignSchema.parse(req.body ?? {});

      const result = await campaignsService.sendCampaign(hospitalId!, actorId!, id, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async cancelCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanCampaignId(req.params.id as string);

      const result = await campaignsService.cancelCampaign(hospitalId!, actorId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const campaignsController = new CampaignsController();
