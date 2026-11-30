import { Request, Response, NextFunction } from 'express';
import * as couponsService from './coupons.service';

function param(req: Request, key: string): string {
  const val = req.params[key];
  return Array.isArray(val) ? val[0] : (val ?? '');
}

export async function listCoupons(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const query = {
      couponType: req.query.couponType as string | undefined,
      status: req.query.status as string | undefined,
      search: req.query.search as string | undefined,
      patientId: req.query.patientId as string | undefined,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    };
    const result = await couponsService.listCoupons(hospitalId, query);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const coupon = await couponsService.getCouponById(hospitalId, param(req, 'id'));
    res.json({ success: true, data: coupon });
  } catch (err) {
    next(err);
  }
}

export async function issueCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const coupon = await couponsService.issueCoupon(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: coupon });
  } catch (err) {
    next(err);
  }
}

export async function issueReferralTwinCoupons(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const result = await couponsService.issueReferralTwinCoupons(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listCouponCampaigns(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const campaigns = await couponsService.listCouponCampaigns(hospitalId);
    res.json({ success: true, data: campaigns });
  } catch (err) {
    next(err);
  }
}

export async function createCouponCampaign(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const campaign = await couponsService.createCouponCampaign(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: campaign });
  } catch (err) {
    next(err);
  }
}

export async function validateCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const body = req.body || {};
    const query = req.query || {};
    const code = String(query.code || body.code || '');
    const service = String(query.service || body.service || '');
    const billAmount = Number(query.billAmount || body.billAmount || 0);

    const result = await couponsService.validateCoupon(hospitalId, code, service, billAmount);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function voidCoupon(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser!.sub;
    const { reason } = req.body;
    const updated = await couponsService.voidCoupon(hospitalId, param(req, 'id'), reason, actorId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}
