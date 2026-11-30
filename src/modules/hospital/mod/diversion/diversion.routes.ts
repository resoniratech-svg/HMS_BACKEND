import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import * as diversionController from './diversion.controller';

const router = Router();

// Read status
router.get(
  '/status',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  diversionController.getDiversionStatus,
);

// Declare diversion (write)
router.post(
  '/declare',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  diversionController.declareDiversion,
);

// Lift diversion (write)
router.post(
  '/lift',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  diversionController.liftDiversion,
);

// Alias for PART E Module 4 specification: POST/GET /mod/hospital-mode/ambulance-diversion
router.get(
  '/ambulance-diversion',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  diversionController.getDiversionStatus,
);

router.post(
  '/ambulance-diversion',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  (req, res, next) => {
    if (req.body && req.body.active === false) {
      req.body.outcomeNote =
        req.body.lift_reason || req.body.reason || req.body.outcomeNote || 'Ambulance diversion lifted';
      return diversionController.liftDiversion(req, res, next);
    } else {
      if (req.body.expected_end_at && !req.body.estimatedDurationHours) {
        const diffMs = new Date(req.body.expected_end_at).getTime() - Date.now();
        req.body.estimatedDurationHours = Math.min(4, Math.max(0.5, Number((diffMs / 3600000).toFixed(1))));
      }
      if (req.body.divert_to_hospitals && !req.body.diversionTo) {
        req.body.diversionTo = req.body.divert_to_hospitals;
      }
      return diversionController.declareDiversion(req, res, next);
    }
  },
);

export default router;
