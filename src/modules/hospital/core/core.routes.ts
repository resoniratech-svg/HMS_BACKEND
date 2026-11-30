import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import * as coreController from './core.controller';
import stockRoutes from './stock/stock.routes';

const router = Router();

// All core routes require authentication, tenant context, and active hospital
router.use(authenticate, tenantContext, requireHospitalActive);

// Shared stock routes: /api/v1/hospital/core/stock/*
router.use('/stock', stockRoutes);

// Charges
router.post('/charges', coreController.postCharge);

// Orders
router.post('/orders', coreController.createOrder);
router.patch('/orders/:id/status', coreController.updateOrderStatus);

// Encounters (Doctor & Accounts actions)
router.post('/encounters/:id/admission-request', coreController.createAdmissionRequest);
router.post('/encounters/:id/transfer-request', coreController.createTransferRequest);
router.post('/encounters/:id/discharge-advice', coreController.createDischargeAdvice);
router.post('/encounters/:id/discharge-step', coreController.recordDischargeStep);
router.patch('/encounters/:id/payer-approval', coreController.updatePayerApproval);

// Bills (Accounts verification)
router.patch('/bills/:id/verification', coreController.updateBillVerification);

// Ledgers (Accounts receipt)
router.post('/ledgers/:id/receive', coreController.receiveLedger);

// Shared system-status & print-routing endpoints (PART T4)
router.get('/system-status', coreController.getSystemStatusHandler);
router.get('/print-routing', coreController.getPrintRoutingHandler);

// Shared hospital-modes & mod-on-duty endpoints (PART T4)
router.get('/hospital-modes', coreController.getHospitalModesHandler);
router.get('/mod-on-duty', coreController.getModOnDutyHandler);

export default router;
