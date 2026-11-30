import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';
import { storeScope } from './common/storeScope';
import { hospitalAuthorize } from '../common/hospitalAuthorize';

import stockRoutes from './stock/stock.routes';
import purchaseRoutes from './purchase/purchase.routes';
import prescriptionsRoutes from './prescriptions/prescriptions.routes';
import billingRoutes from './billing/billing.routes';
import ledgerRoutes from './ledger/ledger.routes';
import wardRoutes from './ward/ward.routes';
import returnsRoutes from './returns/returns.routes';
import controlledRoutes from './controlled/controlled.routes';
import registersRoutes from './registers/registers.routes';
import recallsRoutes from './recalls/recalls.routes';
import handoverRoutes from './handover/handover.routes';
import dashboardRoutes from './dashboard/dashboard.routes';
import reportsRoutes from './reports/reports.routes';
import * as itemsController from './items/items.controller';

const router = Router();

// Middleware order: authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> branchScope -> storeScope
router.use(authenticate);
router.use(tenantContext);
router.use(requirePasswordChanged);
router.use(requireHospitalActive);
router.use(branchScope);
router.use(storeScope);

// Top bar search endpoints (PART T4)
router.get('/items/search', hospitalAuthorize('pharmacy', 'view'), itemsController.searchPharmacyItems);
router.get('/search/items', hospitalAuthorize('pharmacy', 'view'), itemsController.searchPharmacyItems);
router.get('/patients/search', hospitalAuthorize('pharmacy', 'view'), itemsController.searchPharmacyPatients);
router.get('/search/patients', hospitalAuthorize('pharmacy', 'view'), itemsController.searchPharmacyPatients);

// Prescription Queue (OPD) & Batch Suggestions: /api/v1/hospital/pharmacy/prescriptions/*
router.use('/prescriptions', prescriptionsRoutes);

// Billing & Counter Sales: /api/v1/hospital/pharmacy/billing/*
router.use('/billing', billingRoutes);

// Cash Drawer Ledgers (Counters): /api/v1/hospital/pharmacy/ledger/*
router.use('/ledger', ledgerRoutes);

// IPD Ward Medication Supply: /api/v1/hospital/pharmacy/ward/*
router.use('/ward', wardRoutes);

// Returns & Refunds (OPD & IPD): /api/v1/hospital/pharmacy/returns/*
router.use('/returns', returnsRoutes);

// Controlled Drugs Register (Schedule X / NDPS): /api/v1/hospital/pharmacy/controlled/*
router.use('/controlled', controlledRoutes);

// Statutory Registers (Schedule H1 & Schedule X): /api/v1/hospital/pharmacy/registers/*
router.use('/registers', registersRoutes);

// Drug Recalls & Quarantine: /api/v1/hospital/pharmacy/recalls/*
router.use('/recalls', recallsRoutes);

// Shift Handover: /api/v1/hospital/pharmacy/handover/*
router.use('/handover', hospitalAuthorize('pharmacy', 'view'), handoverRoutes);

// Dashboard Metrics: /api/v1/hospital/pharmacy/dashboard/*
router.use('/dashboard', hospitalAuthorize('pharmacy', 'view'), dashboardRoutes);

// Operational Reports: /api/v1/hospital/pharmacy/reports/*
router.use('/reports', hospitalAuthorize('pharmacy', 'view'), reportsRoutes);

// Stock & Formulary routes: /api/v1/hospital/pharmacy/stock/* and /api/v1/hospital/pharmacy/formulary/*
router.use('/stock', stockRoutes);
router.use('/', stockRoutes); // for /formulary mounts

// Stock Entry & Purchase routes: /api/v1/hospital/pharmacy/purchase-requests, /purchase-orders, /grn
router.use('/', purchaseRoutes);

export default router;
