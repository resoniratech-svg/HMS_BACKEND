import { Router } from 'express';
import { marketingAuthorize } from '../common/marketingAuthorize';
import * as dashboardController from './dashboard.controller';

const router = Router();

// GET /api/v1/hospital/marketing/dashboard and /dashboard/kpis
router.get(
  ['/', '/kpis'],
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator', 'referral_coordinator']),
  dashboardController.getKpis
);

// GET /api/v1/hospital/marketing/dashboard/updates?since=<iso>
router.get(
  '/updates',
  marketingAuthorize(['marketing_manager', 'pro', 'camp_coordinator', 'referral_coordinator']),
  dashboardController.getUpdates
);

export default router;
