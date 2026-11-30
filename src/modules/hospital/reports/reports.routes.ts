import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as reportsController from './reports.controller';
import * as schemas from './reports.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

// Email schedules
router.get(
  ['/reports/schedules', '/reports/email-schedule'],
  hospitalAuthorize(['reports', 'marketing'], 'view'),
  reportsController.getScheduledReports,
);

router.post(
  ['/reports/schedules', '/reports/email-schedule'],
  hospitalAuthorize(['reports', 'marketing'], 'create'),
  validate(schemas.scheduleReportSchema),
  reportsController.scheduleReport,
);

// Reports export (Excel & PDF)
router.get(
  '/reports/:category/export',
  hospitalAuthorize(['reports', 'marketing'], 'export'),
  branchScope,
  reportsController.exportReportExcel,
);

router.get(
  '/reports/:category/print',
  hospitalAuthorize(['reports', 'marketing'], 'print'),
  branchScope,
  reportsController.exportReportPdf,
);

// Report data view
router.get(
  '/reports/:category',
  hospitalAuthorize(['reports', 'marketing'], 'view'),
  branchScope,
  reportsController.getReport,
);

export default router;
