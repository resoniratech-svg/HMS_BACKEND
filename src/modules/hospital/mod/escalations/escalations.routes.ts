import { Router } from 'express';
import { hospitalAuthorize } from '../../common/hospitalAuthorize';
import { modShiftContext, requireModOnDuty } from '../middleware/modShiftContext';
import { validateQuery, validate } from '../../../../middleware/validate';
import {
  listEscalationsQuerySchema,
  callEscalationSchema,
  assignEscalationSchema,
  actionEscalationSchema,
  closeEscalationSchema,
} from './escalations.schemas';
import * as ctrl from './escalations.controller';

const router = Router();

router.get(
  '/',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  validateQuery(listEscalationsQuerySchema),
  ctrl.listEscalationsController,
);

router.get(
  '/:alertId',
  hospitalAuthorize('mod_operations', 'view'),
  modShiftContext,
  ctrl.getEscalationDetailsController,
);

router.post(
  '/:alertId/acknowledge',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  ctrl.acknowledgeEscalationController,
);

router.post(
  '/:alertId/call',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  validate(callEscalationSchema),
  ctrl.recordCallForEscalationController,
);

router.post(
  '/:alertId/assign',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  validate(assignEscalationSchema),
  ctrl.assignEscalationController,
);

router.post(
  '/:alertId/action',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  validate(actionEscalationSchema),
  ctrl.actionEscalationController,
);

router.post(
  '/:alertId/close',
  hospitalAuthorize('mod_operations', 'edit'),
  modShiftContext,
  requireModOnDuty,
  validate(closeEscalationSchema),
  ctrl.closeEscalationController,
);

export default router;
