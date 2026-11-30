import { Router } from 'express';
import * as settingsController from './settings.controller';
import { requireItAdmin } from '../common/itAuthorize';
import { validate } from '../../../../middleware/validate';
import { ItSettingsSchema } from './settings.schemas';

const router = Router();

// GET /api/v1/hospital/it/settings
router.get('/', settingsController.getSettings);

// PUT /api/v1/hospital/it/settings (it_admin only)
router.put(
  '/',
  requireItAdmin(),
  validate(ItSettingsSchema),
  settingsController.updateSettings,
);

export default router;
