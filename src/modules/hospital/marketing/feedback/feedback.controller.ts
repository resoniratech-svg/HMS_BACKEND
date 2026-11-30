import { Request, Response, NextFunction } from 'express';
import { feedbackService } from './feedback.service';
import {
  requestFeedbackSchema,
  approveTestimonialSchema,
  listFeedbackQuerySchema,
} from './feedback.schema';

function cleanFeedbackId(id: string): string {
  if (!id) return id;
  return id
    .replace(/^feedback-2026-/, '')
    .replace(/^feedback-/, '')
    .replace(/^fb-2026-/, '')
    .replace(/^fb-/, '');
}

export class FeedbackController {
  async requestFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const parsed = requestFeedbackSchema.parse(req.body);

      const result = await feedbackService.requestFeedback(hospitalId!, actorId!, parsed);

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async listFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const query = listFeedbackQuerySchema.parse(req.query);

      const result = await feedbackService.listFeedback(hospitalId!, query);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async getFeedbackById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const id = cleanFeedbackId(req.params.id as string);

      const result = await feedbackService.getFeedbackById(hospitalId!, id);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async approveTestimonial(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const actorId = req.marketingUser?.id ?? req.user?.sub;
      const id = cleanFeedbackId(req.params.id as string);
      const parsed = approveTestimonialSchema.parse(req.body);

      const result = await feedbackService.approveTestimonial(hospitalId!, actorId!, id, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  async listTestimonials(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;

      const result = await feedbackService.listTestimonials(hospitalId!);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const feedbackController = new FeedbackController();
