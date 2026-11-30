import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { requirePharmacySubRole } from '../common/pharmacyAccess';
import * as purchaseController from './purchase.controller';

const router = Router();

// Purchase Requests
router.post(
  '/purchase-requests',
  hospitalAuthorize('pharmacy', 'create'),
  purchaseController.createPurchaseRequest,
);
router.get(
  '/purchase-requests',
  hospitalAuthorize('pharmacy', 'view'),
  purchaseController.listPurchaseRequests,
);

// Open POs (for receipt)
router.get(
  '/purchase-orders',
  hospitalAuthorize('pharmacy', 'view'),
  purchaseController.listOpenPurchaseOrders,
);

// Goods Receipt Note (GRN)
router.get(
  '/grn',
  hospitalAuthorize('pharmacy', 'view'),
  purchaseController.listGrns,
);
router.post(
  '/grn',
  hospitalAuthorize('pharmacy', 'create'),
  purchaseController.postGrn,
);
router.get(
  '/grn/:docId',
  hospitalAuthorize('pharmacy', 'view'),
  purchaseController.getGrn,
);
router.get(
  '/grn/:docId/print',
  hospitalAuthorize('pharmacy', 'print'),
  purchaseController.printGrn,
);
router.get(
  '/grn/:docId/barcodes',
  hospitalAuthorize('pharmacy', 'print'),
  purchaseController.printGrnBarcodes,
);

export default router;
