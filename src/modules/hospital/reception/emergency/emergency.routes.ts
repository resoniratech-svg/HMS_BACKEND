import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validate } from '../../../../middleware/validate';
import * as emergencyController from './emergency.controller';
import {
  createPreAlertSchema,
  emergencyRegisterSchema,
  fastTrackOrderSchema,
} from './emergency.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// 1. Pre-alerts
router.get(
  '/pre-alerts',
  hospitalAuthorize('registration', 'view'),
  emergencyController.listPreAlerts,
);

router.post(
  '/pre-alerts',
  hospitalAuthorize('registration', 'create'),
  validate(createPreAlertSchema),
  emergencyController.createPreAlert,
);

// 2. Emergency Quick Registration & Triage
router.post(
  '/register',
  hospitalAuthorize('registration', 'create'),
  validate(emergencyRegisterSchema),
  emergencyController.registerEmergencyCase,
);

// 3. Fast-track emergency service orders (Rule 10: bypass payment barrier)
router.post(
  '/orders/fast-track',
  hospitalAuthorize('registration', 'create'),
  validate(fastTrackOrderSchema),
  emergencyController.createFastTrackOrders,
);

// 4. MLC Intimation Letter for Police & Hospital register
router.get(
  '/mlc/:encounterId/intimation',
  hospitalAuthorize('registration', 'view'),
  emergencyController.getMlcIntimation,
);

export default router;
