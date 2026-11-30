import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import {
  listLogEntries,
  getLogEntryDetails,
  exportLogAsCsv,
  exportLogAsPdf,
  createLogNote,
} from './log.controller';

const router = Router();

router.post(
  '/note',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  createLogNote,
);
router.post(
  '/',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  createLogNote,
);

router.get(
  '/export/csv',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  exportLogAsCsv,
);
router.get(
  '/export/pdf',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  exportLogAsPdf,
);
router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  listLogEntries,
);
router.get(
  '/:id',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  getLogEntryDetails,
);

export default router;
