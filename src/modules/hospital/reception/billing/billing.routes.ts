import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import { branchScope } from '../../common/branchScope';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  searchPriceItemsController,
  getUnpaidOrdersController,
  previewBillController,
  billOpdConsultationController,
  billOrderServicesController,
  generateIpdEstimateController,
  recordIpdDepositController,
  getIpdDepositBalanceController,
  getIpdInterimStatementController,
  settleIpdFinalBillController,
  recordPaymentAgainstBillController,
  recordRefundController,
  requestBillCancellationController,
  listBillsController,
  getBillByIdController,
  getBillPrintDataController,
} from './billing.controller';

const router = Router();

router.use(authenticate);
router.use(tenantContext);
router.use(requireHospitalActive);
router.use(branchScope);

// Price Lookup & Order Pulling
router.get('/price-items', hospitalAuthorize('billing', 'view'), searchPriceItemsController);
router.get('/unpaid-orders', hospitalAuthorize('billing', 'view'), getUnpaidOrdersController);
router.post('/preview', hospitalAuthorize('billing', 'view'), previewBillController);

// OPD & Order Services Billing
router.post('/opd-consultation', hospitalAuthorize('billing', 'create'), billOpdConsultationController);
router.get('/opd-consultation', hospitalAuthorize('billing', 'create'), billOpdConsultationController);
router.post('/order-services', hospitalAuthorize('billing', 'create'), billOrderServicesController);

// IPD Billing (Estimates, Deposits, Interim, Final)
router.post('/ipd/estimate', hospitalAuthorize('billing', 'view'), generateIpdEstimateController);
router.post('/ipd/deposit', hospitalAuthorize('billing', 'create'), recordIpdDepositController);
router.get('/ipd/deposit-balance/:encounterId', hospitalAuthorize('billing', 'view'), getIpdDepositBalanceController);
router.get('/ipd/interim/:encounterId', hospitalAuthorize('billing', 'view'), getIpdInterimStatementController);
router.post('/ipd/final', hospitalAuthorize('billing', 'create'), settleIpdFinalBillController);

// Payments & Refunds
router.post('/payments', hospitalAuthorize('billing', 'create'), recordPaymentAgainstBillController);
router.post('/refund', hospitalAuthorize('billing', 'create'), recordRefundController);

// Bills Queries, Cancellation & Printing
router.get('/bills', hospitalAuthorize('billing', 'view'), listBillsController);
router.get('/bills/:id', hospitalAuthorize('billing', 'view'), getBillByIdController);
router.get('/bills/:id/print', hospitalAuthorize('billing', 'print'), getBillPrintDataController);
router.post('/bills/:id/cancel', hospitalAuthorize('billing', 'edit'), requestBillCancellationController);

export default router;
