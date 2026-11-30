import { Router } from 'express';
import { validate, validateQuery } from '../../../../middleware/validate';
import { hrAuthorize } from '../common/hrAuthorize';
import * as controller from './leave.controller';
import * as schemas from './leave.schemas';

const router = Router();

// 1. Get employee leave balances
router.get(
  '/balances/:employeeId',
  hrAuthorize(['hr_executive', 'roster_manager']),
  controller.getBalancesHandler,
);

// 2. Apply for leave
router.post(
  '/apply',
  hrAuthorize(['hr_executive']),
  validate(schemas.ApplyLeaveSchema),
  controller.applyLeaveHandler,
);

// 3. List leave requests
router.get(
  '/',
  hrAuthorize(['hr_executive', 'roster_manager']),
  validateQuery(schemas.ListLeaveQuerySchema),
  controller.listLeaveHandler,
);

// 4. Get leave request by ID
router.get(
  '/:id',
  hrAuthorize(['hr_executive', 'roster_manager']),
  controller.getLeaveByIdHandler,
);

// 5. Decide leave (Approve/Reject)
router.post(
  '/:id/decide',
  hrAuthorize(['hr_executive']),
  validate(schemas.DecideLeaveSchema),
  controller.decideLeaveHandler,
);

// 6. Cancel leave
router.post(
  '/:id/cancel',
  hrAuthorize(['hr_executive']),
  validate(schemas.CancelLeaveSchema),
  controller.cancelLeaveHandler,
);

export default router;
