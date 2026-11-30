import { Router } from 'express';
import { ReferralsController } from './referrals.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// Sub-roles allowed: marketing_manager, referral_coordinator, and pro
router.post(
  '/match',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  ReferralsController.match
);

router.get(
  '/tracking',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  ReferralsController.tracking
);

router.post(
  '/correction',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  ReferralsController.correction
);

router.get(
  '/funnel',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  ReferralsController.funnel
);

router.get(
  '/unmatched',
  marketingAuthorize(['marketing_manager', 'referral_coordinator']),
  ReferralsController.unmatched
);

router.post(
  '/unmatched/:encounterId/link-request',
  marketingAuthorize(['marketing_manager', 'referral_coordinator']),
  ReferralsController.linkRequest
);

router.get(
  '/employees',
  marketingAuthorize(['marketing_manager', 'referral_coordinator']),
  ReferralsController.employees
);

router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  ReferralsController.list
);

export default router;
