import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import * as billingCtrl from './billing.controller';

const router = Router();

// List pharmacy bills
router.get('/', hospitalAuthorize('pharmacy', 'view'), billingCtrl.listBills);

// Price and tax preview
router.post('/preview', hospitalAuthorize('pharmacy', 'view'), billingCtrl.previewSale);

// Atomic Bill & Pay (dispense, bill, pay, stock_movements)
router.post('/sell', hospitalAuthorize('pharmacy', 'create'), billingCtrl.executeSale);

// Printable receipt PDF (A4 or thermal)
router.get('/:billId/print', hospitalAuthorize('pharmacy', 'print'), billingCtrl.printBill);

// Get specific pharmacy bill
router.get('/:billId', hospitalAuthorize('pharmacy', 'view'), billingCtrl.getBill);

// Cancel bill
router.post('/:billId/cancel', hospitalAuthorize('pharmacy', 'edit'), billingCtrl.cancelBill);

export default router;
