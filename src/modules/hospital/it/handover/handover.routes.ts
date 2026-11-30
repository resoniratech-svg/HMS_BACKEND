import { Router } from 'express';
import { validate } from '../../../../middleware/validate';
import { requireItHelpdesk } from '../common/itAuthorize';
import * as ctrl from './handover.controller';
import * as schemas from './handover.schemas';

const router = Router();

// Middleware: helpdesk + admin can manage handovers
router.get('/draft', requireItHelpdesk(), ctrl.getDraft);
router.post('/', requireItHelpdesk(), validate(schemas.CreateHandoverSchema), ctrl.submitHandover);
router.get('/', requireItHelpdesk(), ctrl.listHandovers);
router.get('/:id', requireItHelpdesk(), ctrl.getHandoverById);
router.post(
  '/:id/acknowledge',
  requireItHelpdesk(),
  validate(schemas.AcknowledgeHandoverSchema),
  ctrl.acknowledgeHandover,
);
router.patch(
  '/:id/acknowledge',
  requireItHelpdesk(),
  validate(schemas.AcknowledgeHandoverSchema),
  ctrl.acknowledgeHandover,
);

export default router;
