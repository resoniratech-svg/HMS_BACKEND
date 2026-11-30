import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as storeController from './store.controller';
import * as schemas from './store.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

// ─── ITEMS MASTER ───────────────────────────────────────────────────────────

router.get(
  '/items/export',
  hospitalAuthorize('store', 'export'),
  storeController.exportItems,
);

router.get(
  '/items',
  hospitalAuthorize('store', 'view'),
  storeController.getItems,
);

router.get(
  '/items/:id',
  hospitalAuthorize('store', 'view'),
  storeController.getItem,
);

router.post(
  '/items',
  hospitalAuthorize('store', 'create'),
  validate(schemas.createItemSchema),
  storeController.createItem,
);

router.patch(
  '/items/:id',
  hospitalAuthorize('store', 'edit'),
  validate(schemas.updateItemSchema),
  storeController.updateItem,
);

// ─── SUPPLIERS MASTER ───────────────────────────────────────────────────────

router.get(
  '/suppliers',
  hospitalAuthorize('store', 'view'),
  storeController.getSuppliers,
);

router.get(
  '/suppliers/:id',
  hospitalAuthorize('store', 'view'),
  storeController.getSupplier,
);

router.post(
  '/suppliers',
  hospitalAuthorize('store', 'create'),
  validate(schemas.createSupplierSchema),
  storeController.createSupplier,
);

router.patch(
  '/suppliers/:id',
  hospitalAuthorize('store', 'edit'),
  validate(schemas.updateSupplierSchema),
  storeController.updateSupplier,
);

// ─── REQUISITIONS ───────────────────────────────────────────────────────────

router.get(
  '/requisitions',
  hospitalAuthorize('store', 'view'),
  branchScope,
  storeController.getStockDocuments,
);

router.get(
  '/requisitions/:id',
  hospitalAuthorize('store', 'view'),
  storeController.getStockDocument,
);

router.post(
  '/requisitions',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createRequisitionSchema),
  storeController.createRequisition,
);

router.post(
  '/requisitions/:id/submit',
  hospitalAuthorize('store', 'edit'),
  storeController.submitRequisition,
);

router.post(
  '/requisitions/:id/approve',
  hospitalAuthorize('store', 'approve'),
  storeController.approveRequisition,
);

router.post(
  '/requisitions/:id/reject',
  hospitalAuthorize('store', 'approve'),
  storeController.rejectRequisition,
);

// ─── PURCHASE ORDERS (PO) ───────────────────────────────────────────────────

router.get(
  '/purchase-orders',
  hospitalAuthorize('purchase', 'view'),
  branchScope,
  storeController.getStockDocuments,
);

router.get(
  '/purchase-orders/:id/print',
  hospitalAuthorize('purchase', 'print'),
  storeController.printPurchaseOrder,
);

router.get(
  '/purchase-orders/:id',
  hospitalAuthorize('purchase', 'view'),
  storeController.getStockDocument,
);

router.post(
  '/purchase-orders',
  hospitalAuthorize('purchase', 'create'),
  branchScope,
  validate(schemas.createPurchaseOrderSchema),
  storeController.createPurchaseOrder,
);

router.post(
  '/purchase-orders/:id/submit',
  hospitalAuthorize('purchase', 'edit'),
  storeController.submitPurchaseOrder,
);

router.post(
  '/purchase-orders/:id/approve',
  hospitalAuthorize('purchase', 'approve'),
  storeController.approvePurchaseOrder,
);

router.post(
  '/purchase-orders/:id/send',
  hospitalAuthorize('purchase', 'edit'),
  storeController.sendPurchaseOrder,
);

// ─── GOODS RECEIVED NOTE (GRN) ──────────────────────────────────────────────

router.get(
  '/grn',
  hospitalAuthorize('store', 'view'),
  branchScope,
  storeController.getStockDocuments,
);

router.get(
  '/grn/:id/print',
  hospitalAuthorize('store', 'print'),
  storeController.printGrn,
);

router.get(
  '/grn/:id',
  hospitalAuthorize('store', 'view'),
  storeController.getStockDocument,
);

router.post(
  '/grn',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createGrnSchema),
  storeController.createGrn,
);

// ─── STOCK ISSUES, RETURNS, ADJUSTMENTS, TRANSFERS, AUDIT ───────────────────

router.post(
  '/issues',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createIssueSchema),
  storeController.createIssue,
);

router.post(
  '/returns',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createReturnSchema),
  storeController.createReturn,
);

router.post(
  '/adjustments',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createAdjustmentSchema),
  storeController.createAdjustment,
);

router.post(
  '/transfers',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createTransferSchema),
  storeController.createTransfer,
);

router.post(
  '/audit',
  hospitalAuthorize('store', 'create'),
  branchScope,
  validate(schemas.createStockAuditSchema),
  storeController.createStockAudit,
);

// ─── STOCK DOCUMENTS (GENERAL) ──────────────────────────────────────────────

router.get(
  ['/documents', '/movements', '/store/movements'],
  hospitalAuthorize('store', 'view'),
  branchScope,
  storeController.getStockDocuments,
);

router.get(
  '/documents/:id',
  hospitalAuthorize('store', 'view'),
  storeController.getStockDocument,
);

// ─── STOCK BALANCES, ALERTS & VALUATION ─────────────────────────────────────

router.get(
  '/balances/export',
  hospitalAuthorize('store', 'export'),
  storeController.exportStockBalances,
);

router.get(
  '/balances',
  hospitalAuthorize('store', 'view'),
  storeController.getStockBalances,
);

router.get(
  '/reorder-alerts',
  hospitalAuthorize('store', 'view'),
  storeController.getReorderAlerts,
);

router.get(
  '/near-expiry',
  hospitalAuthorize('store', 'view'),
  storeController.getNearExpiryBatches,
);

router.get(
  '/valuation',
  hospitalAuthorize('store', 'view'),
  storeController.getInventoryValuation,
);

export default router;
