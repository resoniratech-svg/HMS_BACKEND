import { Router } from 'express';
import { trackingController } from './tracking.controller';
import {
  marketingAuthorize,
  requireLiveTrackingEntitlement,
} from '../common/marketingAuthorize';

const router = Router();

// Ingest location points from active executive mobile client
router.post(
  '/points',
  marketingAuthorize(['pro', 'marketing_manager']),
  requireLiveTrackingEntitlement,
  trackingController.ingestPoints
);

// View live map of active field team
router.get(
  '/live-map',
  marketingAuthorize(['marketing_manager', 'pro']),
  requireLiveTrackingEntitlement,
  trackingController.getLiveMap
);

router.get(
  '/live',
  marketingAuthorize(['marketing_manager', 'pro']),
  requireLiveTrackingEntitlement,
  trackingController.getLiveMap
);

// View route history for an executive on a specific date
router.get(
  '/routes/:userId',
  marketingAuthorize(['marketing_manager', 'pro']),
  requireLiveTrackingEntitlement,
  trackingController.getRouteHistory
);

export default router;
