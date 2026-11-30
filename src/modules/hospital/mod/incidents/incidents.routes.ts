import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listIncidents,
  getIncidentDetails,
  reportIncident,
  escalateIncident,
  closeIncident,
} from './incidents.controller';

const router = Router();

// GET /api/v1/hospital/mod/incidents - List operational incidents
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listIncidents,
);

// GET /api/v1/hospital/mod/incidents/:incidentId - Get incident details
router.get(
  '/:incidentId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getIncidentDetails,
);

// POST /api/v1/hospital/mod/incidents - Report a new incident
router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  reportIncident,
);

// POST /api/v1/hospital/mod/incidents/:incidentId/escalate - Escalate incident to admin or quality
router.post(
  '/:incidentId/escalate',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  escalateIncident,
);

// PATCH & POST /api/v1/hospital/mod/incidents/:incidentId/close - Close incident with review notes
router.patch(
  '/:incidentId/close',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  closeIncident,
);
router.post(
  '/:incidentId/close',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  closeIncident,
);

// POST /api/v1/hospital/mod/incidents/:incidentId/review - Review/close incident (alias per GAP_ANALYSIS F10)
router.post(
  '/:incidentId/review',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  closeIncident,
);

export default router;
