import { Router } from 'express';
import { myDayController } from './my-day.controller';
import {
  marketingAuthorize,
  requireLiveTrackingEntitlement,
} from '../common/marketingAuthorize';

const router = Router();

// Field executive ("My Day") endpoints
router.get(
  '/',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.getMyDayDashboard
);

router.get(
  '/session',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.getStatus
);

router.post(
  '/start',
  marketingAuthorize(['pro', 'marketing_manager']),
  requireLiveTrackingEntitlement,
  myDayController.startDuty
);

router.get(
  '/status',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.getStatus
);

router.post(
  '/end',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.endDuty
);

router.get(
  '/summary',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.getSummary
);

router.get(
  '/route',
  marketingAuthorize(['pro', 'marketing_manager']),
  requireLiveTrackingEntitlement,
  myDayController.getRoute
);

router.get(
  '/consent',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.getConsentStatus
);

router.post(
  '/consent',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.submitConsent
);

router.post(
  '/consent/withdraw',
  marketingAuthorize(['pro', 'marketing_manager']),
  myDayController.withdrawConsent
);

export default router;
