import { Router } from 'express';
import { PharmacyHandoverController } from './handover.controller';

const router = Router();

router.post('/', PharmacyHandoverController.createHandover);
router.post('/acknowledge', PharmacyHandoverController.acknowledgeHandover);
router.post('/:id/acknowledge', PharmacyHandoverController.acknowledgeHandover);
router.get('/', PharmacyHandoverController.listHandovers);
router.get('/:id', PharmacyHandoverController.getHandover);

export default router;
