import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validateQuery } from '../../../../middleware/validate';
import * as reportsController from './reports.controller';
import { dateRangeQuerySchema } from './reports.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// 1. Daily Collection Register
router.get(
  '/collections',
  hospitalAuthorize('billing', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getDailyCollectionRegister,
);

// 2. OPD Consultation Register
router.get(
  '/opd-consultations',
  hospitalAuthorize('registration', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getOpdConsultationRegister,
);

// 3. Bed Occupancy Report
router.get(
  '/bed-occupancy',
  hospitalAuthorize('registration', 'view'),
  reportsController.getBedOccupancyReport,
);

// 4. Department Billing Summary
router.get(
  '/department-billing',
  hospitalAuthorize('billing', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getDepartmentBillingSummary,
);

// 5. Discount Register
router.get(
  '/discounts',
  hospitalAuthorize('billing', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getDiscountRegister,
);

// 6. Refund Register
router.get(
  '/refunds',
  hospitalAuthorize('billing', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getRefundRegister,
);

// 7. Cancellation Register
router.get(
  '/cancellations',
  hospitalAuthorize('registration', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getCancellationRegister,
);

// 8. No-Show Register
router.get(
  '/no-shows',
  hospitalAuthorize('registration', 'view'),
  validateQuery(dateRangeQuerySchema),
  reportsController.getNoShowRegister,
);

export default router;
