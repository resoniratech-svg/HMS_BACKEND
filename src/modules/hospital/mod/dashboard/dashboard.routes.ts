import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext } from '../middleware/modShiftContext';
import { validateQuery } from '../../../../middleware/validate';
import { dashboardQuerySchema, updatesQuerySchema } from './dashboard.schemas';
import { getDashboardController, getUpdatesController } from './dashboard.controller';

const router = Router();

router.get(
  '/dashboard',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  validateQuery(dashboardQuerySchema),
  getDashboardController,
);

router.get(
  '/updates',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  validateQuery(updatesQuerySchema),
  getUpdatesController,
);

export default router;
