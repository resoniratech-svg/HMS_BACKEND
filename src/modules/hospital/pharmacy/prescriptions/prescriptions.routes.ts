import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import * as rxCtrl from './prescriptions.controller';

const router = Router();

// Pharmacy OPD Prescription Queue
router.get('/', hospitalAuthorize('pharmacy', 'view'), rxCtrl.listPrescriptions);

// Lock / claim prescription for dispensing
router.post('/:prescriptionNo/open', hospitalAuthorize('pharmacy', 'edit'), rxCtrl.openPrescription);
router.post('/:prescriptionNo/release', hospitalAuthorize('pharmacy', 'edit'), rxCtrl.releasePrescription);

// Load prescription with batch suggestion (supports /:prescriptionNo and /:prescriptionNo/preview)
router.get('/:prescriptionNo', hospitalAuthorize('pharmacy', 'view'), rxCtrl.loadPrescription);
router.get('/:prescriptionNo/preview', hospitalAuthorize('pharmacy', 'view'), rxCtrl.loadPrescription);

// Clarify / Query doctor
router.post('/orders/:orderId/query', hospitalAuthorize('pharmacy', 'create'), rxCtrl.queryDoctor);
router.post('/orders/:orderId/query/answer', hospitalAuthorize(['opd', 'ipd', 'doctor', 'pharmacy'], 'edit'), rxCtrl.answerQuery);

export default router;
