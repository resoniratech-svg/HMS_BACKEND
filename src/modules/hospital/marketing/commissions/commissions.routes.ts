import { Router } from 'express';
import { commissionsController } from './commissions.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// List partner commission statements (read-only)
router.get(
  '/',
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.listCommissions
);

// View partner commissions with NMC warning
router.get(
  '/partners/:partnerId',
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.getPartnerCommissions
);

// Download statement PDF with NMC statutory notice
router.get(
  ['/:id/pdf', '/statements/:id/pdf'],
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.downloadStatementPdf
);

// View single statement details
router.get(
  ['/:id', '/statements/:id'],
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.getCommissionById
);

// Share statement via WhatsApp or Email (only if approved or paid)
router.post(
  ['/:id/share', '/statements/:id/share'],
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.shareStatement
);

// Query statement (dispatches task to Accounts queue)
router.post(
  ['/:id/query', '/statements/:id/query'],
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.queryCommission
);

// Raise commission query directly
router.post(
  '/queries',
  marketingAuthorize(['referral_coordinator', 'marketing_manager', 'pro']),
  commissionsController.createCommissionQuery
);

export default router;
