import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './oncall.controller';
import * as schemas from './oncall.schemas';

const router = Router();

// Real-time lookup for emergency consults & clinical escalation (must be before /:id)
router.get(
  '/now',
  hrAuthorize(),
  validateQuery(schemas.OnCallNowQuerySchema),
  controller.getOnCallNowHandler,
);

// List on-call rota
router.get(
  '/',
  hrAuthorize(['roster_manager', 'hr_executive']),
  validateQuery(schemas.ListOnCallQuerySchema),
  controller.listOnCallHandler,
);

// Create on-call shift
router.post(
  '/',
  hrAuthorize(['roster_manager']),
  validate(schemas.CreateOnCallShiftSchema),
  controller.createOnCallHandler,
);

export default router;
