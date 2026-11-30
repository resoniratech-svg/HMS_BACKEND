import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listCodes,
  getCodeDetails,
  activateEmergencyCode,
  recordResponder,
  deactivateEmergencyCode,
  declareMassCasualty,
  deactivateMassCasualty,
  getMassCasualtyStatus,
} from './codes.controller';

const router = Router();

// =================== MASS CASUALTY MODE ===================
router.get(
  '/mass-casualty/status',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getMassCasualtyStatus,
);

router.post(
  '/mass-casualty/declare',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  declareMassCasualty,
);
router.post(
  '/mass-casualty/start',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  declareMassCasualty,
);

router.post(
  '/mass-casualty/deactivate',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  deactivateMassCasualty,
);
router.post(
  '/mass-casualty/standdown',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  deactivateMassCasualty,
);
router.post(
  '/mass-casualty/end',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  deactivateMassCasualty,
);

// =================== EMERGENCY CODES ===================
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listCodes,
);

router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  activateEmergencyCode,
);
router.post(
  '/activate',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  activateEmergencyCode,
);
router.post(
  '/start',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  activateEmergencyCode,
);

router.get(
  '/:codeId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getCodeDetails,
);

router.post(
  '/:codeId/responders',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordResponder,
);
router.post(
  '/:codeId/arrival',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  recordResponder,
);

router.post(
  '/:codeId/deactivate',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  deactivateEmergencyCode,
);
router.post(
  '/:codeId/end',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  deactivateEmergencyCode,
);

export default router;
