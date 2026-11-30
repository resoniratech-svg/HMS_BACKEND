import { Router } from 'express';
import { marketingAuthorize } from '../common/marketingAuthorize';
import * as settingsController from './settings.controller';

const router = Router();

// GET /api/v1/hospital/marketing/settings (marketing_manager, hospital_admin read)
router.get(
  '/',
  marketingAuthorize(['marketing_manager', 'pro']),
  settingsController.getSettings
);

// PUT /api/v1/hospital/marketing/settings (hospital_admin, marketing_manager write)
router.put(
  '/',
  marketingAuthorize(['marketing_manager', 'pro']),
  settingsController.updateSettings
);

router.patch(
  '/',
  marketingAuthorize(['marketing_manager', 'pro']),
  settingsController.updateSettings
);

export default router;
