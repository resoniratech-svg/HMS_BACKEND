import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { validate } from '../../../middleware/validate';
import * as targetsController from './targets.controller';
import * as schemas from './targets.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

router.put(
  ['/targets/:doctorId/:periodMonth', '/targets/doctors'],
  hospitalAuthorize(['pricing', 'marketing'], 'edit'),
  targetsController.setDoctorTarget,
);

router.post(
  '/targets/doctors',
  hospitalAuthorize(['pricing', 'marketing'], 'edit'),
  targetsController.setDoctorTarget,
);

router.get(
  '/targets/doctors',
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  targetsController.listDoctorTargets,
);

router.get(
  ['/targets/:doctorId/:periodMonth/progress', '/targets/realisation'],
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  targetsController.getTargetRealisation,
);

router.get(
  '/targets/doctors/:doctorId',
  hospitalAuthorize(['pricing', 'marketing'], 'view'),
  targetsController.getDoctorTargetHistory,
);

export default router;
