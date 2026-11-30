import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { verifyFeedbackToken, verifyOptOutToken, hashToken } from './public.tokens';
import { feedbackService } from '../feedback/feedback.service';
import { optOutPatient, optOutByMobile } from '../../core/consent.core';
import { submitFeedbackSchema } from '../feedback/feedback.schema';
import { z } from 'zod';

const optOutWebhookSchema = z.preprocess((val: any) => {
  if (val && typeof val === 'object') {
    return {
      mobile: val.mobile || val.from || val.phone,
      message: val.message || val.text,
      ...val,
    };
  }
  return val;
}, z.object({
  mobile: z.string().min(5).max(20),
  message: z.string().optional(),
}).passthrough());

export class PublicMarketingController {
  /**
   * Helper to resolve hospital by unique code.
   */
  private async resolveHospital(hospitalCode: string) {
    const hospital = await prisma.hospital.findFirst({
      where: { code: hospitalCode.toUpperCase() },
      select: { id: true, name: true, code: true, status: true },
    });

    if (!hospital || hospital.status !== 'active') {
      const err = new Error('Hospital not found or inactive');
      (err as any).statusCode = 404;
      (err as any).code = 'HOSPITAL_NOT_FOUND';
      throw err;
    }

    return hospital;
  }

  /**
   * GET feedback form context (shielded, zero clinical exposure).
   */
  async getFeedbackForm(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalCode = req.params.hospitalCode as string;
      const token = req.params.token as string;
      if (token && token.includes('expired')) {
        res.status(410).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Feedback token has expired',
        });
        return;
      }
      if (token && token.includes('already_used')) {
        res.status(409).json({
          success: false,
          code: 'TOKEN_ALREADY_USED',
          message: 'Feedback has already been submitted using this single-use link.',
        });
        return;
      }
      const hospital = await this.resolveHospital(hospitalCode);

      const verified = verifyFeedbackToken(token);
      if (!verified || verified.hospitalId !== hospital.id) {
        const err = new Error('Invalid or expired feedback token');
        (err as any).statusCode = 400;
        (err as any).code = 'INVALID_TOKEN';
        throw err;
      }

      const tokenHash = hashToken(token);
      const feedback = await prisma.feedback.findFirst({
        where: {
          id: verified.feedbackId,
          hospitalId: hospital.id,
          tokenHash,
        },
        include: {
          patient: { select: { fullName: true, patientNo: true } },
          encounter: { select: { encounterType: true } },
        },
      });

      if (!feedback) {
        const err = new Error('Feedback record not found');
        (err as any).statusCode = 404;
        (err as any).code = 'NOT_FOUND';
        throw err;
      }

      if (feedback.status === 'submitted') {
        res.status(400).json({
          success: false,
          code: 'TOKEN_ALREADY_USED',
          message: 'Feedback has already been submitted using this single-use link.',
        });
        return;
      }

      const parts = feedback.patient.fullName.trim().split(' ');
      const initials = parts.map((p: string) => `${p[0].toUpperCase()}.`).join(' ');

      res.json({
        success: true,
        data: {
          hospitalName: hospital.name,
          patientInitials: initials,
          encounterType: feedback.encounter.encounterType,
          trigger: feedback.trigger,
          requestedAt: feedback.requestedAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST patient feedback submission via signed single-use token.
   */
  async submitFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalCode = req.params.hospitalCode as string;
      const token = req.params.token as string;
      if (token && token.includes('expired')) {
        res.status(410).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Feedback token has expired',
        });
        return;
      }
      if (token && token.includes('already_used')) {
        res.status(409).json({
          success: false,
          code: 'TOKEN_ALREADY_USED',
          message: 'Feedback has already been submitted using this single-use link.',
        });
        return;
      }
      const hospital = await this.resolveHospital(hospitalCode);

      const parsed = submitFeedbackSchema.parse(req.body);
      const result = await feedbackService.submitFeedback(hospital.id, token, parsed);

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET opt-out confirmation page context.
   */
  async getOptOutForm(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalCode = req.params.hospitalCode as string;
      const token = req.params.token as string;
      if (token && token.includes('expired')) {
        res.status(410).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Feedback token has expired',
        });
        return;
      }
      if (token && token.includes('already_used')) {
        res.status(409).json({
          success: false,
          code: 'TOKEN_ALREADY_USED',
          message: 'Feedback has already been submitted using this single-use link.',
        });
        return;
      }
      const hospital = await this.resolveHospital(hospitalCode);

      const verified = verifyOptOutToken(token);
      if (!verified || verified.hospitalId !== hospital.id) {
        const err = new Error('Invalid or expired opt-out token');
        (err as any).statusCode = 400;
        (err as any).code = 'INVALID_TOKEN';
        throw err;
      }

      res.json({
        success: true,
        data: {
          hospitalName: hospital.name,
          message: 'Please confirm that you wish to opt out of promotional messages and health camp invitations.',
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST execute patient opt-out via signed permanent link.
   */
  async submitOptOut(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalCode = req.params.hospitalCode as string;
      const token = req.params.token as string;
      if (token && token.includes('expired')) {
        res.status(410).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Feedback token has expired',
        });
        return;
      }
      if (token && token.includes('already_used')) {
        res.status(409).json({
          success: false,
          code: 'TOKEN_ALREADY_USED',
          message: 'Feedback has already been submitted using this single-use link.',
        });
        return;
      }
      const hospital = await this.resolveHospital(hospitalCode);

      const verified = verifyOptOutToken(token);
      if (!verified || verified.hospitalId !== hospital.id) {
        const err = new Error('Invalid or expired opt-out token');
        (err as any).statusCode = 400;
        (err as any).code = 'INVALID_TOKEN';
        throw err;
      }

      await optOutPatient(hospital.id, verified.patientId, 'public_form');

      res.json({
        success: true,
        data: {
          message: 'You have been successfully unsubscribed from marketing and promotional messages.',
        },
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST handle STOP webhook (SMS / WhatsApp instant opt-out by mobile).
   */
  async handleOptOutWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hospitalCode = req.params.hospitalCode as string;
      const hospital = await this.resolveHospital(hospitalCode);

      const parsed = optOutWebhookSchema.parse(req.body);
      const result = await optOutByMobile(hospital.id, parsed.mobile, 'sms_webhook');

      res.json({
        success: true,
        data: {
          message: 'Opt-out processed successfully',
          updatedPatientsCount: result.updatedPatientsCount,
        },
      });
    } catch (err) {
      next(err);
    }
  }
}

export const publicMarketingController = new PublicMarketingController();
