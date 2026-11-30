import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { validate } from '../../../../middleware/validate';
import { uuidParams } from '../../../../middleware/uuidParams';
import * as controller from './cash-ledger.controller';
import {
  OpenLedgerSchema,
  CloseLedgerSchema,
  PettyCashSchema,
  HandoverLedgerSchema,
} from './cash-ledger.schemas';

const router = Router();
uuidParams(router, 'id');

// Global middleware
router.use(authenticate, tenantContext, requireHospitalActive, branchScope);

// Current user open ledger
router.get(
  '/current',
  hospitalAuthorize('billing', 'view'),
  controller.getCurrentLedger,
);

// Open new ledger shift
router.post(
  '/open',
  hospitalAuthorize('billing', 'create'),
  validate(OpenLedgerSchema),
  controller.openLedger,
);

// List ledgers
router.get(
  '/',
  hospitalAuthorize('billing', 'view'),
  controller.listLedgers,
);

// Print sheet
router.get(
  '/:id/print',
  hospitalAuthorize('billing', 'print'),
  controller.getLedgerPrint,
);

// Shift handover summary
router.get(
  '/:id/handover-summary',
  hospitalAuthorize('billing', 'view'),
  controller.getShiftHandoverSummary,
);

// Get single ledger details
router.get(
  '/:id',
  hospitalAuthorize('billing', 'view'),
  controller.getLedgerDetails,
);

// Close ledger shift
router.post(
  '/:id/close',
  hospitalAuthorize('billing', 'edit'),
  validate(CloseLedgerSchema),
  controller.closeLedger,
);

// Record petty cash expense
router.post(
  '/:id/petty-cash',
  hospitalAuthorize('billing', 'create'),
  validate(PettyCashSchema),
  controller.recordPettyCash,
);

// Handover to accounts
router.post(
  '/:id/handover',
  hospitalAuthorize('billing', 'edit'),
  validate(HandoverLedgerSchema),
  controller.handoverLedger,
);

export default router;
