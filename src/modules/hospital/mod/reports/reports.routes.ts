import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext } from '../middleware/modShiftContext';
import { getMorningSummary, exportMorningSummaryPdf } from './reports.controller';

const router = Router();

router.get(
  '/morning-summary/pdf',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  exportMorningSummaryPdf,
);
router.get(
  '/morning/pdf',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  exportMorningSummaryPdf,
);

router.get(
  '/morning-summary',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getMorningSummary,
);
router.get(
  '/morning',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getMorningSummary,
);

export default router;
