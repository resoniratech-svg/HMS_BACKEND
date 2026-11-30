import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { requirePharmacySubRole } from '../common/pharmacyAccess';
import * as stockController from './stock.controller';

const router = Router();

// Stock listing & batch queries: accessible to all pharmacy staff and prescribing doctors
router.get('/live', hospitalAuthorize(['pharmacy', 'clinical', 'doctor', 'opd'], 'view'), stockController.getLiveStock);
router.get('/', hospitalAuthorize('pharmacy', 'view'), stockController.listStock);
router.get('/:itemId/batches', hospitalAuthorize('pharmacy', 'view'), stockController.getItemBatches);

// Store transfers
router.get('/transfers', hospitalAuthorize('pharmacy', 'view'), stockController.listTransfers);
router.post('/transfers', hospitalAuthorize('pharmacy', 'create'), stockController.transferStock);
router.post('/transfers/:docId/receive', hospitalAuthorize('pharmacy', 'edit'), stockController.receiveStockTransfer);

// Stock adjustments & Physical audit sheets
router.get(['/adjustments', '/audit/adjustments'], hospitalAuthorize('pharmacy', 'view'), stockController.listStockAdjustments);
router.post(['/adjustments', '/audit/adjustments'], hospitalAuthorize('pharmacy', 'create'), stockController.createStockAdjustment);
router.get(['/audit/sheet', '/audit-sheet'], hospitalAuthorize('pharmacy', 'view'), stockController.getAuditSheet);


// Formulary management (incharge / admin for creates and edits)
router.get('/formulary', hospitalAuthorize('pharmacy', 'view'), stockController.getFormulary);
router.post(
  '/formulary',
  hospitalAuthorize('pharmacy', 'create'),
  requirePharmacySubRole(['pharmacy_incharge']),
  stockController.addToFormulary,
);
router.patch(
  '/formulary/:itemId',
  hospitalAuthorize('pharmacy', 'edit'),
  requirePharmacySubRole(['pharmacy_incharge']),
  stockController.updateFormularyItem,
);

export default router;
