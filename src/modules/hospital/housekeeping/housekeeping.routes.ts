import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { branchScope } from '../common/branchScope';
import { validate } from '../../../middleware/validate';
import * as housekeepingController from './housekeeping.controller';
import * as schemas from './housekeeping.schemas';

const router = Router();

router.use(authenticate, tenantContext, requireHospitalActive);

// Housekeeping specific routes
router.get(
  '/housekeeping/report',
  hospitalAuthorize('housekeeping', 'view'),
  housekeepingController.getHousekeepingReport,
);

router.post(
  '/housekeeping/bed-released',
  hospitalAuthorize('housekeeping', 'create'),
  validate(schemas.BedReleasedSchema),
  housekeepingController.bedReleased,
);

// General tasks routes
router.get(
  ['/tasks', '/housekeeping/tasks'],
  hospitalAuthorize('housekeeping', 'view'),
  branchScope,
  housekeepingController.listTasks,
);

router.post(
  ['/tasks', '/housekeeping/tasks'],
  hospitalAuthorize('housekeeping', 'create'),
  branchScope,
  validate(schemas.CreateTaskSchema),
  housekeepingController.createTask,
);

router.get(
  '/tasks/:id',
  hospitalAuthorize('housekeeping', 'view'),
  housekeepingController.getTask,
);

router.post(
  '/tasks/:id/assign',
  hospitalAuthorize('housekeeping', 'edit'),
  validate(schemas.AssignTaskSchema),
  housekeepingController.assignTask,
);

router.post(
  '/tasks/:id/start',
  hospitalAuthorize('housekeeping', 'edit'),
  housekeepingController.startTask,
);

router.post(
  '/tasks/:id/done',
  hospitalAuthorize('housekeeping', 'edit'),
  validate(schemas.CompleteTaskSchema),
  housekeepingController.completeTask,
);

router.post(
  '/tasks/:id/verify',
  hospitalAuthorize('housekeeping', 'approve'),
  validate(schemas.VerifyTaskSchema),
  housekeepingController.verifyTask,
);

router.post(
  '/tasks/:id/reopen',
  hospitalAuthorize('housekeeping', 'edit'),
  validate(schemas.ReopenTaskSchema),
  housekeepingController.reopenTask,
);

router.post(
  '/tasks/:id/escalate',
  hospitalAuthorize('housekeeping', 'edit'),
  validate(schemas.EscalateTaskSchema),
  housekeepingController.escalateTask,
);

router.post(
  '/tasks/:id/proof',
  hospitalAuthorize('housekeeping', 'edit'),
  validate(schemas.AddTaskProofSchema),
  housekeepingController.addProof,
);

export default router;
