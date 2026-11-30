import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  recordTransaction,
  reconcileDiscrepancy,
  getRegister,
} from './controlled.controller';

const router = Router();

// Controlled Drugs Register (Schedule X / NDPS)
router.get('/', hospitalAuthorize('pharmacy', 'view'), getRegister);
router.get('/register', hospitalAuthorize('pharmacy', 'view'), getRegister);
router.get('/export', hospitalAuthorize('pharmacy', 'view'), getRegister);
router.post('/record', hospitalAuthorize('pharmacy', 'create'), recordTransaction);
router.post('/issue', hospitalAuthorize('pharmacy', 'create'), recordTransaction);
router.post('/reconcile', hospitalAuthorize('pharmacy', 'approve'), reconcileDiscrepancy);

export default router;
