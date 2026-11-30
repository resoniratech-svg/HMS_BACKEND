import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import {
  getWardQueue,
  verifyOrder,
  queryOrder,
  supplyOrders,
  supplyStatOrders,
  getWardIndents,
  fulfillIndent,
  getDischargeMedicines,
  dispenseDischarge,
} from './ward.controller';

const router = Router();

// Medication orders queue & verification (supports both /queue and /orders)
router.get('/queue', hospitalAuthorize('pharmacy', 'view'), getWardQueue);
router.get('/orders', hospitalAuthorize('pharmacy', 'view'), getWardQueue);
router.post('/orders/:orderId/verify', hospitalAuthorize('pharmacy', 'edit'), verifyOrder);
router.post('/verify', hospitalAuthorize('pharmacy', 'edit'), verifyOrder);
router.post('/orders/:orderId/query', hospitalAuthorize('pharmacy', 'edit'), queryOrder);
router.post('/query', hospitalAuthorize('pharmacy', 'edit'), queryOrder);

// IPD Ward supply & STAT emergency issue
router.post('/supply', hospitalAuthorize('pharmacy', 'create'), supplyOrders);
router.post('/stat', hospitalAuthorize('pharmacy', 'create'), supplyStatOrders);

// Ward Indents (supports /fulfill, /issue, /dispense)
router.get('/indents', hospitalAuthorize('pharmacy', 'view'), getWardIndents);
router.post('/indents/:indentId/fulfill', hospitalAuthorize('pharmacy', 'edit'), fulfillIndent);
router.post('/indents/:indentId/issue', hospitalAuthorize('pharmacy', 'edit'), fulfillIndent);
router.post('/indents/:indentId/dispense', hospitalAuthorize('pharmacy', 'edit'), fulfillIndent);

// Discharge medicines queue
router.get('/discharge-medicines', hospitalAuthorize('pharmacy', 'view'), getDischargeMedicines);
router.get('/discharge-meds', hospitalAuthorize('pharmacy', 'view'), getDischargeMedicines);
router.get('/discharge', hospitalAuthorize('pharmacy', 'view'), getDischargeMedicines);

// Discharge dispensing (supports /discharge, /discharge-meds, and /discharge-medicines/:prescriptionNo/dispense)
router.post('/discharge-medicines/:prescriptionNo/dispense', hospitalAuthorize('pharmacy', 'create'), dispenseDischarge);
router.post('/discharge-medicines', hospitalAuthorize('pharmacy', 'create'), dispenseDischarge);
router.post('/discharge-meds', hospitalAuthorize('pharmacy', 'create'), dispenseDischarge);
router.post('/discharge', hospitalAuthorize('pharmacy', 'create'), dispenseDischarge);

export default router;
