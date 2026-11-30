import { Router } from 'express';
import * as reportsController from './reports.controller';
import { requireItAdmin } from '../common/itAuthorize';

const router = Router();

// GET /api/v1/hospital/it/reports/:report?from=&to=&format=json|excel|pdf
router.get(
  '/:report',
  requireItAdmin(),
  reportsController.getReport,
);

export default router;
