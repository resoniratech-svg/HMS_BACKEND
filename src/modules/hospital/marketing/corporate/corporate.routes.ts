import { Router } from 'express';
import { corporateController } from './corporate.controller';
import { marketingAuthorize } from '../common/marketingAuthorize';

const router = Router();

// List corporate tie-up accounts and prospects
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.listCorporates
);

// Create new corporate prospect
router.post(
  '/',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.createCorporate
);

// Get single corporate details
router.get(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.getCorporateById
);

// Update corporate details
router.put(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.updateCorporate
);

router.patch(
  '/:id',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.updateCorporate
);

// Record meeting or pitch interaction
router.post(
  '/:id/meetings',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.recordMeeting
);

// Sign corporate tie-up agreement (dispatches setup task to Hospital Admin)
router.post(
  '/:id/agreement',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.signAgreement
);

router.post(
  '/:id/signed',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.signAgreement
);

// Get shielded utilization metrics
router.get(
  '/:id/utilization',
  marketingAuthorize(['marketing_manager', 'pro']),
  corporateController.getUtilization
);

export default router;
