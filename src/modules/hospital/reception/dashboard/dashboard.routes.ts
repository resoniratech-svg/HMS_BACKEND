import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import * as dashboardController from './dashboard.controller';

const router = Router();

// Global middleware for reception dashboard
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// GET /api/v1/hospital/reception/dashboard
router.get(
  '/',
  hospitalAuthorize('registration', 'view'),
  dashboardController.getDashboard,
);

export default router;
