import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { PartnersService } from './partners.service';
import {
  CreatePartnerSchema,
  UpdatePartnerSchema,
  UpdatePartnerPaymentSchema,
  AssignExecutiveSchema,
  ListPartnersQuerySchema,
} from './partners.schemas';

export class PartnersController {
  static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = ListPartnersQuerySchema.parse(req.query);
      const userScope = req.marketingUser
        ? { userId: req.marketingUser.id, subRole: req.marketingSubRole ?? 'marketing_manager' }
        : undefined;

      const result = await PartnersService.listPartners(req.hospitalId!, query, userScope);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = CreatePartnerSchema.parse(req.body);
      const actorId = req.marketingUser?.id;

      const partner = await PartnersService.createPartner(req.hospitalId!, body, actorId);
      res.status(201).json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const userScope = req.marketingUser
        ? { userId: req.marketingUser.id, subRole: req.marketingSubRole ?? 'marketing_manager' }
        : undefined;

      const partner = await PartnersService.getPartnerById(req.hospitalId!, partnerId, userScope);
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const body = UpdatePartnerSchema.parse(req.body);
      const actorId = req.marketingUser?.id;
      const userScope = req.marketingUser
        ? { userId: req.marketingUser.id, subRole: req.marketingSubRole ?? 'marketing_manager' }
        : undefined;

      const partner = await PartnersService.updatePartner(
        req.hospitalId!,
        partnerId,
        body,
        actorId,
        userScope
      );
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async updatePayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const body = UpdatePartnerPaymentSchema.parse(req.body);
      const actorId = req.marketingUser?.id;

      const result = await PartnersService.updatePayment(req.hospitalId!, partnerId, body, actorId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async assignExecutive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const { assignedExecutiveUserId } = AssignExecutiveSchema.parse(req.body);
      const actorId = req.marketingUser?.id;

      const partner = await PartnersService.assignExecutive(
        req.hospitalId!,
        partnerId,
        assignedExecutiveUserId,
        actorId
      );
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async deactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const actorId = req.marketingUser?.id;

      const partner = await PartnersService.deactivatePartner(req.hospitalId!, partnerId, actorId);
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async reactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const actorId = req.marketingUser?.id;

      const partner = await PartnersService.reactivatePartner(req.hospitalId!, partnerId, actorId);
      res.json({ success: true, data: partner });
    } catch (err) {
      next(err);
    }
  }

  static async getCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const pdfBuffer = await PartnersService.getPartnerCard(req.hospitalId!, partnerId);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="partner-card-${partnerId.slice(0, 8)}.pdf"`
      );
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }

  static async getQr(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const partnerId = req.params.id as string;
      const pngBuffer = await PartnersService.getPartnerQr(req.hospitalId!, partnerId);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="partner-qr-${partnerId.slice(0, 8)}.png"`
      );
      res.send(pngBuffer);
    } catch (err) {
      next(err);
    }
  }

  static async getMapPins(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userScope = req.marketingUser
        ? { userId: req.marketingUser.id, subRole: req.marketingSubRole ?? 'marketing_manager' }
        : undefined;

      const pins = await PartnersService.getPartnerMapPins(req.hospitalId!, userScope);
      res.json({ success: true, data: pins });
    } catch (err) {
      next(err);
    }
  }

  static async duplicateCheck(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { mobile } = req.body;
      const existing = await prisma.party.findMany({
        where: {
          hospitalId: req.hospitalId!,
          partyType: 'referral_partner',
        },
        select: { id: true, attributes: true },
      });

      let duplicatePartnerId: string | null = null;
      if (mobile) {
        for (const p of existing) {
          const attrs = (p.attributes as any) || {};
          if (attrs.mobile === mobile || attrs.phone === mobile) {
            duplicatePartnerId = p.id;
            break;
          }
        }
      }

      res.json({
        success: true,
        data: {
          isDuplicate: !!duplicatePartnerId,
          partnerId: duplicatePartnerId,
          message: duplicatePartnerId
            ? 'Partner with this mobile already exists'
            : 'No duplicate partner found',
        },
      });
    } catch (err) {
      next(err);
    }
  }
}
