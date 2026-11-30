import { Router } from 'express';
import { PartnersController } from './partners.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// Map pins
router.get(
  '/map',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.getMapPins
);

router.post(
  '/duplicate-check',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.duplicateCheck
);

// List and Create
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.list
);
router.post(
  '/',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.create
);

// Specific Partner Details, Card, QR, Update, Payment, Assignment, Status
router.get(
  '/:id/card',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.getCard
);

router.get(
  '/:id/card-pdf',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.getCard
);

router.get(
  '/:id/qr',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.getQr
);

router.get(
  '/:id',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.getById
);

router.put(
  '/:id',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.update
);

router.patch(
  '/:id',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.update
);

router.put(
  '/:id/payment',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.updatePayment
);

router.patch(
  '/:id/payment',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.updatePayment
);

router.post(
  '/:id/payment',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.updatePayment
);

router.post(
  '/:id/assign',
  marketingAuthorize(['marketing_manager', 'referral_coordinator']),
  PartnersController.assignExecutive
);

router.post(
  '/:id/deactivate',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.deactivate
);

router.post(
  '/:id/inactivate',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'pro']),
  PartnersController.deactivate
);

router.post(
  '/:id/reactivate',
  marketingAuthorize(['marketing_manager', 'referral_coordinator']),
  PartnersController.reactivate
);

export default router;
