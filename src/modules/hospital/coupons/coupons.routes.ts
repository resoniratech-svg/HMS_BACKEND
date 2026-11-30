import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as couponsController from './coupons.controller';
import * as schemas from './coupons.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  ['/coupons/campaigns', '/campaigns'],
  hospitalAuthorize(['coupons', 'marketing'], 'view'),
  couponsController.listCouponCampaigns,
);

router.post(
  ['/coupons/campaigns', '/campaigns'],
  hospitalAuthorize(['coupons', 'marketing'], 'create'),
  validate(schemas.CreateCouponCampaignSchema),
  couponsController.createCouponCampaign,
);

router.get(
  '/coupons/validate',
  hospitalAuthorize(['coupons', 'marketing'], 'view'),
  couponsController.validateCoupon,
);

router.post(
  '/coupons/referral',
  hospitalAuthorize(['coupons', 'marketing'], 'create'),
  validate(schemas.IssueReferralTwinCouponsSchema),
  couponsController.issueReferralTwinCoupons,
);

router.get(
  '/coupons',
  hospitalAuthorize(['coupons', 'marketing'], 'view'),
  couponsController.listCoupons,
);

router.post(
  '/coupons',
  hospitalAuthorize(['coupons', 'marketing'], 'create'),
  validate(schemas.IssueCouponSchema),
  couponsController.issueCoupon,
);

router.get(
  '/coupons/:id',
  hospitalAuthorize(['coupons', 'marketing'], 'view'),
  couponsController.getCoupon,
);

router.post(
  '/coupons/:id/void',
  hospitalAuthorize(['coupons', 'marketing'], 'edit'),
  validate(schemas.VoidCouponSchema),
  couponsController.voidCoupon,
);

export default router;
