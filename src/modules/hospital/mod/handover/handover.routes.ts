import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  getHandoverDraft,
  submitHandover,
  acknowledgeHandover,
  getHandoverDetails,
  listHandovers,
  exportHandoverPdf,
} from './handover.controller';

const router = Router();

// Draft handover snapshot
router.get(
  '/draft',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getHandoverDraft,
);

// Submit handover (by active outgoing MOD officer)
router.post(
  '/submit',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  submitHandover,
);
router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  submitHandover,
);

// List handovers
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listHandovers,
);

// Export handover PDF
router.get(
  '/:id/pdf',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  exportHandoverPdf,
);

// Acknowledge handover (by incoming MOD officer)
router.post(
  '/:id/acknowledge',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  acknowledgeHandover,
);

// Single handover details
router.get(
  '/:id',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getHandoverDetails,
);

export default router;
