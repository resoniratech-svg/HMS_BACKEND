import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import * as bedsController from './beds.controller';

const router = Router();

// Bed Board & Bed Crisis (read)
router.get(
  '/board',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  bedsController.getBedBoard,
);

router.get(
  '/crisis',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  bedsController.getBedCrisis,
);

// Write actions (require active MOD on duty)
router.post(
  '/expedite-cleaning',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.expediteCleaning,
);
router.post(
  '/:bedId/expedite-cleaning',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.expediteCleaning,
);
router.post(
  '/:bedId/priority-clean',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.expediteCleaning,
);

router.post(
  '/:bedId/temp-release',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.tempReleaseBed,
);

router.post(
  '/release-reserved',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.releaseReservedBed,
);

router.post(
  '/:bedId/release-reserved',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.releaseReservedBed,
);

router.post(
  '/declare-crisis',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  bedsController.declareCrisis,
);

export default router;
