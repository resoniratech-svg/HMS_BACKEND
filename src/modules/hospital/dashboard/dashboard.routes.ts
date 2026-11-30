import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as dashboardController from './dashboard.controller';
import * as schemas from './dashboard.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.get(
  '/dashboard',
  hospitalAuthorize('dashboard', 'view'),
  branchScope,
  dashboardController.getDashboard,
);

export default router;
