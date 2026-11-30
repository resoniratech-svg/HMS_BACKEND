import { Router } from 'express';
import { campaignsController } from './campaigns.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// Preview audience count and consent/frequency exclusions
router.post(
  '/preview',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.previewAudience
);

// List campaigns
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator', 'referral_coordinator']),
  campaignsController.listCampaigns
);

// Draft new campaign
router.post(
  '/',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.createCampaign
);

// View single campaign details
router.get(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator', 'referral_coordinator']),
  campaignsController.getCampaignById
);

// Estimate eligible audience (consent & frequency capped)
router.get(
  ['/:id/estimate-audience', '/:id/preview', '/:id/audience/estimate'],
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.estimateAudience
);

router.post(
  ['/:id/estimate-audience', '/:id/preview', '/:id/audience/estimate'],
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.estimateAudience
);

// Update draft campaign
router.put(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.updateCampaign
);

router.patch(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator']),
  campaignsController.updateCampaign
);

// Approve campaign
router.post(
  '/:id/approve',
  marketingAuthorize(['marketing_manager', 'pro']),
  campaignsController.approveCampaign
);

// Send or schedule campaign
router.post(
  ['/:id/send', '/:id/dispatch'],
  marketingAuthorize(['marketing_manager', 'pro']),
  campaignsController.sendCampaign
);

// Cancel campaign
router.post(
  '/:id/cancel',
  marketingAuthorize(['marketing_manager', 'pro']),
  campaignsController.cancelCampaign
);

export default router;
