import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validateCouponController } from './coupons.controller';

const router = Router();

router.use(authenticate);
router.use(tenantContext);
router.use(requireHospitalActive);
router.use(branchScope);

// Receptionists can validate coupons at the counter
router.post('/validate', hospitalAuthorize(['billing', 'coupons', 'marketing'], 'view'), validateCouponController);

export default router;
