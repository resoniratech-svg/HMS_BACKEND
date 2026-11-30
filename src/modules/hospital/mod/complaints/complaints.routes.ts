import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listComplaints,
  getComplaintDetails,
  registerComplaint,
  resolveComplaint,
  escalateComplaint,
} from './complaints.controller';

const router = Router();

// GET /api/v1/hospital/mod/complaints - List complaints
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listComplaints,
);

// GET /api/v1/hospital/mod/complaints/:complaintId - Get complaint details
router.get(
  '/:complaintId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getComplaintDetails,
);

// POST /api/v1/hospital/mod/complaints - Register a new complaint
router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  registerComplaint,
);

// PATCH & POST /api/v1/hospital/mod/complaints/:complaintId/resolve - Resolve complaint with response
router.patch(
  '/:complaintId/resolve',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  resolveComplaint,
);
router.post(
  '/:complaintId/resolve',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  resolveComplaint,
);

// POST /api/v1/hospital/mod/complaints/:complaintId/escalate - Escalate to admin or quality
router.post(
  '/:complaintId/escalate',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  escalateComplaint,
);

export default router;
