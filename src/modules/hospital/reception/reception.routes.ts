import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import dashboardRoutes from './dashboard/dashboard.routes';
import patientsRoutes from './patients/patients.routes';
import * as patientsController from './patients/patients.controller';
import appointmentsRoutes from './appointments/appointments.routes';
import queueRoutes from './queue/queue.routes';
import cashLedgerRoutes from './cash-ledger/cash-ledger.routes';
import billingRoutes from './billing/billing.routes';
import couponsRoutes from './coupons/coupons.routes';
import admissionsRoutes from './admissions/admissions.routes';
import emergencyRoutes from './emergency/emergency.routes';
import reportsRoutes from './reports/reports.routes';

const router = Router();

// Referral sources direct alias (/reception/referral-sources)
router.get(
  '/referral-sources',
  authenticate,
  tenantContext,
  requireHospitalActive,
  hospitalAuthorize(['registration', 'marketing'], 'view'),
  patientsController.searchReferralSources,
);

// Receptionist Portal Sub-modules
router.use('/dashboard', dashboardRoutes);
router.use('/patients', patientsRoutes);
router.use('/appointments', appointmentsRoutes);
router.use('/queue', queueRoutes);
router.use('/cash-ledgers', cashLedgerRoutes);
router.use('/billing', billingRoutes);
router.use('/coupons', couponsRoutes);
router.use('/admissions', admissionsRoutes);
router.use('/emergency', emergencyRoutes);
router.use('/reports', reportsRoutes);

export default router;
