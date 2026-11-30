import { Router } from 'express';
import { marketingAuthorize } from '../common/marketingAuthorize';
import * as reportsController from './reports.controller';

const router = Router();

// GET /api/v1/hospital/marketing/reports/:reportType/export
router.get(
  '/:reportType/export',
  marketingAuthorize(['marketing_manager', 'pro', 'referral_coordinator', 'camp_coordinator']),
  reportsController.exportReportExcel
);

// GET /api/v1/hospital/marketing/reports/:reportType (?format=excel supported)
router.get(
  '/:reportType',
  marketingAuthorize(['marketing_manager', 'referral_coordinator', 'camp_coordinator', 'pro']),
  reportsController.getReport
);

export default router;
