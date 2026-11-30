import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import * as staffingController from './staffing.controller';

const router = Router();

// Read on duty staff & ratios (and aliases)
router.get(
  '/on-duty-now',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  staffingController.getStaffOnDutyNow,
);
router.get(
  '/coverage',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  staffingController.getStaffOnDutyNow,
);
router.get(
  '/on-call',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  staffingController.getStaffOnDutyNow,
);

// Write endpoints (require active MOD on duty)
router.post(
  '/record-absence',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.recordStaffAbsence,
);
router.post(
  '/absence',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.recordStaffAbsence,
);

router.post(
  '/call-in-replacement',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.callInReplacement,
);
router.post(
  '/replacement',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.callInReplacement,
);

router.post(
  '/temporary-move',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.temporaryMoveStaff,
);
router.post(
  '/temp-move',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  staffingController.temporaryMoveStaff,
);

export default router;
