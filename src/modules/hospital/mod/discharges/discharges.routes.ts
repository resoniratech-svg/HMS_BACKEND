import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import * as dischargesController from './discharges.controller';

const router = Router();

// Read tracker
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  dischargesController.getDischargeTracker,
);

router.get(
  '/flow',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  dischargesController.getDischargeTracker,
);

router.get(
  '/tracker',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  dischargesController.getDischargeTracker,
);

// Escalate blocker (write)
router.post(
  '/:encounterId/escalate-blocker',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.escalateBlocker,
);

// Nudge discharge stage (write)
router.post(
  '/:encounterId/nudge',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.nudgeDischarge,
);

// Expedite discharge (write)
router.post(
  '/:encounterId/expedite',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.expediteDischarge,
);
router.post(
  '/expedite',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.expediteDischarge,
);

// Record LAMA / Absconded with police intimation (write)
router.post(
  '/:encounterId/record-absconded',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.recordDischargeAbsconded,
);

// Credit discharge (write)
router.post(
  '/:encounterId/credit-discharge-request',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  dischargesController.requestCreditDischarge,
);

export default router;
