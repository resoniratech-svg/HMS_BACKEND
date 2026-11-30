import { Router } from 'express';
import { authenticate } from '../../../../middleware/authenticate';
import { tenantContext } from '../../common/tenantContext';
import { requireHospitalActive } from '../../common/requireHospitalActive';
import * as stockController from './stock.controller';

const router = Router();

// Base path: /api/v1/hospital/core/stock
router.use(authenticate);
router.use(tenantContext);
router.use(requireHospitalActive);

router.get('/live', stockController.getLiveStockForDoctors);

export default router;
