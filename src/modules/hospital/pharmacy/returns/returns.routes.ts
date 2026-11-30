import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  lookupBill,
  processOpdReturn,
  printCreditNote,
  processIpdReturn,
  listPendingWardReturns,
  acceptWardReturnDoc,
  processSupplierReturn,
} from './returns.controller';

const router = Router();

// OPD Counter Returns & Refunds
router.get('/opd/lookup', hospitalAuthorize('pharmacy', 'view'), lookupBill);
router.get('/lookup', hospitalAuthorize('pharmacy', 'view'), lookupBill);
router.post('/opd', hospitalAuthorize('pharmacy', 'create'), processOpdReturn);
router.get('/credit-note/print', hospitalAuthorize('pharmacy', 'view'), printCreditNote);
router.get('/credit-note/:refundNo/print', hospitalAuthorize('pharmacy', 'view'), printCreditNote);

// IPD Ward Returns (Running Bill Reversals)
router.get('/ward', hospitalAuthorize('pharmacy', 'view'), listPendingWardReturns);
router.post('/ward/:docId/accept', hospitalAuthorize('pharmacy', 'create'), acceptWardReturnDoc);
router.post('/ipd', hospitalAuthorize('pharmacy', 'create'), processIpdReturn);

// Supplier Returns (Return to Vendor)
router.post('/supplier', hospitalAuthorize('pharmacy', 'create'), processSupplierReturn);

export default router;
